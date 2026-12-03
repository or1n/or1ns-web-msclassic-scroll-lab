// Scroll Lab: pick an item, see what each listing is worth after the best scroll plan (merching),
// and the cheapest route to a target stat (build). Maths in ../lib/engine.mjs; data from the hub.
import { initShell } from "/shared/js/shell.mjs";
import { mountSourceBar } from "/shared/js/source-bar.mjs";
import { hub, hubUrl } from "/shared/js/hub.mjs";
import { esc, fmt, meso, pct, ago, ageClass, tile, chip, statusChip, table, bindSort } from "/shared/js/bento.mjs";
import { buildMarket, merchRank, buildCost, cheapestAtLeast, startsFromListings, conditionOf, quantile } from "../lib/engine.mjs";

const $ = (s, r = document) => r.querySelector(s);
const KEY = "scroll-lab.v1";
const S = Object.assign({ itemId: 699, stat: "watk", maxSlots: 7, sellQ: 25, fee: 0, destroy: 0, capital: 0, minProfit: 0, target: null, chaos: false, prices: {} }, (() => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } })());
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch { /* storage blocked */ } };
const sorts = { merch: { key: "profit", dir: -1 }, cells: { key: "s", dir: 1 }, ladder: { key: "target", dir: 1 }, scrolls: { key: "label", dir: 1 } };
const status = (t) => { $("#status").textContent = t; };

let KB = null, ITEMS = [], DATA = null, SCROLLS = [];

const SLOT_OF_SUB = { Claw: "claw", Gloves: "gloves", Cape: "cape", Earring: "earring", Hat: "hat", Top: "top", Bottom: "bottom", Shoes: "shoes", Overall: "overall" };
const TIER_NAME = { lesser: "Lesser", intermediate: "Intermediate", greater: "Greater", chaos: "Chaos" };
const hubScrollName = (slot, stat, tier) => (slot === "claw" && stat === "watk" ? "Claw Attack Scroll" : slot === "gloves" && stat === "watk" ? "Gloves Attack Scroll" : slot === "gloves" && stat === "critRate" ? "Gloves Crit. Rate Scroll" : null) && `${slot === "claw" ? "Claw Attack Scroll" : stat === "watk" ? "Gloves Attack Scroll" : "Gloves Crit. Rate Scroll"}: ${TIER_NAME[tier]}`;

async function loadItemData() {
  status("Loading listings…");
  DATA = await hub(`/api/listings?item_id=${S.itemId}`, { ttl: 0 });
  const slot = SLOT_OF_SUB[DATA.item?.site_sub] || "claw";
  // item stats: slots and base of the item (from item pages), for the default max slots
  try { const st = await hub(`/api/item-stats?names=${encodeURIComponent(DATA.item.name)}`, { ttl: 20000 }); const row = st.stats?.[DATA.item.name] || {}; if (row.slots?.value) S.maxSlots = row.slots.value; } catch { /* optional */ }
  // scrolls for this slot and stat: odds from the knowledge file, price from the hub when it has one
  const kbRows = (KB?.scrolls || []).filter((x) => x.slot === slot && x.stat === S.stat && (S.chaos || x.tier !== "chaos"));
  const names = kbRows.map((x) => hubScrollName(slot, S.stat, x.tier)).filter(Boolean);
  let live = new Map();
  if (names.length) { try { live = new Map((await hub(`/api/items/lookup?names=${encodeURIComponent(names.join("|"))}`, { ttl: 20000 })).items.map((i) => [i.name, i])); } catch { /* optional */ } }
  SCROLLS = kbRows.map((x) => {
    const hn = hubScrollName(slot, S.stat, x.tier), h = hn ? live.get(hn) : null;
    const id = `${slot}.${S.stat}.${x.tier}`;
    const own = S.prices[id];
    const price = own != null ? own : h?.usual ?? x.price;
    return { id, label: `${TIER_NAME[x.tier]} ${Math.round(x.success * 100)}%`, tier: x.tier, success: x.success, gain: x.gain, price, kbPrice: x.price, hubPrice: h?.usual ?? null, source: own != null ? "your value" : h?.usual != null ? "hub (cozy.markets usual price)" : x.source, status: own != null ? "assumption" : h?.usual != null ? "site data" : x.status };
  });
  SCROLLS.slot = slot;
}

const unitOf = () => (S.stat === "critRate" || S.stat === "critDmg" ? 0.01 : 1);
const listings = () => (DATA?.listings || []);
const market = () => buildMarket(listings(), { stat: S.stat, maxSlots: S.maxSlots, sellQuantile: S.sellQ / 100, fee: S.fee / 100, npc: 0 });
const active = () => SCROLLS.filter((x) => x.price != null).map((x) => ({ ...x }));

// ---------- setup tile ----------
function renderSetup() {
  const opts = ITEMS.map((i) => `<option value="${i.id}"${i.id === S.itemId ? " selected" : ""}>${esc(i.name)}${i.level != null ? " · Lv" + i.level : ""} · ${esc(i.site_sub || "")}</option>`).join("");
  const age = DATA?.scan ? `<span class="age ${ageClass(DATA.scan.captured_at, 6, 48)}">scan read ${esc(ago(DATA.scan.captured_at))}</span>` : `<span class="age stale">no scan yet</span>`;
  $("#setup").innerHTML = tile("Item and assumptions", `<div class="form-row">
      <label class="field"><span class="field__label">Item</span><select id="f-item">${opts}</select></label>
      <label class="field"><span class="field__label">Stat to scroll</span><select id="f-stat">${["watk", "luk", "dex", "critRate", "critDmg"].map((s) => `<option${s === S.stat ? " selected" : ""}>${s}</option>`).join("")}</select></label>
      <label class="field"><span class="field__label">Slots when clean</span><input id="f-slots" type="number" min="1" max="10" value="${S.maxSlots}"></label>
      <label class="field"><span class="field__label" title="Resale price = this percentile of listings in the same state">Resale percentile (%)</span><input id="f-q" type="number" min="0" max="100" value="${S.sellQ}"></label>
      <label class="field"><span class="field__label" title="Market fee as a share of the sale. Not verified: 0 until you know it.">Fee (%)</span><input id="f-fee" type="number" min="0" max="50" step="0.5" value="${S.fee}"></label>
      <label class="field"><span class="field__label" title="Chance a failed scroll destroys the item. 0 = the item stays with one slot less.">Item destroyed on fail (%)</span><input id="f-destroy" type="number" min="0" max="100" value="${S.destroy}"></label>
      <label class="field"><span class="field__label">Capital cap (meso, 0 = none)</span><input id="f-cap" type="number" min="0" step="100000" value="${S.capital}"></label></div>
      <p class="small muted">${age} · ${listings().length} listings · ${esc(DATA?.scan?.window_label || "")}. A state is (slots left, stat total). Resale uses listings of the same state, interpolated when none exist.</p>`, { sub: "Everything the maths assumes is here and can be changed." });
  $("#f-item").addEventListener("change", async (e) => { S.itemId = Number(e.target.value); save(); await refresh(); });
  $("#f-stat").addEventListener("change", async (e) => { S.stat = e.target.value; save(); await refresh(); });
  const num = (id, key, f = Number) => $(id).addEventListener("change", (e) => { S[key] = f(e.target.value) || 0; save(); renderAll(); });
  num("#f-slots", "maxSlots"); num("#f-q", "sellQ"); num("#f-fee", "fee"); num("#f-destroy", "destroy"); num("#f-cap", "capital");
}

const stateLabel = (s, g) => `${s} slot${s === 1 ? "" : "s"} · ${S.stat === "critRate" || S.stat === "critDmg" ? pct(g, 0) : "+" + g}`;
const planHtml = (plan) => `<ol class="plan-steps">${plan.map((p) => p.do === "scroll" ? `<li>Scroll <b>${esc(p.scroll.label)}</b> at ${esc(stateLabel(p.s, p.g))} <span class="muted">(on fail: ${esc(p.onFail)})</span></li>` : `<li>${p.do === "sell" ? `Sell at ${esc(stateLabel(p.s, p.g))} for about ${meso(p.sellFor)}` : "Stop"}</li>`).join("")}</ol>`;

// ---------- merching ----------
function renderMerch() {
  const host = $("#view-merch");
  const m = market();
  const rows = merchRank({ listings: listings(), scrolls: active(), market: m, stat: S.stat, unit: unitOf(), destroy: S.destroy / 100, capital: S.capital || Infinity, minProfit: S.minProfit }).slice(0, 300).map((r) => { const c = m.cells.find((x) => x.s === r.s && x.g === r.g); return { ...r, vsMedian: c?.median ? r.price / c.median : null }; });
  const clean = listings().filter((l) => (l.slots ?? l.stats?.slots) === S.maxSlots);
  host.innerHTML = tile("Merching: which listings to buy", `<p class="small muted">Expected profit = what the best plan sells for (scrolling when it pays) minus the price. The “flip” column is the same without any scroll. Click a row's plan to read the steps.</p><div id="merch-table"></div><div id="merch-plan"></div>`,
    { sub: `${rows.length} listings with a positive expected profit${S.capital ? ` under ${meso(S.capital)}` : ""}. ${SCROLLS.length ? "" : "No scroll prices for this slot and stat yet: add them in Scrolls & rules."}` });
  const draw = () => {
    $("#merch-table").innerHTML = table({ columns: [
      { key: "price", label: "Buy at", num: true, cell: (r) => meso(r.price) },
      { key: "vsMedian", label: "vs usual", num: true, title: "Price against the median of listings in the same state. Far below usually means a mislisted or sniped item: check it is real.", cell: (r) => (r.vsMedian == null ? "—" : `<span class="${r.vsMedian < 0.5 ? "pos" : ""}">${Math.round(r.vsMedian * 100)}%</span>`) }, { key: "state", label: "State", cell: (r) => esc(stateLabel(r.s, r.g)), value: (r) => r.s * 1000 + r.g },
      { key: "cond", label: "Condition", cell: (r) => esc(conditionOf({ slots: r.s, stats: { [S.stat]: r.g } }, clean, { stat: S.stat, maxSlots: S.maxSlots }).kind) },
      { key: "firstScroll", label: "First step", cell: (r) => esc(r.firstScroll || (r.action === "sell" ? "sell as is" : "—")) },
      { key: "value", label: "Expected sale", num: true, cell: (r) => meso(r.value) }, { key: "profit", label: "Profit", num: true, cell: (r) => `<b class="${r.profit >= 0 ? "pos" : "neg"}">${meso(r.profit)}</b>` },
      { key: "roi", label: "Return", num: true, cell: (r) => pct(r.roi, 0) }, { key: "flipProfit", label: "Flip only", num: true, cell: (r) => (r.flipProfit == null ? "—" : meso(r.flipProfit)) },
      { key: "conf", label: "Price basis", cell: (r) => chip(r.conf, r.conf === "listed" ? "good" : r.conf === "thin" ? "warn" : "muted") },
      { key: "listed_at", label: "Listed", cell: (r) => (r.listed_at ? esc(ago(r.listed_at)) : "—") },
    ], rows, sort: sorts.merch, empty: "No listing has a positive expected profit with these assumptions. Lower the resale percentile, raise the budget cap, or scan the item again." });
  };
  draw();
  bindSort($("#merch-table"), sorts.merch, draw);
  $("#merch-table").addEventListener("click", (e) => {
    const tr = e.target.closest("tbody tr"); if (!tr) return;
    const idx = [...tr.parentNode.children].indexOf(tr);
    const sorted = [...rows].sort((a, b) => { const k = sorts.merch.key, get = (r) => (k === "state" ? r.s * 1000 + r.g : r[k]); return ((get(a) ?? -1e18) - (get(b) ?? -1e18)) * sorts.merch.dir || 0; });
    const r = sorted[idx]; if (!r) return;
    $("#merch-plan").innerHTML = tile(`Plan for the ${meso(r.price)} listing`, planHtml(r.plan), { sub: `${esc(stateLabel(r.s, r.g))} → expected sale ${meso(r.value)}` });
  });
}

// ---------- build route ----------
function renderBuild() {
  const host = $("#view-build");
  const m = market();
  const gs = m.cells.map((c) => c.g);
  const top = gs.length ? Math.max(...gs) : 0, lo = gs.length ? Math.min(...gs) : 0;
  const target = S.target ?? Math.min(top, lo + 4);
  const starts = startsFromListings(listings(), { stat: S.stat }).filter((x) => x.n >= 3);   // states with at least 3 listings
  const unit = unitOf();
  const one = (t) => {
    const built = buildCost({ starts: starts.filter((x) => x.g < t), scrolls: active(), market: m, target: t, unit, destroy: S.destroy / 100 });
    const finished = cheapestAtLeast(listings(), { stat: S.stat, target: t });
    return { target: t, built, finished };
  };
  const cur = one(target);
  const verdict = (r) => !r.built && !r.finished ? "Not reachable from the listings seen." : !r.finished ? "Scrolling is the only way: nobody lists one finished." : !r.built ? "Buying finished is the only way." : r.built.cost < r.finished.price ? `Scrolling saves ${meso(r.finished.price - r.built.cost)}.` : `Buying finished saves ${meso(r.built.cost - r.finished.price)}.`;
  const good = cur.built && cur.finished ? cur.built.cost < cur.finished.price : !!cur.built;
  host.innerHTML = tile("Cheapest route to a target", `<div class="form-row"><label class="field"><span class="field__label">Target ${esc(S.stat)} total (at least)</span><input id="b-target" type="number" value="${target}" step="${unit}"></label></div>
      <div class="two">
        <div class="verdict ${good ? "verdict--good" : "verdict--bad"}"><b>${esc(verdict(cur))}</b>
          <p class="small">${cur.built ? `Scroll route: <b>${cur.built.cost < 0 ? "profit " + meso(-cur.built.cost) : meso(cur.built.cost)}</b> expected net cost (selling failures and starting again)${cur.built.limited ? ` <span class="neg">at most 8 restarts: the market pays more for part-built items than they cost to build${cur.built.cost < 0 ? ", so a profit is expected; see Merching" : ""}</span>` : ""}. Start from a ${meso(cur.built.start.price)} item at ${esc(stateLabel(cur.built.start.s, cur.built.start.g))}.` : "No scroll route found."}<br>${cur.finished ? `Buy finished: <b>${meso(cur.finished.price)}</b> (${esc(stateLabel(cur.finished.slots ?? cur.finished.stats.slots, cur.finished.stats[S.stat]))}).` : "No finished listing at that stat."}</p></div>
        <div>${cur.built ? planHtml(cur.built.policy) : ""}</div></div>`,
    { sub: "Expected cost over many attempts: a failed try is sold at the resale price of its state and you buy a new start. Prices are the cheapest listings, so a route that needs many items may find them dearer." });
  host.insertAdjacentHTML("beforeend", tile("Every target", `<div id="ladder"></div>`, { sub: "Scrolling vs buying finished, for each stat total the market shows." }));
  const targets = [...new Set(m.cells.map((c) => c.g))].sort((a, b) => a - b).filter((g) => g > lo);
  const ladder = targets.map((t) => { const r = one(t); return { target: t, scroll: r.built?.cost ?? null, finished: r.finished?.price ?? null, best: r.built && r.finished ? (r.built.cost < r.finished.price ? "scroll" : "buy finished") : r.built ? "scroll" : r.finished ? "buy finished" : "—", saving: r.built && r.finished ? r.finished.price - r.built.cost : null }; });
  const draw = () => { $("#ladder").innerHTML = table({ columns: [{ key: "target", label: "Target", num: true }, { key: "scroll", label: "Scroll route", num: true, cell: (r) => (r.scroll == null ? "—" : r.scroll < 0 ? `<span class="pos">profit ${meso(-r.scroll)}</span>` : meso(r.scroll)) }, { key: "finished", label: "Buy finished", num: true, cell: (r) => meso(r.finished) }, { key: "best", label: "Cheaper" }, { key: "saving", label: "Saving (scroll)", num: true, cell: (r) => (r.saving == null ? "—" : `<span class="${r.saving >= 0 ? "pos" : "neg"}">${meso(r.saving)}</span>`) }], rows: ladder, sort: sorts.ladder }); };
  draw(); bindSort($("#ladder"), sorts.ladder, draw);
  $("#b-target").addEventListener("change", (e) => { S.target = Number(e.target.value); save(); renderBuild(); });
}

// ---------- market states ----------
function renderMarketStates() {
  const host = $("#view-market");
  const m = market();
  const clean = listings().filter((l) => (l.slots ?? l.stats?.slots) === S.maxSlots);
  const counts = {};
  for (const l of listings()) { if (!Number.isFinite(l.stats?.[S.stat])) continue; const k = conditionOf(l, clean, { stat: S.stat, maxSlots: S.maxSlots }).kind; counts[k] = (counts[k] || 0) + 1; }
  host.innerHTML = tile("Listings by condition", `<div class="kpis">${Object.entries(counts).map(([k, v]) => `<div class="kpi"><b>${v}</b><small>${esc(k)}</small></div>`).join("") || '<p class="empty">No listing with a readable stat.</p>'}</div>`, { sub: "Clean = all slots free. Below / average / above compares a clean item's stat with the clean listings (lowest, middle and highest third)." })
    + tile("Price of every state", `<div id="cells"></div>`, { sub: "How the market prices each (slots left, stat total). Resale = the chosen percentile of that state's listings." });
  const rows = m.cells.map((c) => ({ ...c, state: stateLabel(c.s, c.g) }));
  const draw = () => { $("#cells").innerHTML = table({ columns: [{ key: "s", label: "Slots left", num: true }, { key: "g", label: S.stat.toUpperCase(), num: true }, { key: "n", label: "Listings", num: true }, { key: "min", label: "Lowest", num: true, cell: (r) => meso(r.min) }, { key: "sell", label: "Resale", num: true, cell: (r) => meso(r.sell) }, { key: "median", label: "Median", num: true, cell: (r) => meso(r.median) }], rows, sort: sorts.cells }); };
  draw(); bindSort($("#cells"), sorts.cells, draw);
}

// ---------- scrolls ----------
function renderScrolls() {
  const host = $("#view-scrolls");
  host.innerHTML = tile("Scrolls used in the maths", `<p class="small muted">Odds and gains come from the knowledge file (workbook); prices from the hub when it has a usual price, else the workbook. Edit a price to try “what if”; it stays in this browser.</p><div id="sc-table"></div>
      <label class="view-menu__check"><input type="checkbox" id="sc-chaos"${S.chaos ? " checked" : ""}> Include Chaos scrolls (rules unverified; off by default)</label>`, { sub: `Slot: ${esc(SCROLLS.slot || "?")}, stat: ${esc(S.stat)}` })
    + tile("Rules assumed", `<ul class="small"><li>A scroll always uses one slot, pass or fail.</li><li>A failed scroll keeps the item unless you set a destroy chance above ${chip("assumption", "info")}.</li><li>Resale = a low percentile of listings in the same state; fees default to 0 ${chip("unverified", "warn")}.</li><li>Prices are market asks, not sold prices; the extension's sold history will refine this.</li></ul>`);
  const rows = SCROLLS.map((x) => ({ ...x }));
  const draw = () => {
    $("#sc-table").innerHTML = table({ columns: [
      { key: "label", label: "Scroll" }, { key: "success", label: "Success", num: true, cell: (r) => pct(r.success, 0) }, { key: "gain", label: "Gain", num: true },
      { key: "price", label: "Price used", num: true, cell: (r) => `<input class="sc-price" data-id="${esc(r.id)}" type="number" min="0" value="${r.price ?? ""}" style="width:9rem">` },
      { key: "hubPrice", label: "Hub", num: true, cell: (r) => (r.hubPrice != null ? meso(r.hubPrice) : "—") }, { key: "kbPrice", label: "Workbook", num: true, cell: (r) => meso(r.kbPrice) },
      { key: "status", label: "Status", cell: (r) => statusChip(r.status) }, { key: "source", label: "Source", cell: (r) => `<span class="small muted">${esc(r.source)}</span>` },
    ], rows, sort: sorts.scrolls, empty: "No scrolls known for this slot and stat yet. Scroll data for more slots comes from the extension (see Data)." });
  };
  draw(); bindSort($("#sc-table"), sorts.scrolls, draw);
  $("#sc-table").addEventListener("change", (e) => { const i = e.target.closest(".sc-price"); if (!i) return; S.prices[i.dataset.id] = Number(i.value); save(); loadItemData().then(renderAll); });
  $("#sc-chaos").addEventListener("change", (e) => { S.chaos = e.target.checked; save(); refresh(); });
}

// ---------- data ----------
function renderData() {
  const o = DATA?.scan;
  $("#view-data").innerHTML = tile("Where the data comes from", `<ul class="small"><li>Listings: cozy.markets item page, saved by the Chrome extension into the hub (${o ? esc(ago(o.captured_at)) : "no scan yet"}, window ${esc(o?.window_label || "—")}).</li><li>Scroll odds: workbook / knowledge file (${esc(KB?.generated_at || "?")}).</li><li>Scroll prices: hub usual price from cozy.markets, else the workbook.</li></ul>
      <p class="small">To refresh: use “Get new listings” in the bar above (opens cozy.markets, the extension reads every listing of this item).</p>`, { sub: "Nothing is guessed: states without listings are interpolated and marked." })
    + tile("Still to collect", `<ul class="small"><li>Sold prices and history per item (needed to price resale by what actually sold).</li><li>Glove, cape and earring scroll prices beyond the ones above; Chaos rules.</li><li>Base stat range of each item (below / above average from the item's own range).</li></ul>`, { sub: "On the roadmap (section 3.1)." });
}

function renderAll() { renderSetup(); renderMerch(); renderBuild(); renderMarketStates(); renderScrolls(); renderData(); }
async function refresh() { await loadItemData(); renderAll(); mountBar(); status(`${DATA?.item?.name || "Item"}: ${listings().length} listings.`); }

function mountBar() {
  mountSourceBar($("#source-bar"), { label: "Listings", source: { name: "cozy.markets", url: `https://cozy.markets/items/${S.itemId}` }, job: { kind: "items-scan", params: { ids: [S.itemId], window_seconds: 86400 } },
    load: async () => { const d = await hub(`/api/listings?item_id=${S.itemId}`, { ttl: 0 }); return { capturedAt: d.scan?.captured_at, count: d.listings?.length }; }, getLabel: "Get new listings", onUpdated: () => refresh() });
}

function switchView(v) {
  document.querySelectorAll(".tab").forEach((t) => { const on = t.dataset.view === v; t.classList.toggle("is-active", on); t.setAttribute("aria-selected", String(on)); });
  document.querySelectorAll(".view").forEach((s) => s.classList.toggle("is-active", s.id === "view-" + v));
  try { history.replaceState(null, "", "#" + v); } catch { /* ignore */ }
}

async function main() {
  await initShell({ appId: "scroll-lab", defaultNav: "left", defaultShape: "soft", footer: { about: "Expected profit of buying, scrolling and reselling gear. Your data stays on your computer.", sources: [{ name: "cozy.markets", url: "https://cozy.markets/", used: "Listings and scroll prices", ageFrom: "cozy" }, { name: "Workbook", url: "#", used: "Scroll odds and gains" }] } });
  try { KB = await (await fetch("/data/knowledge/sin.json", { cache: "no-store" })).json(); } catch { /* optional */ }
  try { ITEMS = (await hub("/api/scanned-items", { ttl: 0 })).items.filter((i) => i.listing_count > 0 || i.id === S.itemId); } catch (e) { status("The hub is off: " + e.message); return; }
  const hash = (location.hash || "").slice(1);
  const q = new URLSearchParams(location.search);
  if (q.get("item")) S.itemId = Number(q.get("item"));
  if (q.get("stat")) S.stat = q.get("stat");
  $("#tabs").addEventListener("click", (e) => { const b = e.target.closest(".tab"); if (b) switchView(b.dataset.view); });
  await refresh();
  if (["merch", "build", "market", "scrolls", "data"].includes(hash)) switchView(hash);
}
main().catch((e) => { console.error(e); status("Error: " + e.message); });
