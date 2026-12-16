/* Kasuwa frontend — talks to the FastAPI backend on the same origin. */
"use strict";

const $ = (id) => document.getElementById(id);
const fmt = (n) => Number(n).toLocaleString("en-NG", { maximumFractionDigits: 0 });
const esc = (s) =>
  String(s ?? "")
    .replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;").replaceAll("'", "&#39;");

// brand dot colour per retailer (falls back to neutral)
function storeDot(name) {
  const n = String(name || "").toLowerCase();
  if (n.includes("jumia")) return "var(--store-jumia)";
  if (n.includes("konga")) return "var(--store-konga)";
  return "var(--store-demo)";
}

const CHECK_SVG =
  '<svg class="check" viewBox="0 0 24 24" width="14" height="14" aria-hidden="true"><path d="m5 12.5 4.5 4.5L19 7.5" /></svg>';
const SHIELD_SVG =
  '<svg viewBox="0 0 24 24" width="13" height="13" aria-hidden="true"><path d="M12 3l7 3v5c0 4.5-3 8.3-7 10-4-1.7-7-5.5-7-10V6z" /><path d="m9 12 2 2 4-4" /></svg>';

// "DemoStore (sample data)" → "DemoStore" for compact store tags
const shortStore = (name) => String(name || "").replace(/\s*\(.*\)\s*$/, "");

let RETAILERS = [];

/* ── navbar: mobile drawer ─────────────────────────────── */
(() => {
  const head = $("site-head");
  const toggle = $("nav-toggle");
  const setOpen = (open) => {
    head.classList.toggle("nav-open", open);
    toggle.setAttribute("aria-expanded", String(open));
    toggle.setAttribute("aria-label", open ? "Close menu" : "Open menu");
  };
  toggle.addEventListener("click", () => setOpen(!head.classList.contains("nav-open")));
  head.querySelectorAll(".head-nav a").forEach((a) => a.addEventListener("click", () => setOpen(false)));
  document.addEventListener("keydown", (e) => { if (e.key === "Escape") setOpen(false); });
  document.addEventListener("click", (e) => { if (!head.contains(e.target)) setOpen(false); });
})();

/* ── retailers → toggle chips ─────────────────────────────── */
async function loadRetailers() {
  try {
    const r = await fetch("/api/v1/retailers");
    RETAILERS = await r.json();
    const row = $("retailer-row");
    row.innerHTML = "";
    for (const it of RETAILERS) {
      const chip = document.createElement("button");
      chip.type = "button";
      chip.className = "store-chip";
      chip.dataset.key = it.key;
      chip.setAttribute("aria-pressed", "true");
      chip.style.setProperty("--dot", storeDot(it.name || it.key));
      chip.innerHTML =
        `${CHECK_SVG}<span class="dot" aria-hidden="true"></span>${esc(it.name)}` +
        (it.degraded ? '<span class="flag">Limited</span>' : "");
      if (it.degraded) chip.title = `${it.name} is blocking some automated requests right now`;
      chip.addEventListener("click", () => {
        const on = chip.getAttribute("aria-pressed") === "true";
        const active = row.querySelectorAll('.store-chip[aria-pressed="true"]').length;
        if (on && active === 1) {
          // keep at least one store selected
          chip.classList.remove("nope");
          void chip.offsetWidth;
          chip.classList.add("nope");
          return;
        }
        chip.setAttribute("aria-pressed", String(!on));
      });
      row.appendChild(chip);
    }
  } catch { /* chips are optional */ }
}

function selectedRetailers() {
  const chips = document.querySelectorAll('#retailer-row .store-chip[aria-pressed="true"]');
  const keys = [...chips].map((c) => c.dataset.key);
  return keys.length ? keys : null;
}

/* ── live market feed (signature) ─────────────────────────────── */
async function loadTicker() {
  try {
    const r = await fetch("/api/v1/products/recent/list?limit=14");
    const items = await r.json();
    if (!items.length) return;
    const part = (t, dup) =>
      `<button type="button" class="tick" data-q="${esc(t.title)}"${dup ? ' tabindex="-1" aria-hidden="true"' : ""}` +
      ` title="Compare prices for ${esc(t.title)}">` +
      `<span class="t-name">${esc(t.title)}</span>` +
      `<span class="t-price">${esc(t.currency)} ${fmt(t.price)}</span>` +
      `<span class="t-store" style="--dot:${storeDot(t.retailer)}">${esc(shortStore(t.retailer))}</span>` +
      `</button>`;
    // duplicate content so the glide loop is seamless
    $("ticker").innerHTML = items.map((t) => part(t, false)).join("") + items.map((t) => part(t, true)).join("");
    $("ticker").style.setProperty("--ticker-dur", `${Math.max(30, items.length * 5)}s`);
    $("ticker-wrap").hidden = false;
  } catch { /* ticker is decorative */ }
}

$("ticker").addEventListener("click", (e) => {
  const tick = e.target.closest(".tick");
  if (tick) runSearch(tick.dataset.q);
});

$("ticker-toggle").addEventListener("click", () => {
  const wrap = $("ticker-wrap");
  const paused = wrap.classList.toggle("paused");
  const btn = $("ticker-toggle");
  btn.setAttribute("aria-pressed", String(paused));
  btn.setAttribute("aria-label", paused ? "Play live feed" : "Pause live feed");
});

/* ── search ─────────────────────────────── */
function runSearch(q) {
  $("search-input").value = q;
  $("search-form").requestSubmit();
  $("search-form").scrollIntoView({ behavior: "smooth", block: "center" });
}

document.querySelectorAll(".quick-chip").forEach((chip) =>
  chip.addEventListener("click", () => runSearch(chip.dataset.q))
);

// "/" focuses the search box
document.addEventListener("keydown", (e) => {
  if (e.key !== "/" || e.ctrlKey || e.metaKey || e.altKey) return;
  const tag = (document.activeElement && document.activeElement.tagName) || "";
  if (tag === "INPUT" || tag === "TEXTAREA") return;
  e.preventDefault();
  $("search-input").focus();
});

$("search-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const q = $("search-input").value.trim();
  if (!q) return;
  const btn = $("search-btn");
  btn.disabled = true;
  btn.classList.add("is-loading");
  btn.textContent = "Searching…";
  $("results").hidden = true;
  $("empty-note").hidden = true;

  try {
    const r = await fetch("/api/v1/search", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ query: q, retailers: selectedRetailers() }),
    });
    const data = await r.json();
    renderResults(data);
    loadTicker();
  } catch {
    $("empty-note").hidden = false;
  } finally {
    btn.disabled = false;
    btn.classList.remove("is-loading");
    btn.textContent = "Compare prices";
  }
});

function renderResults(data) {
  const has = data.listings && data.listings.length;
  $("results").hidden = !has;
  $("empty-note").hidden = !!has;

  // sources
  const src = $("source-row");
  src.innerHTML = "";
  for (const s of data.sources_status || []) {
    const el = document.createElement("span");
    el.className = "source " + (s.ok ? "ok" : "fail");
    el.textContent = `${s.retailer} · ${s.listings_found} · ${s.elapsed_ms}ms`;
    el.title = s.ok ? `${s.retailer} responded` : `${s.retailer} could not be reached`;
    src.appendChild(el);
  }
  if (!has) return;

  // stats
  const a = data.analytics;
  $("stats-row").hidden = !a;
  $("stats-row").innerHTML = a
    ? `
    <div class="stat"><div class="label">Cheapest</div><div class="value">${esc(a.currency)} ${fmt(a.min_price)}</div></div>
    <div class="stat"><div class="label">Average</div><div class="value">${esc(a.currency)} ${fmt(a.avg_price)}</div></div>
    <div class="stat"><div class="label">Highest</div><div class="value">${esc(a.currency)} ${fmt(a.max_price)}</div></div>
    <div class="stat"><div class="label">Listings</div><div class="value plain">${a.count}</div></div>`
    : "";

  // deal cards (top 6)
  const grid = $("deal-grid");
  grid.innerHTML = "";
  data.listings.slice(0, 6).forEach((x, i) => {
    const card = document.createElement("article");
    card.className = "deal" + (i === 0 ? " best" : "");
    card.style.setProperty("--dot", storeDot(x.retailer));
    card.innerHTML = `
      ${i === 0 ? '<span class="badge">BEST PRICE</span>' : ""}
      <div class="img-well${x.image_url ? "" : " empty"}">
        ${x.image_url ? `<img src="${esc(x.image_url)}" alt="" loading="lazy" onerror="this.parentNode.classList.add('empty');this.remove()" />` : ""}
      </div>
      <div class="name" title="${esc(x.product)}">${esc(x.product)}</div>
      <div class="meta">
        <div class="price">${esc(x.currency)} ${fmt(x.price)}</div>
        <div class="shop" title="${esc(x.retailer)}">${esc(shortStore(x.retailer))}</div>
      </div>
      <a class="go" href="${esc(x.url)}" target="_blank" rel="noopener">View deal ↗</a>`;
    grid.appendChild(card);
  });

  // full table
  const rows = data.listings
    .map(
      (x) =>
        `<tr><td>${esc(x.product)}</td><td class="num">${esc(x.currency)} ${fmt(x.price)}</td>` +
        `<td>${esc(x.retailer)}</td><td><a href="${esc(x.url)}" target="_blank" rel="noopener">Open ↗</a></td></tr>`
    )
    .join("");
  $("all-table").innerHTML =
    `<thead><tr><th>Product</th><th>Price</th><th>Retailer</th><th></th></tr></thead><tbody>${rows}</tbody>`;
  $("all-wrap").hidden = false;
}

/* ── ask AI chat ─────────────────────────────── */
function addMsg(cls, html) {
  const el = document.createElement("div");
  el.className = "msg " + cls;
  el.innerHTML = html;
  $("chat").appendChild(el);
  el.scrollIntoView({ behavior: "smooth", block: "nearest" });
  return el;
}

// minimal, safe markdown: bold, headings, tables handled as text lines
function mdLite(text) {
  const esc = text
    .replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
  return esc
    .replace(/^### (.*)$/gm, "<h3>$1</h3>")
    .replace(/^## (.*)$/gm, "<h2>$1</h2>")
    .replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")
    .replace(/\n/g, "<br />");
}

document.querySelectorAll(".prompt-chip").forEach((chip) =>
  chip.addEventListener("click", () => {
    $("ask-input").value = chip.dataset.q;
    $("ask-form").requestSubmit();
  })
);

$("ask-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const q = $("ask-input").value.trim();
  if (!q) return;
  $("ask-input").value = "";
  addMsg("user", mdLite(q));
  const thinking = addMsg("ai thinking", "retrieving listings…");
  $("ask-btn").disabled = true;

  try {
    const r = await fetch("/api/v1/ask", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ question: q }),
    });
    const data = await r.json();
    let html = mdLite(data.answer || "Something went wrong.");
    if (data.citations && data.citations.length) {
      html +=
        '<div class="cites">' +
        `<div class="cites-label">${SHIELD_SVG} Grounded in ${data.citations.length} listing${data.citations.length > 1 ? "s" : ""}</div>` +
        data.citations
          .map(
            (c) =>
              `<a class="cite" href="${esc(c.url)}" target="_blank" rel="noopener">` +
              `<span class="n">${esc(c.n)}</span>` +
              `<span class="c-title">${esc(c.title)}</span>` +
              `<span class="c-meta"><span class="p">${esc(c.currency)} ${fmt(c.price)}</span>` +
              `<span class="t-store" style="--dot:${storeDot(c.retailer)}">${esc(shortStore(c.retailer))}</span></span>` +
              `</a>`
          )
          .join("") +
        "</div>";
    }
    thinking.className = "msg ai";
    thinking.innerHTML = html;
    loadTicker();
  } catch {
    thinking.className = "msg ai";
    thinking.textContent =
      "The AI couldn't answer right now — try again in a moment.";
  } finally {
    $("ask-btn").disabled = false;
  }
});

/* ── boot ─────────────────────────────── */
loadRetailers();
loadTicker();
