"""The vector store must work when FAISS can't be loaded (e.g. Windows
Smart App Control blocking its DLL), using the pure-numpy index."""
from __future__ import annotations

import numpy as np
import pytest

import app.vector.faiss_store as store_mod
from app.vector.faiss_store import FaissStore, NumpyFlatIndex

TITLES = {
    1: "Samsung Galaxy A15 128GB",
    2: "Tecno Spark 20 Pro",
    3: "Infinix Hot 40i smartphone",
    4: "Hisense 43 inch smart TV",
}


@pytest.fixture
def numpy_store(tmp_path, monkeypatch):
    monkeypatch.setattr(store_mod, "faiss", None)
    store = FaissStore(str(tmp_path))
    store.upsert(list(TITLES), list(TITLES.values()))
    return store


def test_fallback_backend_selected(numpy_store):
    assert numpy_store.backend == "numpy"
    assert isinstance(numpy_store._index, NumpyFlatIndex)
    assert numpy_store.count == 4


def test_fallback_search_ranks_best_match_first(numpy_store):
    results = numpy_store.search("samsung galaxy", k=3)
    assert len(results) == 3
    assert results[0][0] == 1
    scores = [s for _, s in results]
    assert scores == sorted(scores, reverse=True)


def test_fallback_upsert_replaces_and_k_is_capped(numpy_store):
    numpy_store.upsert([1], ["LG washing machine"])
    assert numpy_store.count == 4
    assert numpy_store.search("lg washing machine", k=1)[0][0] == 1
    assert len(numpy_store.search("phone", k=50)) == 4


def test_fallback_persists_and_reloads(numpy_store, tmp_path):
    numpy_store.save()
    reloaded = FaissStore(str(tmp_path))
    assert reloaded.count == 4
    assert reloaded.search("hisense tv", k=1)[0][0] == 4


@pytest.mark.skipif(store_mod.faiss is None, reason="faiss not installed")
def test_fallback_matches_faiss(numpy_store, tmp_path):
    real = FaissStore(str(tmp_path / "real"))
    real.upsert(list(TITLES), list(TITLES.values()))
    for q in ("samsung", "smart tv", "tecno phone"):
        a, b = numpy_store.search(q, k=4), real.search(q, k=4)
        assert [i for i, _ in a] == [i for i, _ in b]
        np.testing.assert_allclose([s for _, s in a], [s for _, s in b], rtol=1e-5)
