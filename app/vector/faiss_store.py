"""FAISS vector store (design doc §5.2.4).

IndexFlatIP over L2-normalized vectors = cosine similarity. Product ids
ride along via IndexIDMap. Persisted to disk (index + metadata) so the
semantic index survives restarts. The public interface (add/search/save/
load) is deliberately narrow so a managed store (Pinecone/Qdrant) can be
swapped in later without touching callers.

FAISS is a compiled extension. Where it can't be imported (not installed,
or a Windows Application Control / Smart App Control policy blocks its
unsigned DLL), the store falls back to `NumpyFlatIndex`, an exact
brute-force inner-product index with the same behaviour. That is plenty
for a dev machine's catalogue; production keeps using FAISS.
"""
from __future__ import annotations

import json
import logging
import threading
from pathlib import Path

import numpy as np

from app.vector.embedder import get_embedder

logger = logging.getLogger(__name__)

try:
    import faiss
except (ImportError, OSError) as _exc:  # missing, or DLL blocked by policy
    faiss = None
    logger.warning(
        "FAISS unavailable (%s); using the pure-numpy vector index instead", _exc
    )


class NumpyFlatIndex:
    """Exact inner-product index with ids, mirroring the subset of
    faiss.IndexIDMap(IndexFlatIP) that FaissStore uses."""

    def __init__(self, dim: int) -> None:
        self.dim = dim
        self._ids = np.empty(0, dtype=np.int64)
        self._vecs = np.empty((0, dim), dtype=np.float32)

    @property
    def ntotal(self) -> int:
        return int(self._ids.shape[0])

    def remove_ids(self, ids: np.ndarray) -> None:
        keep = ~np.isin(self._ids, ids)
        self._ids, self._vecs = self._ids[keep], self._vecs[keep]

    def add_with_ids(self, vectors: np.ndarray, ids: np.ndarray) -> None:
        vectors = np.asarray(vectors, dtype=np.float32).reshape(-1, self.dim)
        self._vecs = np.vstack([self._vecs, vectors])
        self._ids = np.concatenate([self._ids, np.asarray(ids, dtype=np.int64)])

    def search(self, queries: np.ndarray, k: int) -> tuple[np.ndarray, np.ndarray]:
        queries = np.asarray(queries, dtype=np.float32).reshape(-1, self.dim)
        n_q = queries.shape[0]
        scores = np.full((n_q, k), -np.inf, dtype=np.float32)
        ids = np.full((n_q, k), -1, dtype=np.int64)
        if self.ntotal == 0 or k <= 0:
            return scores, ids
        sims = queries @ self._vecs.T
        top = min(k, self.ntotal)
        order = np.argsort(-sims, axis=1, kind="stable")[:, :top]
        scores[:, :top] = np.take_along_axis(sims, order, axis=1)
        ids[:, :top] = self._ids[order]
        return scores, ids

    def save(self, path: Path) -> None:
        with open(path, "wb") as fh:
            np.savez(fh, ids=self._ids, vecs=self._vecs)

    @classmethod
    def load(cls, path: Path, dim: int) -> NumpyFlatIndex:
        index = cls(dim)
        with np.load(path) as data:
            index._ids = data["ids"].astype(np.int64)
            index._vecs = data["vecs"].astype(np.float32).reshape(-1, dim)
        return index


class FaissStore:
    def __init__(self, index_dir: str = "./vector_index") -> None:
        self.dir = Path(index_dir)
        self.dir.mkdir(parents=True, exist_ok=True)
        self._lock = threading.Lock()
        self.embedder = get_embedder()
        self.backend = "faiss" if faiss is not None else "numpy"
        self._index_path = self.dir / (
            "products.faiss" if faiss is not None else "products.npz"
        )
        self._meta_path = self.dir / "meta.json"
        self._index = self._load_or_create()

    # ------------------------------------------------------------- #
    def _load_or_create(self):
        if self._index_path.exists() and self._meta_path.exists():
            meta = json.loads(self._meta_path.read_text())
            if meta.get("embedder") == self.embedder.name:
                logger.info("loaded %s index (%s vectors)",
                            self.backend, meta.get("count"))
                if faiss is None:
                    return NumpyFlatIndex.load(self._index_path, self.embedder.dim)
                return faiss.read_index(str(self._index_path))
            logger.warning("embedder changed (%s -> %s); rebuilding index",
                           meta.get("embedder"), self.embedder.name)
        if faiss is None:
            return NumpyFlatIndex(self.embedder.dim)
        base = faiss.IndexFlatIP(self.embedder.dim)
        return faiss.IndexIDMap(base)

    def save(self) -> None:
        with self._lock:
            if faiss is None:
                self._index.save(self._index_path)
            else:
                faiss.write_index(self._index, str(self._index_path))
            self._meta_path.write_text(
                json.dumps({"embedder": self.embedder.name,
                            "count": int(self._index.ntotal)})
            )

    # ------------------------------------------------------------- #
    @property
    def count(self) -> int:
        return int(self._index.ntotal)

    def upsert(self, ids: list[int], texts: list[str]) -> None:
        """Add or replace vectors for the given product ids."""
        if not ids:
            return
        vectors = self.embedder.encode(texts)
        id_array = np.asarray(ids, dtype=np.int64)
        with self._lock:
            self._index.remove_ids(id_array)      # replace if present
            self._index.add_with_ids(vectors, id_array)

    def search(self, query: str, k: int = 12) -> list[tuple[int, float]]:
        """Return [(product_id, similarity)] best-first."""
        if self.count == 0:
            return []
        vec = self.embedder.encode([query])
        with self._lock:
            scores, ids = self._index.search(vec, min(k, self.count))
        return [
            (int(pid), float(score))
            for pid, score in zip(ids[0], scores[0], strict=False)
            if pid != -1
        ]


_store: FaissStore | None = None


def get_store() -> FaissStore:
    global _store
    if _store is None:
        import os

        _store = FaissStore(os.getenv("VECTOR_INDEX_DIR", "./vector_index"))
    return _store
