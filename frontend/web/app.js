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

/* ── icon set (Lucide-style 24px line icons, stroke = currentColor) ── */
const ICONS = {
  search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',
  x: '<path d="M18 6 6 18M6 6l12 12"/>',
  smartphone: '<rect x="6" y="2" width="12" height="20" rx="2.5"/><path d="M11 18h2"/>',
  laptop: '<rect x="4" y="5" width="16" height="11" rx="1.5"/><path d="M2 19h20"/>',
  pot: '<path d="M3 11h18M5 11v7a3 3 0 0 0 3 3h8a3 3 0 0 0 3-3v-7M9 7V5.5A1.5 1.5 0 0 1 10.5 4h3A1.5 1.5 0 0 1 15 5.5V7M7 7h10"/>',
  wind: '<path d="M17.7 7.7A2.5 2.5 0 1 1 19.5 12H2M9.6 4.6A2 2 0 1 1 11 8H2m10.6 11.4A2 2 0 1 0 14 16H2"/>',
  zap: '<path d="M13 2 4 14h7l-1 8 9-12h-7z"/>',
  store: '<path d="M3 9.5 5 4h14l2 5.5"/><path d="M3 9.5a3 3 0 0 0 6 0 3 3 0 0 0 6 0 3 3 0 0 0 6 0"/><path d="M5 12.5V20h14v-7.5M10 20v-4h4v4"/>',
  activity: '<path d="M22 12h-4l-3 9L9 3l-3 9H2"/>',
  tag: '<path d="M12.6 2.6A2 2 0 0 0 11.2 2H4a2 2 0 0 0-2 2v7.2a2 2 0 0 0 .6 1.4l8.7 8.7a2.4 2.4 0 0 0 3.4 0l6.6-6.6a2.4 2.4 0 0 0 0-3.4z"/><circle cx="7.5" cy="7.5" r="1.2"/>',
  table: '<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M3 9h18M3 15h18M12 9v12"/>',
  message: '<path d="M7.9 20A9 9 0 1 0 4 16.1L2 22z"/>',
  down: '<path d="m22 17-8.5-8.5-5 5L2 7"/><path d="M16 17h6v-6"/>',
  up: '<path d="m22 7-8.5 8.5-5-5L2 17"/><path d="M16 7h6v6"/>',
  chart: '<path d="M3 3v18h18"/><path d="M8 17v-4M13 17V8M18 17v-7"/>',
  list: '<path d="M9 6h12M9 12h12M9 18h12M4 6h.01M4 12h.01M4 18h.01"/>',
  external: '<path d="M15 3h6v6M10 14 21 3M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/>',
  check: '<circle cx="12" cy="12" r="9"/><path d="m8.5 12 2.5 2.5 4.5-5"/>',
  alert: '<circle cx="12" cy="12" r="9"/><path d="M12 8v4.5M12 16h.01"/>',
  link: '<path d="M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7"/><path d="M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7"/>',
  image: '<rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="9" cy="9" r="2"/><path d="m21 15-5-5L5 21"/>',
};
const icon = (name, size = 16, cls = "") =>
  `<svg class="ic ${cls}" viewBox="0 0 24 24" width="${size}" height="${size}" aria-hidden="true">${ICONS[name] || ""}</svg>`;

// swap <i data-icon="name"> placeholders in the static HTML for real SVGs
function hydrateIcons(root = document) {
  root.querySelectorAll("i[data-icon]").forEach((el) => {
    el.outerHTML = icon(el.dataset.icon, Number(el.dataset.size) || 16);
  });
}
hydrateIcons();

// animate a number from 0 to its value (respecting reduced-motion)
const REDUCED = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
function countUp(el, to, prefix = "") {
  if (REDUCED) { el.textContent = prefix + fmt(to); return; }
  const t0 = performance.now(), dur = 700;
  const step = (t) => {
    const k = Math.min(1, (t - t0) / dur);
    el.textContent = prefix + fmt(to * (1 - Math.pow(1 - k, 3)));
    if (k < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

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

/* ── header elevation once the page scrolls ─────────────── */
const onScroll = () => $("site-head").classList.toggle("scrolled", window.scrollY > 8);
window.addEventListener("scroll", onScroll, { passive: true });
onScroll();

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
      `<span class="t-go">${icon("search", 13)}</span>` +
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
  syncClear();
  $("search-form").requestSubmit();
  $("search-form").scrollIntoView({ behavior: "smooth", block: "center" });
}

document.querySelectorAll(".quick-chip").forEach((chip) =>
  chip.addEventListener("click", () => runSearch(chip.dataset.q))
);

// clear (×) button inside the search bar
const syncClear = () => { $("search-clear").hidden = !$("search-input").value; };
$("search-input").addEventListener("input", syncClear);
$("search-clear").addEventListener("click", () => {
  $("search-input").value = "";
  syncClear();
  $("search-input").focus();
});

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
  $("empty-note").hidden = true;
  showSkeleton();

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
    $("results").hidden = true;
    $("empty-note").hidden = false;
  } finally {
    $("results").classList.remove("loading");
    btn.disabled = false;
    btn.classList.remove("is-loading");
    btn.textContent = "Compare prices";
  }
});

// placeholder cards while the retailers respond
function showSkeleton() {
  $("results").hidden = false;
  $("results").classList.add("loading");
  $("source-row").innerHTML = "";
  $("all-wrap").hidden = true;
  $("stats-row").hidden = false;
  $("stats-row").innerHTML = '<div class="stat sk"></div>'.repeat(4);
  $("deal-grid").innerHTML = '<article class="deal sk"><div class="img-well"></div><div class="sk-line"></div><div class="sk-line short"></div><div class="sk-btn"></div></article>'.repeat(4);
}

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
    el.innerHTML = `${icon(s.ok ? "check" : "alert", 13)}${esc(shortStore(s.retailer))} · ${s.listings_found} · ${s.elapsed_ms}ms`;
    el.title = s.ok ? `${s.retailer} responded` : `${s.retailer} could not be reached`;
    src.appendChild(el);
  }
  if (!has) return;

  // stats
  const a = data.analytics;
  $("stats-row").hidden = !a;
  const statDefs = a
    ? [
        ["Cheapest", "down", a.min_price, `${a.currency} `],
        ["Average", "chart", a.avg_price, `${a.currency} `],
        ["Highest", "up", a.max_price, `${a.currency} `],
        ["Listings", "list", a.count, "", "plain"],
      ]
    : [];
  $("stats-row").innerHTML = statDefs
    .map(([label, ic, , , cls]) =>
      `<div class="stat"><div class="label">${icon(ic, 14)}${label}</div><div class="value ${cls || ""}">–</div></div>`)
    .join("");
  $("stats-row").querySelectorAll(".value").forEach((el, i) =>
    countUp(el, statDefs[i][2], esc(statDefs[i][3])));

  // deal cards (top 6)
  const grid = $("deal-grid");
  grid.innerHTML = "";
  data.listings.slice(0, 6).forEach((x, i) => {
    const card = document.createElement("article");
    card.className = "deal reveal" + (i === 0 ? " best" : "");
    card.style.setProperty("--dot", storeDot(x.retailer));
    card.style.setProperty("--i", i);
    card.innerHTML = `
      ${i === 0 ? `<span class="badge">${icon("tag", 12)}Best price</span>` : ""}
      <div class="img-well${x.image_url ? "" : " empty"}">
        ${x.image_url ? `<img src="${esc(x.image_url)}" alt="" loading="lazy" onerror="this.parentNode.classList.add('empty');this.remove()" />` : ""}
      </div>
      <div class="name" title="${esc(x.product)}">${esc(x.product)}</div>
      <div class="meta">
        <div class="price">${esc(x.currency)} ${fmt(x.price)}</div>
        <div class="shop" title="${esc(x.retailer)}">${icon("store", 13)}${esc(shortStore(x.retailer))}</div>
      </div>
      <a class="go" href="${esc(x.url)}" target="_blank" rel="noopener">View deal ${icon("external", 14)}</a>`;
    grid.appendChild(card);
  });

  // full table
  const rows = data.listings
    .map(
      (x) =>
        `<tr><td>${esc(x.product)}</td><td class="num">${esc(x.currency)} ${fmt(x.price)}</td>` +
        `<td>${esc(x.retailer)}</td><td><a href="${esc(x.url)}" target="_blank" rel="noopener">Open ${icon("external", 13)}</a></td></tr>`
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
  const thinking = addMsg("ai thinking", 'Retrieving listings<span class="dots"><i></i><i></i><i></i></span>');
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
              `<span class="t-store" style="--dot:${storeDot(c.retailer)}">${esc(shortStore(c.retailer))}</span>` +
              `${icon("external", 13, "c-go")}</span>` +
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
