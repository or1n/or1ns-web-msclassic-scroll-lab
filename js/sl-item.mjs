// Scroll Lab page: the item page, compare, history and the lab (split from main.mjs).
import "./sl-hot.mjs";
import { keepPosition } from "/shared/js/keep-position.mjs";
import { keepPlace } from "/shared/js/keep-place.mjs";
import { forecastView, FORECAST_TITLE } from "/shared/js/forecast.mjs";
import { scrollCalc, STALE } from "./scroll-api.mjs";
import { skeletonTable, errorBanner } from "/shared/js/data-states.mjs";
import { hub } from "/shared/js/hub.mjs";
import { loadInto } from "/shared/js/lazy-section.mjs";
import { meso, pct, ago, bindSort } from "/shared/js/bento.mjs";
import { html, svg, nothing, draw as paint, fresh, sty } from "/shared/js/view.mjs";
import { tableView } from "/shared/js/table-view.mjs";
import { tileView, badge } from "/shared/js/parts.mjs";
import { itemLink } from "/shared/js/item-link.mjs";
import { mountVariantPanel } from "/shared/js/variant-panel.mjs";
import { enhanceInputs } from "/shared/js/inputs.mjs";
import { genderOf, genderOk } from "/shared/js/gender.mjs";
import { MARKET_TAX } from "/shared/js/market-tax.mjs";
import { stepsView, merchSummary, routeSummary, planView } from "./steps.mjs";
import { FILTERS, applyFilter, compareKey, keepNode, pickItem } from "./logic.mjs";
import { usable, statsFor, STAT_LABEL, norm } from "/shared/js/scrolls-catalog.mjs";
import { ageMinutes, sellFactorFor, $, CAT, CLEAN, DATA, FC, ITEMMETA, ITEMSCANNED, LAB, S, SCROLLS, UNREAD, USED, active, addFirst, addTo, baseOfStat, gLabel, hubPostJson, iconView, labBody, labSettings, listings, loadCategory, loadItem, LOADERR, LOADS, recompute, save, slotOf, sorts, stateLabel, status, toned, unitOf } from "./sl-state.mjs";
import { scan } from "./sl-hot.mjs";
import { mountBar, refresh, refreshNow } from "./sl-start.mjs";

// ---------- the item page ----------
const bar = (v, max) => html`<span class="ui-bar ui-bar--pill"><i ${sty(`width:${Math.max(2, Math.min(100, (v / max) * 100))}%`)}></i></span>`;
function overviewHtml() {
  const ov = LAB.overview, rows = ov.ladder, c = ov.clean;
  const rng = (lo, hi) => (lo != null ? gLabel(lo) + " – " + gLabel(hi) : "—");
  return html`<div class="kpis">
      <div class="kpi"><b>${rng(c.lo, c.hi)}</b><small>clean ${STAT_LABEL[S.stat] || S.stat} on sale (${c.n} listings)</small></div>
      <div class="kpi"><b>${c.n ? gLabel(c.median) : "—"}</b><small>clean median (middle 80%: ${c.n ? gLabel(c.p10) + "–" + gLabel(c.p90) : "—"})</small></div>
      <div class="kpi"><b>${rng(ov.all.lo, ov.all.hi)}</b><small>whole market, every state (${ov.all.n})</small></div>
      ${ov.conditions.map((x) => html`<div class="kpi" title=${`cheapest ${meso(x.min)}, median ${meso(x.median)}`}><b>${x.n}</b><small>${x.kind} · from ${meso(x.min)}</small></div>`)}</div>
    <div class="clean-ladder"><h3 class="small">Clean (all ${S.maxSlots} slots free) by ${STAT_LABEL[S.stat] || S.stat}: what you can buy</h3>
      ${rows.length ? html`<div class="ladder" tabindex="0" role="region" aria-label="Prices by target, scrollable">${rows.map((r) => html`<div class="ladder__row"><span class="ladder__g">${gLabel(r.g)}</span>${bar(r.n, Math.max(...rows.map((x) => x.n)))}<span class="ladder__n">${r.n}×</span><span class="ladder__p">from ${meso(r.min)}</span><span class="ladder__m muted">median ${meso(r.med)}</span></div>`)}</div>` : html`<p class="empty">No clean listing with a readable stat yet. Scan this item.</p>`}</div>`;
}

// who, where and when for a listing: seller, shop name, channel, room, map, how long ago
const whereText = (l) => [l.listed_at ? "🕒 " + (ago(l.listed_at)) : null, l.channel != null ? "Ch " + l.channel : null, l.room != null ? "Room " + l.room : null, l.map_name && !/^free market\s*<\d+>$/i.test(String(l.map_name).trim()) ? (l.map_name) : null, l.shop ? "👤 " + (l.shop) : null, l.shop_title ? "🏪 “" + (l.shop_title) + "”" : null].filter(Boolean).map((x) => " · " + x).join("");   // plain text
// ---------- compare every variant of this slot ----------
// A scroll route is about the slot, never one item: steel, adamantium, blood, dark... claws of the same level are all candidates, so the cheapest way
// to reach a target total is looked for across every scanned item of this kind and level, with its own listings, prices and slots.
const CMP = new Map();   // compareKey -> rows, kept until the data changes
export const clearCompare = () => CMP.clear();
async function renderCompare(token, target) {
  const box = $("#compare-box"); if (!box || !DATA?.item) return;
  const cur = DATA.item, cat = cur.site_sub || S.cat;
  await loadCategory(cat);
  // variants: the same class, the same level, the same category and sub category (a Warrior's glove is not a variant of a Thief's)
  const meta = (CAT[cat] || []).find((i) => i.id === cur.id), myJob = meta?.job ?? cur.job ?? null, mySub = meta?.site_sub ?? cur.site_sub ?? cat;
  const peers = (CAT[cat] || []).filter((i) => (cur.level == null || i.level === cur.level) && (myJob == null || i.job === myJob) && (i.site_sub ?? mySub) === mySub && genderOk(genderOf(i.game_id)));
  if (peers.length < 2 || target == null) { fresh("", box); return; }
  fresh(tileView(`Every ${cat} at level ${cur.level ?? "?"}: cheapest to reach ${gLabel(target)} ${STAT_LABEL[S.stat] || S.stat}`, html`<p class="empty" id="cmp-msg">Comparing…</p>`, { sub: "The same routes, listings and prices as above, worked out for every variant of this slot." }), box);
  const rows = [];
  const unscanned = peers.filter((p) => !ITEMSCANNED.has(p.id));
  const scanned = peers.filter((p) => ITEMSCANNED.has(p.id));
  $("#cmp-msg") && ($("#cmp-msg").textContent = `Comparing ${scanned.length} of ${peers.length} variants on the hub…`);
  const key = compareKey({ ids: scanned.map((p) => p.id), settings: labSettings(), target, scrolls: active(), scannedAt: DATA.scan?.captured_at });
  if (!CMP.has(key)) {
    try {
      const r = await scrollCalc("compare", { settings: labSettings(), scrolls: active(), peerIds: scanned.map((p) => p.id), target, targets: [...new Set([target, ...LAB.ladder.map((x) => x.target).filter((x) => x >= target - 3 && x <= target + 4)])].slice(0, 12) }, { key: "compare", delay: 150 });
      if (r === STALE) return;
      CMP.set(key, r.rows);
    } catch (err) { if (token === CMPTOKEN) fresh(errorBanner({ message: "Could not compare the variants", error: err }), box); return; }
  }
  const all = CMP.get(key);
  rows.push(...all.filter((x) => x.target === target).map((x) => ({ ...x })));
  if (token !== CMPTOKEN) return;
  for (const u of unscanned) rows.push({ id: u.id, name: u.name, icon: u.icon_url, route: null, finished: null, start: null, listings: 0, how: "not scanned yet" });
  for (const r of rows) { r.best = Math.min(r.route ?? Infinity, r.finished ?? Infinity); r.how = r.how || (r.best === Infinity ? "—" : r.route != null && r.route <= (r.finished ?? Infinity) ? "scroll it" : "buy it finished"); }
  rows.sort((a, b) => a.best - b.best);
  fresh(html`${tileView(`Every ${cat} at level ${cur.level ?? "?"}: cheapest to reach ${gLabel(target)} ${STAT_LABEL[S.stat] || S.stat}`, tableView({ columns: [
    { key: "name", label: "Item", cell: (r) => html`<span class="tt-row-icon">${iconView({ icon_url: r.icon })}<b>${itemLink({ name: r.name })}</b>${r.id === cur.id ? html` <span class="badge badge--good">open</span>` : nothing}</span>`, value: (r) => r.name },
    { key: "best", label: "Cheapest", num: true, cell: (r) => (r.best === Infinity ? "—" : html`<b>${meso(r.best)}</b>`) },
    { key: "how", label: "How" },
    { key: "route", label: "Scroll route", num: true, cell: (r) => (r.route != null ? meso(r.route) : "—") },
    { key: "finished", label: "Buy finished", num: true, cell: (r) => (r.finished != null ? meso(r.finished) : "—") },
    { key: "start", label: "Start from", num: true, cell: (r) => (r.start != null ? meso(r.start) : "—") },
    { key: "listings", label: "Listings", num: true },
  ], rows, sort: { key: "best", dir: 1 } }), { sub: "The same routes, listings and prices as above, worked out for every variant of this slot." })}${unscanned.length ? html`<p class="small"><button type="button" class="btn btn--sm btn--primary" id="cmp-scan">Scan the ${unscanned.length} variant${unscanned.length === 1 ? "" : "s"} not scanned yet</button> <span class="muted">to include ${unscanned.map((u) => u.name).join(", ")}</span></p>` : nothing}`, box);
  $("#cmp-scan")?.addEventListener("click", () => scan(unscanned.map((u) => u.id), "the other variants of this slot"));
  drawRoutes(all, cur);
}
/** The workbook's Claw routes and Self-vs-buy tables: every variant x every target, make it or buy it finished, how often a try finishes, capital per try. */
function drawRoutes(all, cur) {
  const box = $("#routes-box"); if (!box) return;
  const rows = all.filter((x) => x.route != null || x.finished != null);
  const draw = () => paint(tableView({ columns: [
    { key: "name", label: "Item", cell: (r) => html`<span class="tt-row-icon">${iconView({ icon_url: r.icon })}<b>${itemLink({ name: r.name })}</b>${r.id === cur.id ? html` <span class="badge badge--good">open</span>` : nothing}</span>`, value: (r) => r.name },
    { key: "target", label: "Target", num: true, cell: (r) => gLabel(r.target) },
    { key: "verdict", label: "Cheaper" },
    { key: "route", label: "Make it", num: true, cell: (r) => (r.route == null ? "—" : meso(r.route)) },
    { key: "finished", label: "Buy finished", num: true, cell: (r) => (r.finished == null ? "—" : meso(r.finished)) },
    { key: "saving", label: "You save", num: true, cell: (r) => (r.saving == null ? "—" : toned(r.saving, meso(r.saving))) },
    { key: "chance", label: "A try finishes", num: true, cell: (r) => (r.chance == null ? "—" : pct(r.chance, 0)) },
    { key: "capital", label: "Mesos tied up per try", num: true, cell: (r) => (r.capital == null ? "—" : meso(r.capital)) },
    { key: "steps", label: "Scrolls, in order", cell: (r) => (r.steps?.length ? r.steps.join(" → ") : "—"), value: (r) => (r.steps || []).join(",") },
  ], rows, sort: sorts.routes }), $("#routes-table"));
  fresh(tileView("Routes and self vs buy: every variant, every target", html`<div id="routes-table"></div>`, { sub: "Make it yourself (buy a start, scroll, resell failures) or buy it finished, for each variant of this slot and several targets." }), box);
  draw(); bindSort($("#routes-table"), sorts.routes, draw);
}
let CMPTOKEN = 0;

// ---------- market history of this item (saved by the Chrome extension on every scan) ----------
function renderHistory(box) {
  if (!box || !DATA?.item) return;
  const item = DATA.item;
  // the box says what it reads (percent, time left) until the history is there; a failure shows the error and Try again, never an empty box
  loadInto(box, { label: "Reading market history", load: async ({ progress }) => { progress(0.1, `Reading the history of ${item.name}`); const h = await hub(`/api/history?item_id=${item.id}`, { ttl: 0 }); progress(0.9, "Drawing the history"); return h; },
    render: (h, el) => drawHistory(h, el, item) });
}
function drawHistory(h, box, item) {
  const snaps = (h?.snapshots || []).filter((s) => s.median != null), sales = h?.sales || [];
  const chart = (pts, key, label) => {
    if (pts.length < 2) return nothing;
    const W = 560, H = 140, pad = 34, ys = pts.map((p) => p[key]), lo = Math.min(...ys), hi = Math.max(...ys), t0 = Date.parse(pts[0].captured_at), t1 = Date.parse(pts.at(-1).captured_at) || t0 + 1;
    const X = (p) => pad + ((Date.parse(p.captured_at) - t0) / (t1 - t0 || 1)) * (W - pad - 8), Y = (v) => H - 18 - ((v - lo) / (hi - lo || 1)) * (H - 34);
    return html`<figure class="hchart"><figcaption class="small muted">${label}: ${meso(lo)} to ${meso(hi)}</figcaption><svg viewBox=${`0 0 ${W} ${H}`} role="img" aria-label=${`${label} over time`}><polyline fill="none" stroke="var(--accent)" stroke-width="2" points=${pts.map((p) => X(p).toFixed(1) + "," + Y(p[key]).toFixed(1)).join(" ")}/>${pts.map((p) => svg`<circle cx=${X(p).toFixed(1)} cy=${Y(p[key]).toFixed(1)} r="2.5" class="dot" fill="var(--accent)"><title>${new Date(p.captured_at).toLocaleString("en-GB")}: ${meso(p[key])}</title></circle>`)}</svg></figure>`;
  };
  const SALE_STATS = { watk: "W.ATK", matk: "M.ATK", str: "STR", dex: "DEX", int: "INT", luk: "LUK", acc: "ACC", avoid: "AVOID", critRate: "Crit", critDamage: "Crit DMG", wdef: "W.DEF", mdef: "M.DEF", speed: "Speed", jump: "Jump" };
  const body = html`${snaps.length >= 2 ? html`${chart(snaps, "median", "Median listed price")}${chart(snaps.filter((s) => s.day_sold_avg != null).map((s) => ({ ...s, sold_avg: s.day_sold_avg })), "sold_avg", "Average sold price (per day)")}` : html`<p class="small muted">The history builds with every scan: each scan saves the market numbers of that moment. It needs two scans of this item to draw a line (restart the hub once if it is older than the history feature).</p>`}
    ${sales.length ? tableView({ columns: [
      { key: "sold_at", label: "Sold", cell: (r) => ago(r.sold_at), value: (r) => Date.parse(r.sold_at) },
      { key: "price", label: "Price", num: true, cell: (r) => meso(r.price) },
      { key: "stats", label: "Stats", cell: (r) => { const st = r.stats?.st || r.stats || {}, sl = r.stats?.sl ?? r.stats?.slots; const parts = Object.keys(SALE_STATS).filter((k) => Number(st[k])).map((k) => SALE_STATS[k] + " " + st[k]); if (sl != null) parts.unshift(sl + " slots"); return parts.length ? html`<small>${parts.join(" · ")}</small>` : html`<span class="muted">—</span>`; }, value: (r) => Number((r.stats?.st || r.stats || {})[S.stat]) || 0 },
      { key: "shop", label: "Seller", cell: (r) => r.shop || "—" }, { key: "shop_title", label: "Shop", cell: (r) => (r.shop_title ? "“" + r.shop_title + "”" : "—") },
      { key: "channel", label: "Where", cell: (r) => (r.channel != null ? "Ch " + r.channel : "—") + (r.room != null ? " · Room " + r.room : "") },
    ], rows: sales.slice(0, 40), sort: { key: "sold_at", dir: -1 } }) : nothing}`;
  fresh(tileView(`History: ${item.name}`, body, { sub: "Market numbers and the sales seen on cozy.markets (each sale once, with the seller, shop, channel and room)." }), box);
}

// ---------- page order: what you set once first (market states, filters, citizenship), then the rules, the item and its routes ----------
/** @type {[RegExp, number][]} */
const LAB_ORDER = [[/^Item group/, 1], [/^Market: /, 2], [/^Scrolls & rules/, 3], [/^Market states \(/, 4], [/^Cheapest route/, 5], [/^Every .+ at level/, 6], [/^Clean variants/, 7], [/^Merching/, 8], [/^Every option/, 9], [/^History/, 10], [/^Removed listings/, 11]];
function arrangeLab() {
  const lab = $("#lab"); if (!lab) return;
  let top = $("#lab-settings"); if (!top) { top = document.createElement("div"); top.id = "lab-settings"; $("#picker")?.before(top); }
  for (const el of [...lab.children]) {
    const t = (el.querySelector(".tile__head h2, .tile__head h3, .tile__title, summary, h2, h3")?.textContent || "").trim();
    if (/^Market states and filters/.test(t)) { top.replaceChildren(el); continue; }
  }
  // put the blocks in this order in the page itself (the Arrange layout follows the page order unless you moved blocks yourself)
  const rank = (el) => { const t = (el.querySelector(".tile__head h2, .tile__head h3, .tile__title, summary, h2, h3")?.textContent || "").trim(); const hit = LAB_ORDER.find(([re]) => re.test(t)); return hit ? hit[1] : 12; };
  const kids = [...lab.children], sorted = [...kids].sort((a, b) => rank(a) - rank(b));
  if (sorted.some((el, i) => el !== kids[i])) sorted.forEach((el) => lab.appendChild(el));
  // blocks the Arrange layout does not track (filled in later) sit right after the block before them
  let prev = "0"; for (const el of lab.children) { if (el.dataset.bentoId && el.style.order) prev = el.style.order; else if (el.style.order !== prev) el.style.order = prev; }
  // the item group: every scanned item of the same type and level (all level 40 claws), to switch between them in one click
  if (DATA?.item && !$("#item-group", lab)) {
    const it = DATA.item, mates = (ITEMMETA || []).filter((i) => i.site_sub === it.site_sub && i.level === it.level).sort((a, b) => a.name.localeCompare(b.name));
    if (mates.length > 1) addFirst(lab, html`<section id="item-group" class="tile-surface pad"><div class="tile__head"><h3 class="tile__title">Item group: every ${it.site_sub || "item"} at level ${it.level ?? "?"}</h3></div><div class="cluster">${mates.map((m) => html`<button type="button" class="btn btn--sm" data-group-item="${m.id}" aria-pressed="${m.id === it.id}">${m.name} <span class="muted small">${m.listing_count}</span></button>`)}</div></section>`);
  }
}
{ const lab = document.getElementById("lab"); if (lab) { let t = 0; new MutationObserver(() => { arrangeLab(); clearTimeout(t); t = /** @type {any} */ (setTimeout)(arrangeLab, 600); }).observe(lab, { childList: true, subtree: true }); arrangeLab(); } }
document.addEventListener("click", async (e) => { const b = /** @type {any} */ (e.target).closest?.("[data-group-item]"); if (!b) return; pickItem(S, b.dataset.groupItem); save();
  // only the item's own blocks change: the characters, filters and picker above stay as they are (no full redraw, no jump)
  document.querySelectorAll("[data-group-item]").forEach((x) => x.setAttribute("aria-pressed", String(x === b)));
  await keepPosition(document.body, async () => { if (!(await loadItem())) return; renderLab(); mountBar(); }, { key: b.dataset.groupItem });
  status(`${DATA?.item?.name || "Item"}: ${listings().length} listings kept.`); });

export function renderLab() { return keepPosition(document.body, renderLabNow); }
function renderLabNow() {
  const host = $("#lab");
  if (!LAB) { fresh(errorBanner({ message: "The hub could not work this item out", error: LOADERR, onRetry: () => refresh() }), host); return; }
  const m = { cells: LAB.cells }, unit = unitOf(), sc = active();
  const target = LAB.route.target;
  const cur = { target, built: LAB.route.built, finished: LAB.route.finished };
  const slotStats = statsFor(slotOf());
  const verdict = !cur.built && !cur.finished ? "Not reachable from the listings seen." : !cur.finished ? "Scrolling is the only way: nobody lists one finished." : !cur.built ? "Buying finished is the only way." : cur.built.cost < cur.finished.price ? `Scrolling saves ${meso(cur.finished.price - cur.built.cost)}.` : `Buying finished saves ${meso(cur.built.cost - cur.finished.price)}.`;
  const good = cur.built && cur.finished ? cur.built.cost < cur.finished.price : !!cur.built;
  const maxGain = LAB.route.maxGain;
  const why = cur.built && cur.built.cost > 1e9 ? html`<p class="small neg">That is huge because the target is far above what the clean items have: ${S.maxSlots} slots can add at most ${gLabel(maxGain)} even if every scroll passes, and the risky scrolls usually fail, so many items are burned on the way.</p>` : "";
  const best = cur.built?.cheapestNow;
  const cleanLo = LAB.route.cleanLo, cleanHi = LAB.route.cleanHi;
  fresh([tileView(`Market: ${DATA?.item?.name || "this item"}`, overviewHtml(), { sub: "What the clean ones look like and what is on sale, from every listing kept." }), tileView(`Cheapest route: ${DATA?.item?.name || "this item"} to ${gLabel(target)} ${STAT_LABEL[S.stat] || S.stat}`, html`<div class="form-row">
        <label class="field"><span class="field__label">Stat to scroll</span><select id="b-stat">${slotStats.map((s) => html`<option value="${s}" ?selected=${s === S.stat}>${STAT_LABEL[s] || s}</option>`)}</select></label>
        <label class="field"><span class="field__label">Target total (at least) · clean ${cleanLo != null ? gLabel(cleanLo) + "–" + gLabel(cleanHi) : "?"}</span><input id="b-target" type="number" value="${target}" step="${unit}" min=${cleanLo ?? nothing}></label>
        <label class="field"><span class="field__label" title="How many you buy before you start reselling the failed ones, so you do not run back and forth for every single item">Items I buy at a time</span><input id="b-batch" type="number" min="1" max="200" value="${S.batch || 5}"></label></div>
      ${UNREAD ? html`<p class="small muted">${STAT_LABEL[S.stat] || S.stat} is not shown on any listing of this item (cozy.markets does not give it for ${DATA?.item?.site_sub || "this kind of item"}), so the ${UNREAD} listings with known slots count as ${gLabel(baseOfStat())}. <label class="field" ${sty("display:inline-flex;gap:.4rem;align-items:center")}>Count them as <input id="b-unread" type="number" step="${unit}" value="${baseOfStat()}" ${sty("width:5rem")}></label></p>` : ""}
      ${sc.length ? "" : html`<p class="empty">No usable scroll for ${STAT_LABEL[S.stat] || S.stat} on this slot yet: its gain or price is unknown (nothing is guessed). See “Scrolls & rules” below, then scan the scrolls.</p>`}
      <div class="route-cards">
        <div class="rcard"><small>Scroll route</small><b>${cur.built ? (cur.built.cost < 0 ? "profit " + meso(-cur.built.cost) : meso(cur.built.cost)) : "—"}</b><span>expected net cost${cur.built?.limited ? " · sells only when slots are used up" : ""}</span></div>
        <div class="rcard"><small>Buy it finished</small><b>${cur.finished ? meso(cur.finished.price) : "—"}</b><span>${cur.finished ? (stateLabel(cur.finished.slots ?? cur.finished.stats.slots, cur.finished.stats[S.stat])) + whereText(cur.finished) + (LAB.route.finishedFresh ? "" : " · ⚠ listed over an hour ago: may be gone") : "nobody lists one"}</span></div>
        <div class="rcard rcard--verdict ${good ? "is-good" : "is-bad"}"><small>Verdict</small><b>${verdict}</b>${best && cur.built && best.cost < cur.built.cost ? html`<span>The cheapest listing right now gets you there for about ${meso(best.cost)}.</span>` : ""}</div>
        <div class="rcard" title="${FORECAST_TITLE}"><small>This item in 30 days</small><b>${forecastView(FC)}</b></div>
        <div class="rcard"><small>Start from</small><b>${cur.built ? meso(cur.built.start.price) : "—"}</b><span>${cur.built ? (stateLabel(cur.built.start.s, cur.built.start.g)) : ""}</span></div>
      </div>${why}
      ${cur.built ? (() => { const tb = cur.built.table; if (!tb) return ""; const nm = (s0, g0) => `${s0} slot${s0 === 1 ? "" : "s"} left, ${gLabel(g0)} ${STAT_LABEL[S.stat] || S.stat}`; return planView({ summary: routeSummary(tb, { start: cur.built.start.price, cost: cur.built.cost, batch: S.batch || 5 }), tree: stepsView(tb, { state: nm }) }); })() : ""}
      <details class="more"><summary>Every target the market shows: what it costs to make and what it sells for</summary><div id="ladder"></div></details>`,
      { sub: "Start from the best clean (or part-scrolled) listing, scroll slot by slot, sell what fails, buy again if needed. Each column is one slot." })], host);
  const ladder = LAB.ladder;
  const drawLadder = () => paint(tableView({ columns: [{ key: "target", label: "Target", num: true, cell: (r) => gLabel(r.target) }, { key: "scroll", label: "Scroll route", num: true, cell: (r) => (r.scroll == null ? "—" : r.scroll < 0 ? html`<span class="pos">profit ${meso(-r.scroll)}</span>` : meso(r.scroll)) }, { key: "finished", label: "Buy finished", num: true, cell: (r) => meso(r.finished) }, { key: "best", label: "Cheaper" }, { key: "saving", label: "Saving (scroll)", num: true, cell: (r) => (r.saving == null ? "—" : toned(r.saving, meso(r.saving))) },
    { key: "sell", label: "Sells for (after fee)", num: true, cell: (r) => (r.sell == null ? "—" : meso(r.sell)) },
    { key: "margin", label: "Margin if you make and sell it", num: true, cell: (r) => (r.margin == null ? "—" : toned(r.margin, html`${meso(r.margin)}${r.marginPct != null ? html` <small>(${pct(r.marginPct, 0)})</small>` : nothing}`)) },
    { key: "chance", label: "A try finishes", num: true, cell: (r) => (r.chance == null ? "—" : pct(r.chance, 0)) },
    { key: "capital", label: "Mesos tied up per try", num: true, cell: (r) => (r.capital == null ? "—" : meso(r.capital)) },
    { key: "startN", label: "Starts for sale", num: true, cell: (r) => (r.startN == null ? "—" : r.startN < 3 ? html`<span class="neg" title=${`Only ${r.startN} listing${r.startN === 1 ? "" : "s"} of the state you start from: a one-off, not something to repeat`}>${r.startN}</span>` : r.startN) }], rows: ladder, sort: sorts.ladder }), $("#ladder"));
  drawLadder(); bindSort($("#ladder"), sorts.ladder, drawLadder);
  $("#b-batch")?.addEventListener("change", (e) => { S.batch = Math.max(1, Math.min(200, Number(/** @type {any} */ (e.target).value) || 5)); save(); keepPlace(() => renderLab(), e.target); });
  $("#b-target").addEventListener("change", (e) => { S.target = Number(/** @type {any} */ (e.target).value); save(); recalc(e.target); });   // the box stays where it is on screen
  $("#b-unread")?.addEventListener("change", (e) => { S.unread = /** @type {any} */ (e.target).value === "" ? null : Number(/** @type {any} */ (e.target).value); save(); recalc(e.target); });
  $("#b-stat").addEventListener("change", async (e) => { S.stat = /** @type {any} */ (e.target).value; S.target = null; S.unread = null; save(); await keepPlace(refreshNow, e.target); });

  // merching: cards for the best listings, the full table underneath
  const rows = LAB.merch;
  // every stat this listing shows (accuracy, crit, slots, attack, magic attack...): a listing below its usual value is explained by these
  const STAT_NAMES = { slots: "Slots", watk: "W.ATK", matk: "M.ATK", luk: "LUK", dex: "DEX", str: "STR", int: "INT", acc: "ACC", avoid: "AVOID", critRate: "Crit rate", critDamage: "Crit DMG", wdef: "W.DEF", mdef: "M.DEF", speed: "Speed", jump: "Jump", req_level: "Req Lv" };
  const statLine = (r) => Object.keys(STAT_NAMES).filter((k) => Number.isFinite(r.stats?.[k]) && r.stats[k] !== 0).map((k) => `${STAT_NAMES[k]} ${(String(r.stats[k]))}`).join(" · ");
  const cardHtml = (r, i) => html`<article class="mcard" data-i="${i}">
      <header class="mcard__top"><b class="mcard__price">${meso(r.price)}</b><span class="mcard__profit ${r.profit >= 0 ? "pos" : "neg"}">${r.profit >= 0 ? "+" : ""}${meso(r.profit)} <small>(${pct(r.roi, 0)})</small></span></header>
      <div class="mcard__chips"><span class="stat-chip stat-chip--good"><small>${STAT_LABEL[S.stat] || S.stat}</small>${gLabel(r.g)}</span><span class="stat-chip"><small>slots</small>${r.s}</span><span class="badge badge--muted">${r.kind}</span>${r.vsMedian != null ? html`<span class="badge ${r.vsMedian < 0.5 ? "badge--warn" : "badge--muted"}" title="Price against the median of the same state">${Math.round(r.vsMedian * 100)}% of usual</span>` : ""}</div>
      ${r.trade ? html`<div class="mcard__chips"><span class="badge badge--${r.trade.tier === "sure" ? "good" : r.trade.tier === "steady" ? "info" : "warn"}" title="How often this plan ends with a profit">wins ${pct(r.trade.pProfit, 0)}</span><span class="badge badge--muted" title="Worst and best ending, counting the purchase and every scroll">worst ${meso(r.trade.worst)} · best ${meso(r.trade.best)}</span><span class="badge badge--muted" title="Price plus the scrolls you expect to use">capital ${meso(r.trade.invested)}</span>${r.trade.sellDays != null ? html`<span class="badge badge--muted" title="How long a sale at this price waits, from the hub's sales">~${r.trade.sellDays < 1 ? Math.round(r.trade.sellDays * 24) + " h" : r.trade.sellDays.toFixed(1) + " d"} to sell</span>` : nothing}</div>` : nothing}
      <div class="mcard__stats small">${statLine(r) || html`<span class="muted">no stats saved for this listing</span>`}</div>
      <div class="mcard__plan"><img class="scroll-ico" src="/shared/assets/app-icons/sc-${r.firstTier || "lesser"}.png" alt="" width="20" height="20"><span>${r.firstScroll ? "First: " + (r.firstScroll) : r.action === "sell" ? "Sell as it is" : "—"}</span><span class="muted" title=${`The market takes ${MARKET_TAX * 100}% of every sale; NPC sales pay no tax`}>→ you receive ~${meso(r.gross)} after tax</span></div>
      <div class="mcard__math"><span>bought ${meso(r.price)}</span><span>+ scrolls ~${meso(r.spend)}</span><span>= in ${meso(r.price + r.spend)}</span><span>you get back ~${meso(r.gross)} after tax</span></div>
      <footer class="mcard__who"><span title="Seller's shop name">${r.shop ? "🏪 " + (r.shop) : html`<span class="muted">seller unknown (scan again)</span>`}</span>${r.shop_title ? html`<span class="muted mcard__title">“${r.shop_title}”</span>` : ""}<span class="muted">${r.channel != null ? "Ch " + r.channel : ""}${r.room != null ? " · Room " + r.room : ""}${r.map_name && !/^free market\s*<\d+>$/i.test(String(r.map_name).trim()) ? " · " + (r.map_name) : ""}${r.listed_at ? " · " + (ago(r.listed_at)) : ""}</span>
        <span class="mcard__acts"><button type="button" class="btn btn--sm" data-plan="${i}">Steps</button><button type="button" class="btn btn--sm btn--ghost" data-gone="${i}" title="Gone, sold or fake: leave it out (Removed listings can bring it back)">Unavailable</button></span></footer>
    </article>`;
  addTo(host, html`<div id="history-box"></div>`);
  // history and variants are read once per loaded item: a redraw (batch, filters) keeps their nodes
  const hist = keepNode(KEPT, "history", `${S.itemId}|${LOADS}`, () => document.createElement("div"));
  $("#history-box").append(hist.node);
  if (hist.isNew) renderHistory(hist.node);
  addTo(host, html`<div id="compare-box"></div><div id="routes-box"></div>`);
  renderCompare(++CMPTOKEN, target);
  addTo(host, tileView(`Merching ${DATA?.item?.name || ""}: which listings to buy`, html`<p class="small muted">Every sale pays the ${MARKET_TAX * 100}% meso tax of the market (trades, Free Market shops and NX stalls alike). The seller gets ${100 - MARKET_TAX * 100}%; what you pay as a buyer is unchanged.</p>
      <div class="form-row"><label class="field"><span class="field__label">Listed within (min, 60 max)</span><input id="m-age" type="number" min="1" max="60" value="${ageMinutes()}" ${sty("width:5rem")} aria-label="Minutes"></label></div>
      <p class="small muted">Expected profit = what the best plan sells for (after fee) minus the price. Mark a listing “Unavailable” when it is gone: it stays out of every calculation, even if a later scan brings it back.</p>
      <div class="mcards">${rows.length ? rows.slice(0, 12).map(cardHtml) : html`<p class="empty">No listing from the last hour has a positive expected profit with these assumptions. Older listings are gone or sniped, so scan again for fresh ones (or lower the resale percentile).</p>`}</div><div id="merch-plan"></div>
      <details class="more"><summary>All ${rows.length} as a table</summary><div id="merch-table"></div></details>`,
    { sub: `${rows.length} listings with a positive expected profit${S.capital ? ` under ${meso(S.capital)}` : ""}.` }));
  addTo(host, tileView("Price gaps", html`<p class="small muted">Listings of the last 24 hours priced well under what their own state (slots left, stat) normally lists for, with at least 3 listings in that state. A gap is not a profit: check the seller and the age first.</p><div id="gap-table"></div>`, { sub: `${LAB.gaps.length} listing${LAB.gaps.length === 1 ? "" : "s"} at least 15% under their state's median.` }));
  const drawG = () => paint(tableView({ columns: [{ key: "price", label: "Price", num: true, cell: (r) => meso(r.price) }, { key: "median", label: "State median", num: true, cell: (r) => meso(r.median) }, { key: "gap", label: "Gap", num: true, cell: (r) => html`<b class="pos">${meso(r.gap)}</b> <small>(${pct(r.gapPct, 0)})</small>`, value: (r) => r.gap }, { key: "state", label: "State", cell: (r) => stateLabel(r.s, r.g), value: (r) => r.s * 1000 + r.g }, { key: "kind", label: "Condition" }, { key: "n", label: "In state", num: true }, { key: "shop", label: "Seller", cell: (r) => r.shop || "—" }, { key: "listed_at", label: "Listed", cell: (r) => (r.listed_at ? ago(r.listed_at) : "—") }], rows: LAB.gaps, sort: sorts.gaps, empty: "No listing is that far under its state." }), $("#gap-table"));
  drawG(); bindSort($("#gap-table"), sorts.gaps, drawG);
  const drawM = () => paint(tableView({ columns: [
    { key: "price", label: "Buy at", num: true, cell: (r) => meso(r.price) },
    { key: "vsMedian", label: "vs usual", num: true, cell: (r) => (r.vsMedian == null ? "—" : Math.round(r.vsMedian * 100) + "%") },
    { key: "state", label: "State", cell: (r) => stateLabel(r.s, r.g), value: (r) => r.s * 1000 + r.g },
    { key: "value", label: "Expected sale", num: true, cell: (r) => meso(r.value) },
    { key: "capital", label: "Capital", num: true, cell: (r) => (r.trade ? meso(r.trade.invested) : "—"), value: (r) => r.trade?.invested ?? 0 },
    { key: "wins", label: "Wins", num: true, cell: (r) => (r.trade ? pct(r.trade.pProfit, 0) : "—"), value: (r) => r.trade?.pProfit ?? 0 },
    { key: "sellDays", label: "Time to sell", num: true, cell: (r) => (r.trade?.sellDays == null ? "—" : r.trade.sellDays < 1 ? Math.round(r.trade.sellDays * 24) + " h" : r.trade.sellDays.toFixed(1) + " d"), value: (r) => r.trade?.sellDays ?? 0 }, { key: "profit", label: "Profit", num: true, cell: (r) => html`<b class=${r.profit >= 0 ? "pos" : "neg"}>${meso(r.profit)}</b>` },
    { key: "shop", label: "Seller", cell: (r) => r.shop || "—" }, { key: "channel", label: "Ch", num: true, cell: (r) => r.channel ?? "—" }, { key: "room", label: "Room", num: true, cell: (r) => r.room ?? "—" },
    { key: "listed_at", label: "Listed", cell: (r) => (r.listed_at ? ago(r.listed_at) : "—") },
  ], rows, sort: sorts.merch }), $("#merch-table"));
  drawM(); bindSort($("#merch-table"), sorts.merch, drawM);
  host.onclick = async (e) => {
    const plan = /** @type {any} */ (e.target).closest("[data-plan]"), gone = /** @type {any} */ (e.target).closest("[data-gone]");
    if (plan) { const r = rows[Number(plan.dataset.plan)]; if (r) { const nm = (s0, g0) => `${s0} slot${s0 === 1 ? "" : "s"} left, ${gLabel(g0)} ${STAT_LABEL[S.stat] || S.stat}`; fresh(skeletonTable({ rows: 4, cols: 3, label: "Working out the steps" }), $("#merch-plan")); try { const tb = (await scrollCalc("policy", labBody({ s: r.s, g: r.g, price: r.price }), { key: "policy" })).table; if (tb) fresh(tileView(`Plan for the ${meso(r.price)} listing`, planView({ summary: merchSummary(tb, { price: r.price, stat: nm }), tree: stepsView(tb, { state: nm }) }), { sub: `${(nm(r.s, r.g))}.` }), $("#merch-plan")); } catch (err) { fresh(errorBanner({ error: err }), $("#merch-plan")); } } }
    if (gone) { const r = rows[Number(gone.dataset.gone)]; if (r?.sig) { await hubPostJson("/api/listing-flags", { item_id: S.itemId, sig: r.sig, price: r.price, reason: "unavailable", detail: { shop: r.shop, channel: r.channel, room: r.room, state: stateLabel(r.s, r.g) } }); await refresh(); } }
  };
  $("#m-age").addEventListener("change", (e) => { S.ageValue = Math.max(1, Math.min(60, Number(/** @type {any} */ (e.target).value) || 60)); S.ageUnit = "min"; save(); recalc(e.target); });

  // every choice at one state, side by side: nothing is ruled out in advance
  addTo(host, tileView("Every option at one state", html`<p class="small muted">Pick slots left and the gain so far: the value of selling as it is and of each scroll once (then playing on the best way), from the market and scroll prices above. The best row is what the plan does, unless the 10% scroll setting is above 0.</p>
    <div class="filters"><label class="field"><span class="field__label">Slots left</span><input id="opt-s" type="number" min="0" max="12" value="${S.optS ?? S.maxSlots}"></label><label class="field"><span class="field__label">Gain so far</span><input id="opt-g" type="number" min="0" max="200" value="${S.optG ?? 0}"></label></div><div id="opt-out"></div>`));
  const drawOpt = async () => {
    const s0 = Number($("#opt-s").value) || 0, g0 = Number($("#opt-g").value) || 0; S.optS = s0; S.optG = g0;
    let rows = [];
    try { const r = await scrollCalc("options", labBody({ s: s0, g: g0 }), { key: "options", delay: 150 }); if (r === STALE) return; rows = r.rows; } catch (err) { fresh(errorBanner({ error: err }), $("#opt-out")); return; }
    paint(tableView({ columns: [
      { key: "action", label: "Option", cell: (r) => (r.action === "sell" ? "Sell as it is" : html`${r.scroll.label || r.scroll.tier}${r.best ? html` ${badge("best", "good")}` : nothing}`), value: (r) => r.value * 0 + (r.action === "sell" ? "0" : r.scroll.tier) },
      { key: "price", label: "Scroll price", num: true, cell: (r) => (r.action === "sell" ? "" : meso(r.spend)), value: (r) => r.spend },
      { key: "pPass", label: "Passes", num: true, cell: (r) => (r.pPass == null ? "" : pct(r.pPass, 0)), value: (r) => r.pPass },
      { key: "pBoom", label: "Item destroyed", num: true, cell: (r) => (r.pBoom ? pct(r.pBoom, 0) : "0%"), value: (r) => r.pBoom },
      { key: "value", label: "Expected value", num: true, cell: (r) => meso(r.value), value: (r) => r.value },
      { key: "vs", label: "Against the best", num: true, cell: (r) => (r.best ? "" : meso(r.vsBest)), value: (r) => r.vsBest },
    ], rows, sort: { key: "value", dir: -1 }, empty: "No price for this state yet." }), $("#opt-out"));
  };
  $("#opt-s").addEventListener("change", drawOpt); $("#opt-g").addEventListener("change", drawOpt); drawOpt();

  // clean stat variants (below average, base, above average): buy which one, scroll it, resell; every first-slot choice priced
  addTo(host, tileView("Clean variants: buy and scroll", html`<div id="variants-out"></div>`));
  const vArgs = { itemId: S.itemId, target: Number(S.target) || null, scrolls: usable(SCROLLS || []), stats: [S.stat === "critDmg" ? "critDamage" : S.stat] };
  const variants = keepNode(KEPT, "variants", JSON.stringify([vArgs, LOADS]), () => document.createElement("div"));
  $("#variants-out").append(variants.node);
  if (variants.isNew) mountVariantPanel(variants.node, vArgs);
  // background data, collapsed
  addTo(host, html`<section class="tile-surface" id="lab-filters"><header class="tile__head"><h2 class="tile__title">Market states and filters</h2><p class="tile__sub">Resale, risk, capital and which listings count as real, for every item below</p></header><div class="tile__body">${assumptionsHtml()}</div></section><details class="more tile-surface pad" open><summary>Market states (price of every slots × stat)</summary><div id="cells"></div></details><details class="more tile-surface pad" open><summary>Scrolls & rules for ${STAT_LABEL[S.stat] || S.stat}</summary><div id="sc-table"></div></details>`);
  const gone = DATA?.removed || [];
  addTo(host, html`<details class="more tile-surface pad" open><summary>Removed listings (${gone.length}): marked unavailable</summary>${gone.length ? html`<div class="removed">${gone.map((g, i) => html`<div class="removed__row"><span>${meso(g.price)} · ${stateLabel(g.slots ?? g.stats?.slots, g.stats?.[S.stat])} · ${g.shop || "seller unknown"} · ${g.channel != null ? "Ch " + g.channel : ""}</span><button type="button" class="btn btn--sm" data-restore="${i}">Bring back</button></div>`)}</div>` : html`<p class="empty">Nothing removed.</p>`}</details>`);
  host.querySelectorAll("[data-restore]").forEach((bt) => bt.addEventListener("click", async () => { const g = gone[Number(bt.dataset.restore)]; await hubPostJson("/api/listing-flags", { item_id: S.itemId, sig: g.sig, restore: true }); await refresh(); }));
  const crow = m.cells.map((c) => ({ ...c }));
  const drawC = () => paint(tableView({ columns: [{ key: "s", label: "Slots left", num: true }, { key: "g", label: (STAT_LABEL[S.stat] || S.stat).toUpperCase(), num: true, cell: (r) => gLabel(r.g) }, { key: "n", label: "Listings", num: true }, { key: "min", label: "Lowest", num: true, cell: (r) => meso(r.min) }, { key: "sell", label: "Resale", num: true, cell: (r) => meso(r.sell) }, { key: "median", label: "Median", num: true, cell: (r) => meso(r.median) }], rows: crow, sort: sorts.cells }), $("#cells"));
  drawC(); bindSort($("#cells"), sorts.cells, drawC);
  renderScrollRules();
  enhanceInputs(host);
}

function assumptionsHtml() {
  return html`<p class="small muted">Known and fixed: ${S.maxSlots} upgrade slots when clean (from the item), ${MARKET_TAX * 100}% market tax on every sale, and each scroll's own destroy chance (Chaos: 50% on failure).</p>
    <div class="form-row">
    <label class="field"><span class="field__label" title="Used only where the market has no sold or listed data for a state: resale = this percentile of the listings in that state">Resale percentile (%)</span><input id="f-q" type="number" min="0" max="100" value="${S.sellQ}"></label>
    <label class="field"><span class="field__label" title="Realistic: a sale pays what the hub's sales show against the asked price (about ${Math.round(sellFactorFor(DATA?.item?.id, DATA?.item?.site_sub || DATA?.item?.category) * 100)}% for this item). Asked prices: value resales at the asks, as the old lab did.">Resale value basis</span><select id="f-basis"><option value="realistic" ?selected=${S.sellBasis !== "asks"}>Realistic sales</option><option value="asks" ?selected=${S.sellBasis === "asks"}>Asked prices</option></select></label>
    <label class="field"><span class="field__label" title="Use the 10% scroll first when that costs at most this share of the plan with the best average: a failed one is sold with one slot less. 0 = always the best average.">Try the 10% scroll first (% I accept to lose)</span><input id="f-risk" type="number" min="0" max="50" value="${S.riskTol ?? 0}"></label>
    <label class="field"><span class="field__label">Capital cap (meso, 0 = none)</span><input id="f-cap" type="number" min="0" step="100000" value="${S.capital}"></label>
    <label class="field"><span class="field__label" title="Below this share of the usual price for its state a listing is treated as a mistake or already gone.">Hide below (% of usual)</span><input id="f-low" type="number" min="0" max="100" value="${S.low}"></label>
    <label class="field"><span class="field__label">Hide above (% of usual)</span><input id="f-high" type="number" min="100" max="2000" value="${S.high}"></label></div>
    <p class="small muted">${CLEAN.removed.length ? `${CLEAN.removed.length} listing(s) hidden as mistakes: ${CLEAN.removed.slice(0, 4).map((x) => meso(x.price) + " vs usual " + meso(x.usual)).join(", ")}${CLEAN.removed.length > 4 ? ", …" : ""}.` : "No listing was hidden as a mistake."}</p>`;
}
const KEPT = new Map();
/** A setting changed: ask the hub again and redraw; a failure is said on the status line, never hidden. */
async function recalc(el) {
  try { await recompute(); } catch (e) { status(`Could not recalculate: ${e.message}. The numbers shown are from before this change.`); return; }
  keepPlace(() => renderLab(), el);
}
// one listener for the filters: the block moves to the top of the page and is replaced on redraws, so it is never bound per element
document.addEventListener("change", (e) => {
  const t = /** @type {any} */ (e.target);
  if (!Object.hasOwn(FILTERS, t?.id)) return;
  applyFilter(S, t.id, t.value); save(); recalc(t);
});
export function renderScrollRules() {
  const rows = SCROLLS.map((x) => ({ ...x }));
  const draw = () => {
    paint(html`<p class="small muted">Lesser 100%, Intermediate 60%, Greater 10%, Chaos 10% (a failed Chaos destroys the item 50% of the time). A scroll with no listing is not available.</p>${tableView({ columns: [
      { key: "label", label: "Scroll" }, { key: "success", label: "Success", num: true, cell: (r) => pct(r.success, 0) },
      { key: "gain", label: "Gain", num: true, cell: (r) => (r.gain != null ? gLabel(r.gain) : "?") },
      { key: "price", label: "Price used", num: true, cell: (r) => (r.price != null ? meso(r.price) : html`<span class="neg">not available</span>`) },
      { key: "destroyOnFail", label: "Destroyed on fail", num: true, cell: (r) => pct(r.destroyOnFail, 0) },
      { key: "listedNow", label: "Listed now", num: true, cell: (r) => (r.listedNow == null ? "—" : r.listedNow ? r.listedNow : html`<span class="neg">none</span>`) },
      { key: "cheapest", label: "Cheapest", num: true, cell: (r) => (r.cheapest != null ? meso(r.cheapest) : "—") },
      { key: "used", label: "Seen used", num: true, value: (r) => USED[norm(r.name || r.label)] ?? -1, cell: (r) => { const u = USED[norm(r.name || r.label)]; return u ? html`<span title="Times this scroll shows on sold equips (from their stats)">${u}</span>` : "—"; } },
      { key: "hubPrice", label: "Usual sold", num: true, cell: (r) => (r.hubPrice != null ? meso(r.hubPrice) : "—") },
    ], rows, sort: sorts.scrolls, empty: "No scrolls for this slot and stat." })}`, $("#sc-table"));
  };
  draw();
  if (!$("#sc-table").dataset.sortBound) bindSort($("#sc-table"), sorts.scrolls, draw);   // drawn again when the "seen used" counts arrive: bind once
}
