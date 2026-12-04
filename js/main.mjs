// Scroll Lab: pick an item, then on ONE page see the cheapest route to a target stat (with every scroll step drawn per
// slot), what each listing is worth if you buy and scroll it (merching), and the market behind both.
// Maths in ../lib/engine.mjs and ../lib/scrolls.mjs; data from the hub, which the Chrome extension fills from cozy.markets.
import { initShell } from "/shared/js/shell.mjs";
import { mountSourceBar } from "/shared/js/source-bar.mjs";
import { hub, hubUrl, hubEquip, getNewData, hubPost } from "/shared/js/hub.mjs";
import { EYE_OPEN, EYE_OFF } from "/shared/js/bento.mjs";
const hubPostJson = (p, b) => hubPost(p, b);
import { esc, fmt, meso, pct, ago, ageClass, tile, chip, statusChip, table, bindSort } from "/shared/js/bento.mjs";
import { cleanListings, withinMinutes, buildMarket, merchRank, buildCost, cheapestAtLeast, startsFromListings, conditionOf, quantile } from "../lib/engine.mjs";
import { scrollSet, usable, statsFor, STAT_LABEL, norm, FAMILY } from "../lib/scrolls.mjs";
const FAMILY_OF = (slot, stat) => FAMILY[slot]?.[stat];

const $ = (s, r = document) => r.querySelector(s);
const KEY = "scroll-lab.v2";
const S = Object.assign({
  itemId: 699, cat: "Claw", stat: null, maxSlots: 7, sellQ: 25, fee: 0, destroy: 0, capital: 0, low: 50, high: 300, ageValue: 0, ageUnit: "min",
  hidden: {}, favs: {}, showCosmetic: false, sort: "level", job: "all", lvMin: 0, lvMax: 0, target: null, custom: {},
}, (() => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } })());
let pushTimer = null;
const save = () => {
  try { localStorage.setItem(KEY, JSON.stringify(S)); } catch { /* storage blocked */ }
  clearTimeout(pushTimer);
  pushTimer = setTimeout(() => { fetch("http://127.0.0.1:8770/api/prefs", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ key: "labState", value: JSON.stringify(S) }) }).catch(() => {}); }, 700);
};
const sorts = { merch: { key: "profit", dir: -1 }, cells: { key: "s", dir: 1 }, ladder: { key: "target", dir: 1 }, scrolls: { key: "label", dir: 1 } };
const status = (t) => { $("#status").textContent = t; };
const CATS = ["Claw", "Gloves", "Earring", "Cape", "Hat", "Top", "Bottom", "Overall", "Shoes"];
const SLOT_OF = { Claw: "claw", Gloves: "gloves", Earring: "earring", Cape: "cape", Hat: "hat", Top: "top", Bottom: "bottom", Overall: "overall", Shoes: "shoes" };
const CAT = {};                       // category -> items from the hub
let FACTS = {}, KB = null, DATA = null, SCROLLS = [], HUBSCROLLS = [], ITEMSCANNED = new Set(), CLEAN = { kept: [], removed: [] };

// ---------- data ----------
const slotOf = () => SLOT_OF[DATA?.item?.site_sub] || SLOT_OF[S.cat] || "claw";
const cosmetic = (i) => i.stats?.slots?.value === 0 || (i.job == null && i.level == null && !Object.keys(i.stats || {}).length);   // no slots, or never in a wearable equip list (cash cosmetics)              // no upgrade slots = cosmetic (e.g. cash gloves): cannot be scrolled
const iconOf = (i, cls = "") => (i?.icon_url ? `<img class="pick-icon ${cls}" src="${esc(hubUrl(i.icon_url))}" alt="" loading="lazy">` : `<span class="pick-icon pick-icon--empty ${cls}" aria-hidden="true">?</span>`);

async function loadCategory(cat) { if (!CAT[cat]) { try { CAT[cat] = await hubEquip(cat); } catch { CAT[cat] = []; } } return CAT[cat]; }

async function loadItem() {
  status("Loading listings…");
  DATA = await hub(`/api/listings?item_id=${S.itemId}`, { ttl: 0 });
  const slot = slotOf();
  const stats = statsFor(slot);
  if (!S.stat || !stats.includes(S.stat)) S.stat = (KB?.scroll_stats?.[slot] || [])[0] || stats[0] || "watk";
  try { const st = await hub(`/api/item-stats?names=${encodeURIComponent(DATA.item.name)}`, { ttl: 20000 }); const v = st.stats?.[DATA.item.name]?.slots?.value; if (v) S.maxSlots = v; } catch { /* optional */ }
  if (!HUBSCROLLS.length) { try { HUBSCROLLS = (await hub("/api/items?category=Scrolls&limit=500", { ttl: 60000 })).items; } catch { /* optional */ } }
  SCROLLS = scrollSet({ slot, stat: S.stat, hubScrolls: HUBSCROLLS, kbRows: KB?.scrolls || [], custom: S.custom, facts: FACTS });
  recompute();
}
function recompute() { CLEAN = cleanListings(DATA?.listings || [], { stat: S.stat, low: S.low / 100, high: S.high / 100 }); }
const listings = () => CLEAN.kept;
const unitOf = () => (S.stat === "critRate" || S.stat === "critDmg" ? 0.01 : 1);
const market = () => buildMarket(listings(), { stat: S.stat, maxSlots: S.maxSlots, sellQuantile: S.sellQ / 100, fee: S.fee / 100 });
const active = () => usable(SCROLLS).map((x) => ({ ...x }));
const gLabel = (g) => (unitOf() === 0.01 ? pct(g, 0) : "+" + g);
const stateLabel = (s, g) => `${s} slot${s === 1 ? "" : "s"} · ${gLabel(g)}`;
const ageMinutes = () => (S.ageValue ? S.ageValue * (S.ageUnit === "h" ? 60 : 1) : 0);

const SCROLL_PREFIX = { Claw: ["Claw ", "Dagger "], Gloves: ["Gloves "], Earring: ["Earring "], Cape: ["Cape "], Hat: ["Hat "], Top: ["Topwear "], Bottom: ["Bottomwear "], Overall: ["Overall Armor "], Shoes: ["Shoes "] };
// Only the scrolls that matter for a slot (its stats, the chosen stat first), not every family: stat scrolls (DEX, LUK, crit...) come before filler like Accuracy.
function scrollIdsFor(cat) {
  const cats = cat === "Fav" ? CATS : [cat];
  const ids = [];
  for (const c of cats) {
    const slot = SLOT_OF[c]; if (!slot) continue;
    const stats = statsFor(slot).sort((a, b) => (b === S.stat) - (a === S.stat));
    for (const st of stats) for (const t of ["Lesser", "Intermediate", "Greater", "Chaos"]) { const fam = FAMILY_OF(slot, st); const h = HUBSCROLLS.find((x) => norm(x.name) === norm(`${fam} Scroll: ${t}`)); if (h) ids.push(h.id); }
  }
  return [...new Set(ids)];
}
// ---------- picker: categories, favourites, hide, sort, scan ----------
function visibleItems(cat) {
  const list = (cat === "Fav" ? CATS.flatMap((c) => CAT[c] || []).filter((i) => S.favs[i.id]) : (CAT[cat] || [])).filter((i) => i.level == null || i.level <= 70);
  const pass = (i) => (!S.q || i.name.toLowerCase().includes(S.q.toLowerCase())) && (S.job === "all" || i.job === S.job) && (!(S.lvMin > 0) || (i.level ?? 0) >= S.lvMin) && (!(S.lvMax > 0) || (i.level ?? 0) <= S.lvMax) && (S.showCosmetic || !cosmetic(i));
  const by = { level: (a, b) => (a.level ?? 0) - (b.level ?? 0), name: (a, b) => a.name.localeCompare(b.name), class: (a, b) => String(a.job).localeCompare(String(b.job)), scanned: (a, b) => ITEMSCANNED.has(b.id) - ITEMSCANNED.has(a.id) }[S.sort] || (() => 0);
  const sorted = list.filter(pass).sort((a, b) => (!!S.favs[b.id] - !!S.favs[a.id]) || by(a, b) || a.name.localeCompare(b.name));
  return { shown: sorted.filter((i) => !S.hidden[i.id]), hidden: sorted.filter((i) => S.hidden[i.id]) };
}
const tileHtml = (i, hiddenSection) => `<div class="pick-wrap"><button type="button" role="option" class="pick${i.id === S.itemId ? " is-on" : ""}${ITEMSCANNED.has(i.id) ? "" : " is-dim"}" data-id="${i.id}" aria-selected="${i.id === S.itemId}" title="${esc(i.name)}${i.level != null ? " · Lv" + i.level : ""}${i.job ? " · " + esc(i.job) : ""}${ITEMSCANNED.has(i.id) ? "" : " · no scan yet"}">${iconOf(i)}<span class="pick__name">${esc(i.name)}</span><small class="pick__meta">${i.level != null ? "Lv" + i.level : ""}${i.job ? " · " + esc(i.job) : ""}</small></button>
  <button type="button" class="pick-act pick-fav${S.favs[i.id] ? " is-on" : ""}" data-fav="${i.id}" title="${S.favs[i.id] ? "Remove from favourites" : "Favourite: shows first"}" aria-pressed="${!!S.favs[i.id]}">★</button>
  <button type="button" class="pick-act pick-eye" data-eye="${i.id}" title="${hiddenSection ? "Show this item again" : "Hide this item"}" aria-label="${hiddenSection ? "Unhide" : "Hide"} ${esc(i.name)}">${hiddenSection ? EYE_OPEN : EYE_OFF}</button></div>`;
const STAT_CHIPS = [["watk", "W.ATK", "good"], ["luk", "LUK", "good"], ["dex", "DEX", "good"], ["str", "STR", ""], ["int", "INT", ""], ["wdef", "W.DEF", ""], ["mdef", "M.DEF", ""], ["critDamage", "CRIT DMG", "good"], ["critRate", "CRIT RATE", "good"], ["acc", "ACC", ""], ["avoid", "AVOID", ""], ["slots", "SLOTS", ""], ["req_level", "REQ LV", ""]];
const heroChips = (it) => STAT_CHIPS.map(([k, label, tone]) => {
  const v = it.stats?.[k]?.value; if (v == null) return "";
  // A dropped copy rolls each stat within 10% of the listed value, rounded outward (henesys.gg): that is the clean range.
  const rolls = ["watk", "luk", "dex", "str", "int", "wdef", "mdef", "acc", "avoid", "critDamage", "critRate"].includes(k) && v > 0;
  const lo = rolls ? Math.floor(v * 0.9) : null, hi = rolls ? Math.ceil(v * 1.1) : null;
  return `<span class="stat-chip${tone ? " stat-chip--" + tone : ""}" title="${rolls ? "Clean range " + lo + "–" + hi + " (a dropped copy rolls within 10%)" : ""}"><small>${label}</small>${esc(v)}${rolls && hi > lo ? `<em> ${lo}–${hi}</em>` : ""}</span>`;
}).join("");

async function renderPicker() {
  if (S.cat === "Fav") { for (const c of CATS) await loadCategory(c); } else await loadCategory(S.cat);
  const { shown, hidden } = visibleItems(S.cat);
  const cur = (S.cat === "Fav" ? CATS.flatMap((c) => CAT[c] || []) : (CAT[S.cat] || [])).find((i) => i.id === S.itemId) || (DATA?.item ? { id: DATA.item.id, name: DATA.item.name, level: DATA.item.level, usual: DATA.item.usual, icon_url: DATA.item.icon_url, stats: {}, job: null } : null);
  const nCos = (CAT[S.cat] || []).filter(cosmetic).length;
  $("#picker").innerHTML = `
    <div class="cat-tabs" role="tablist" aria-label="Item category"><button type="button" role="tab" class="cat-tab cat-tab--fav${S.cat === "Fav" ? " is-on" : ""}" data-cat="Fav" aria-selected="${S.cat === "Fav"}" title="Your favourites from every category">★ Favourites</button>${CATS.map((c) => `<button type="button" role="tab" class="cat-tab${c === S.cat ? " is-on" : ""}" data-cat="${c}" aria-selected="${c === S.cat}">${c}</button>`).join("")}</div>
    <div class="pick-tools">
      <label class="field"><span class="field__label">Search</span><input id="p-q" type="search" placeholder="name…" value="${esc(S.q || "")}"></label>
      <label class="field"><span class="field__label">Class</span><select id="p-job"><option value="all">All</option><option${S.job === "Thief" ? " selected" : ""}>Thief</option><option${S.job === "Any" ? " selected" : ""}>Any</option></select></label>
      <label class="field"><span class="field__label">Level from</span><input id="p-lv1" type="number" min="0" max="200" value="${S.lvMin || ""}" placeholder="0"></label>
      <label class="field"><span class="field__label">to</span><input id="p-lv2" type="number" min="0" max="200" value="${S.lvMax || ""}" placeholder="any"></label>
      <label class="field"><span class="field__label">Sort (★ favourites always first)</span><select id="p-sort">${[["level", "Level"], ["name", "Name"], ["class", "Class"], ["scanned", "Scanned first"]].map(([v, l]) => `<option value="${v}"${S.sort === v ? " selected" : ""}>${l}</option>`).join("")}</select></label>
      <label class="view-menu__check"><input type="checkbox" id="p-cos"${S.showCosmetic ? " checked" : ""}> Show cosmetic items (${nCos}: no upgrade slots, cannot be scrolled)</label></div>
    <div class="scan-row"><label class="field"><span class="field__label" title="Every page of the listings from this long ago until now">Scan listings of the last</span><select id="p-scanh">${[1, 6, 12, 24].map((h) => `<option value="${h}"${(Number(S.scanHours) || 24) === h ? " selected" : ""}>${h} h</option>`).join("")}</select></label>
      <button class="btn btn--primary btn--sm" id="scan-item" type="button" title="Reads every listing of this item from cozy.markets with the Chrome extension">Scan this item</button>
      <button class="btn btn--sm" id="scan-cat" type="button">Scan the ${shown.length} shown in ${esc(S.cat)}</button>
      <button class="btn btn--sm" id="scan-all" type="button">Scan everything not hidden</button>
      <button class="btn btn--sm" id="scan-scrolls" type="button" title="Prices and listings of every scroll for this kind of item">Scan ${esc(S.cat === "Fav" ? "all" : S.cat)} scrolls</button><span id="scan-msg" class="small muted" role="status" aria-live="polite"></span></div>
    <div class="picker" role="listbox" aria-label="Items">${shown.map((i) => tileHtml(i, false)).join("") || '<p class="empty">Nothing to show with these filters.</p>'}</div>
    ${hidden.length ? `<details class="hidden-box"${S.showHidden?.[S.cat] ? " open" : ""}><summary>${EYE_OPEN} Hidden in ${esc(S.cat)} (${hidden.length}): click the eye to show again</summary><div class="picker">${hidden.map((i) => tileHtml(i, true)).join("")}</div></details>` : ""}
    ${cur ? `<section class="hero tile-surface"><div class="hero__icon">${iconOf(cur, "pick-icon--big")}</div>
      <div class="hero__main"><p class="hero__eyebrow">${esc(DATA?.item?.site_sub || S.cat)}${cur.level != null ? " · Lv " + esc(cur.level) : ""}${cur.job ? " · " + esc(cur.job) : ""}</p><h2 class="hero__name">${esc(cur.name)}</h2><div class="stat-chips">${heroChips(cur) || '<span class="small muted">Stats not read yet.</span>'}</div></div>
      <div class="hero__price"><div class="kpi"><b>${cur.usual != null ? meso(cur.usual) : "—"}</b><small>usual price</small></div><div class="kpi"><b>${listings().length}</b><small>listings kept</small></div><div class="kpi">${DATA?.scan ? `<span class="age ${ageClass(DATA.scan.captured_at, 6, 48)}">read ${esc(ago(DATA.scan.captured_at))}</span>` : '<span class="age stale">no scan yet</span>'}<small>${esc(DATA?.scan?.window_label || "")}</small></div></div></section>` : ""}`;
}

let pickerBound = false;
function bindPicker() {
  if (pickerBound) return; pickerBound = true;
  const root = $("#picker");
  root.addEventListener("click", async (e) => {
    const cat = e.target.closest("[data-cat]"), fav = e.target.closest("[data-fav]"), eye = e.target.closest("[data-eye]"), pick = e.target.closest(".pick");
    if (cat) { S.cat = cat.dataset.cat; save(); await renderPicker(); return; }
    if (fav) { const id = fav.dataset.fav; S.favs[id] ? delete S.favs[id] : (S.favs[id] = true); save(); await renderPicker(); return; }
    if (eye) { const id = eye.dataset.eye; S.hidden[id] ? delete S.hidden[id] : (S.hidden[id] = true); S.showHidden = { ...(S.showHidden || {}), [S.cat]: true }; save(); await renderPicker(); return; }
    if (pick) { S.itemId = Number(pick.dataset.id); save(); await refresh(); return; }
    if (e.target.id === "scan-item") return scan([S.itemId], "this item");
    if (e.target.id === "scan-scrolls") return scan(scrollIdsFor(S.cat), `${S.cat === "Fav" ? "all" : S.cat} scrolls`);
    if (e.target.id === "scan-cat") return scan(visibleItems(S.cat).shown.map((i) => i.id), `the shown ${S.cat}`);
    if (e.target.id === "scan-all") { const ids = []; for (const c of CATS) { await loadCategory(c); ids.push(...visibleItems(c).shown.map((i) => i.id)); } return scan([...new Set(ids)], "everything not hidden"); }
  });
  root.addEventListener("change", async (e) => {
    const id = e.target.id;
    if (id === "p-job") S.job = e.target.value; else if (id === "p-lv1") S.lvMin = Number(e.target.value) || 0; else if (id === "p-lv2") S.lvMax = Number(e.target.value) || 0;
    else if (id === "p-scanh") S.scanHours = Number(e.target.value); else if (id === "p-q") S.q = e.target.value; else if (id === "p-sort") S.sort = e.target.value; else if (id === "p-cos") S.showCosmetic = e.target.checked; else return;
    save(); await renderPicker();
  });
}
let scanning = false;
async function scan(ids, what, extra = {}) {
  const msg = $("#scan-msg");
  if (scanning) { msg.textContent = "A scan is already running."; return; }
  if (!ids.length) { msg.textContent = "Nothing to scan."; return; }
  scanning = true; msg.textContent = `Asking the extension to scan ${ids.length} item(s) (${what})…`;
  try {
    const j = await getNewData({ kind: "items-scan", params: { ids, window_seconds: (Number(S.scanHours) || 24) * 3600, ...extra } }, { onProgress: (t) => { msg.textContent = t; } });
    msg.textContent = `Done: ${j.result?.count} items, ${j.result?.listings} listings saved${j.result?.rate_limited ? ` (the site slowed us down ${j.result.rate_limited}×, handled)` : ""}.`;
    await refreshScanned(); await refresh();
  } catch (err) { msg.textContent = err.message; } finally { scanning = false; }
}
async function refreshScanned() { try { ITEMSCANNED = new Set((await hub("/api/scanned-items", { ttl: 0 })).items.filter((i) => i.listing_count > 0).map((i) => i.id)); } catch { /* optional */ } }

// ---------- the item page ----------
const bar = (v, max) => `<span class="mini-bar"><i style="width:${Math.max(2, Math.min(100, (v / max) * 100))}%"></i></span>`;
function overviewHtml() {
  const all = listings(), vals = all.map((l) => l.stats?.[S.stat]).filter(Number.isFinite).sort((a, b) => a - b);
  const clean = all.filter((l) => (l.slots ?? l.stats?.slots) === S.maxSlots);
  const cleanVals = clean.map((l) => l.stats?.[S.stat]).filter(Number.isFinite).sort((a, b) => a - b);
  const counts = {};
  for (const l of all) { if (!Number.isFinite(l.stats?.[S.stat])) continue; const k = conditionOf(l, clean, { stat: S.stat, maxSlots: S.maxSlots }).kind; counts[k] = (counts[k] || 0) + 1; }
  const rows = [...new Set(cleanVals)].map((g) => { const p = clean.filter((l) => l.stats?.[S.stat] === g).map((l) => l.price); return { g, n: p.length, min: Math.min(...p), med: quantile(p, 0.5) }; });
  const rng = (a) => (a.length ? gLabel(a[0]) + " – " + gLabel(a.at(-1)) : "—");
  return `<div class="kpis">
      <div class="kpi"><b>${rng(cleanVals)}</b><small>clean ${esc(STAT_LABEL[S.stat] || S.stat)} on sale (${cleanVals.length} listings)</small></div>
      <div class="kpi"><b>${cleanVals.length ? gLabel(quantile(cleanVals, 0.5)) : "—"}</b><small>clean median (middle 80%: ${cleanVals.length ? gLabel(quantile(cleanVals, 0.1)) + "–" + gLabel(quantile(cleanVals, 0.9)) : "—"})</small></div>
      <div class="kpi"><b>${rng(vals)}</b><small>whole market, every state (${vals.length})</small></div>
      ${Object.entries(counts).map(([k, v]) => `<div class="kpi"><b>${v}</b><small>${esc(k)}</small></div>`).join("")}</div>
    <div class="clean-ladder"><h3 class="small">Clean (all ${S.maxSlots} slots free) by ${esc(STAT_LABEL[S.stat] || S.stat)}: what you can buy</h3>
      ${rows.length ? `<div class="ladder">${rows.map((r) => `<div class="ladder__row"><span class="ladder__g">${gLabel(r.g)}</span>${bar(r.n, Math.max(...rows.map((x) => x.n)))}<span class="ladder__n">${r.n}×</span><span class="ladder__p">from ${meso(r.min)}</span><span class="ladder__m muted">median ${meso(r.med)}</span></div>`).join("")}</div>` : '<p class="empty">No clean listing with a readable stat yet. Scan this item.</p>'}</div>`;
}

function phasesHtml(policy, finalNote) {
  const steps = policy.filter((p) => p.do === "scroll");
  if (!steps.length) return `<p class="empty">No scrolling needed.</p>`;
  const fail = (p) => {
    if (p.scroll.success >= 1) return "";
    const d = p.scroll.destroyOnFail ?? S.destroy / 100;
    const of = String(p.onFail || "");
    const what = of.startsWith("scroll") ? "carry on: " + of.slice(7) : of === "abandon" ? "sell it and start again" : of === "done" ? "already enough" : "sell it as it is";
    return `<div class="ph__fail"><b>${Math.round((1 - p.scroll.success) * 100)}% fails</b>${d >= 1 ? ": the item is destroyed" : d > 0 ? `: ${Math.round(d * 100)}% destroyed, else ` + what : ": slot used, then " + what}</div>`;
  };
  return `<div class="phases" role="list" aria-label="Scroll steps, one column per slot">${steps.map((p, i) => `<div class="ph" role="listitem"><div class="ph__slot">Slot ${i + 1}</div><div class="ph__scroll ph__scroll--${esc(p.scroll.tier)}"><img class="scroll-ico" src="/shared/assets/app-icons/sc-${esc(p.scroll.tier)}.png" alt="" width="24" height="24"><b>${esc(p.scroll.label)}</b><span>${gLabel(p.scroll.gain)} · ${meso(p.scroll.price)}</span></div><div class="ph__state muted">${esc(stateLabel(p.s, p.g))}</div>${fail(p)}</div>`).join("")}
    <div class="ph ph--end"><div class="ph__slot">Result</div><div class="ph__scroll ph__scroll--end"><b>${finalNote}</b></div></div></div>`;
}

function renderLab() {
  const host = $("#lab");
  const m = market(), unit = unitOf(), sc = active();
  const gs = m.cells.map((c) => c.g), top = gs.length ? Math.max(...gs) : 0, lo = gs.length ? Math.min(...gs) : 0;
  const target = S.target ?? Math.min(top, lo + 4 * (unit === 0.01 ? 0.01 : 1));
  const starts = startsFromListings(listings(), { stat: S.stat }).filter((x) => x.n >= 3);
  const one = (t) => ({ target: t, built: buildCost({ starts: starts.filter((x) => x.g < t), scrolls: sc, market: m, target: t, unit, destroy: S.destroy / 100 }), finished: cheapestAtLeast(listings(), { stat: S.stat, target: t }) });
  const cur = one(target);
  const slotStats = statsFor(slotOf());
  const verdict = !cur.built && !cur.finished ? "Not reachable from the listings seen." : !cur.finished ? "Scrolling is the only way: nobody lists one finished." : !cur.built ? "Buying finished is the only way." : cur.built.cost < cur.finished.price ? `Scrolling saves ${meso(cur.finished.price - cur.built.cost)}.` : `Buying finished saves ${meso(cur.built.cost - cur.finished.price)}.`;
  const good = cur.built && cur.finished ? cur.built.cost < cur.finished.price : !!cur.built;
  const maxGain = sc.length ? Math.max(...sc.map((x) => x.gain)) * S.maxSlots : 0;
  const why = cur.built && cur.built.cost > 1e9 ? `<p class="small neg">That is huge because the target is far above what the clean items have: ${S.maxSlots} slots can add at most ${gLabel(maxGain)} even if every scroll passes, and the risky scrolls usually fail, so many items are burned on the way.</p>` : "";
  const best = cur.built?.cheapestNow;
  const cleanCells = m.cells.filter((c) => c.s === S.maxSlots), cleanLo = cleanCells.length ? Math.min(...cleanCells.map((c) => c.g)) : null, cleanHi = cleanCells.length ? Math.max(...cleanCells.map((c) => c.g)) : null;
  host.innerHTML = tile("Market for this item", overviewHtml(), { sub: "What the clean ones look like and what is on sale, from every listing kept." })
    + tile("Cheapest route to a target", `<div class="form-row">
        <label class="field"><span class="field__label">Stat to scroll</span><select id="b-stat">${slotStats.map((s) => `<option value="${s}"${s === S.stat ? " selected" : ""}>${esc(STAT_LABEL[s] || s)}</option>`).join("")}</select></label>
        <label class="field"><span class="field__label">Target total (at least) · clean ${cleanLo != null ? gLabel(cleanLo) + "–" + gLabel(cleanHi) : "?"}</span><input id="b-target" type="number" value="${target}" step="${unit}" ${cleanLo != null ? `min="${cleanLo}"` : ""}></label></div>
      ${sc.length ? "" : `<p class="empty">No usable scroll for ${esc(STAT_LABEL[S.stat] || S.stat)} on this slot yet: its gain or price is unknown. Enter them under “Scrolls & rules” below (nothing is guessed).</p>`}
      <div class="route-cards">
        <div class="rcard"><small>Scroll route</small><b>${cur.built ? (cur.built.cost < 0 ? "profit " + meso(-cur.built.cost) : meso(cur.built.cost)) : "—"}</b><span>expected net cost${cur.built?.limited ? " · sells only when slots are used up" : ""}</span></div>
        <div class="rcard"><small>Buy it finished</small><b>${cur.finished ? meso(cur.finished.price) : "—"}</b><span>${cur.finished ? esc(stateLabel(cur.finished.slots ?? cur.finished.stats.slots, cur.finished.stats[S.stat])) + (cur.finished.shop ? " · 🏪 " + esc(cur.finished.shop) : "") + (cur.finished.channel ? " · Ch " + cur.finished.channel : "") : "nobody lists one"}</span></div>
        <div class="rcard rcard--verdict ${good ? "is-good" : "is-bad"}"><small>Verdict</small><b>${esc(verdict)}</b>${best && cur.built && best.cost < cur.built.cost ? `<span>The cheapest listing right now gets you there for about ${meso(best.cost)}.</span>` : ""}</div>
        <div class="rcard"><small>Start from</small><b>${cur.built ? meso(cur.built.start.price) : "—"}</b><span>${cur.built ? esc(stateLabel(cur.built.start.s, cur.built.start.g)) : ""}</span></div>
      </div>${why}
      ${cur.built ? `<h3 class="small">Steps, one column per slot</h3>` + phasesHtml(cur.built.policy, cur.built.policy.at(-1)?.do === "done" ? `${gLabel(cur.built.target)} reached` : "short of the target on this line: sell it and start again") : ""}
      <details class="more"><summary>Every target the market shows</summary><div id="ladder"></div></details>`,
      { sub: "Start from the best clean (or part-scrolled) listing, scroll slot by slot, sell what fails, buy again if needed. Each column is one slot." });
  const targets = [...new Set(m.cells.map((c) => c.g))].sort((a, b) => a - b).filter((g) => g > lo);
  const ladder = targets.map((t) => { const r = one(t); return { target: t, scroll: r.built?.cost ?? null, finished: r.finished?.price ?? null, best: r.built && r.finished ? (r.built.cost < r.finished.price ? "scroll" : "buy finished") : r.built ? "scroll" : r.finished ? "buy finished" : "—", saving: r.built && r.finished ? r.finished.price - r.built.cost : null }; });
  const drawLadder = () => { $("#ladder").innerHTML = table({ columns: [{ key: "target", label: "Target", num: true, cell: (r) => gLabel(r.target) }, { key: "scroll", label: "Scroll route", num: true, cell: (r) => (r.scroll == null ? "—" : r.scroll < 0 ? `<span class="pos">profit ${meso(-r.scroll)}</span>` : meso(r.scroll)) }, { key: "finished", label: "Buy finished", num: true, cell: (r) => meso(r.finished) }, { key: "best", label: "Cheaper" }, { key: "saving", label: "Saving (scroll)", num: true, cell: (r) => (r.saving == null ? "—" : `<span class="${r.saving >= 0 ? "pos" : "neg"}">${meso(r.saving)}</span>`) }], rows: ladder, sort: sorts.ladder }); };
  drawLadder(); bindSort($("#ladder"), sorts.ladder, drawLadder);
  $("#b-target").addEventListener("change", (e) => { S.target = Number(e.target.value); save(); renderLab(); });
  $("#b-stat").addEventListener("change", async (e) => { S.stat = e.target.value; S.target = null; save(); await refresh(); });

  // merching: cards for the best listings, the full table underneath
  const clean = listings().filter((l) => (l.slots ?? l.stats?.slots) === S.maxSlots);
  const ranked = merchRank({ listings: withinMinutes(listings(), ageMinutes()), scrolls: sc, market: m, stat: S.stat, unit, destroy: S.destroy / 100, capital: S.capital || Infinity }).slice(0, 300);
  const rows = ranked.map((r) => {
    const c = m.cells.find((x) => x.s === r.s && x.g === r.g);
    const l = listings().find((x) => x.price === r.price && (x.slots ?? x.stats?.slots) === r.s && x.stats?.[S.stat] === r.g && (x.listed_at ?? null) === (r.listed_at ?? null)) || {};
    return { ...r, vsMedian: c?.median ? r.price / c.median : null, channel: l.channel ?? null, room: l.room ?? null, shop: l.shop ?? null, shop_title: l.shop_title ?? null, map_name: l.map_name ?? null, sig: l.sig ?? null, was: l.was ?? null };
  });
  const cardHtml = (r, i) => `<article class="mcard" data-i="${i}">
      <header class="mcard__top"><b class="mcard__price">${meso(r.price)}</b><span class="mcard__profit ${r.profit >= 0 ? "pos" : "neg"}">${r.profit >= 0 ? "+" : ""}${meso(r.profit)} <small>(${pct(r.roi, 0)})</small></span></header>
      <div class="mcard__chips"><span class="stat-chip stat-chip--good"><small>${esc(STAT_LABEL[S.stat] || S.stat)}</small>${gLabel(r.g)}</span><span class="stat-chip"><small>slots</small>${r.s}</span><span class="badge badge--muted">${esc(conditionOf({ slots: r.s, stats: { [S.stat]: r.g } }, clean, { stat: S.stat, maxSlots: S.maxSlots }).kind)}</span>${r.vsMedian != null ? `<span class="badge ${r.vsMedian < 0.5 ? "badge--warn" : "badge--muted"}" title="Price against the median of the same state">${Math.round(r.vsMedian * 100)}% of usual</span>` : ""}</div>
      <div class="mcard__plan"><img class="scroll-ico" src="/shared/assets/app-icons/sc-${esc(r.firstTier || "lesser")}.png" alt="" width="20" height="20"><span>${r.firstScroll ? "First: " + esc(r.firstScroll) : r.action === "sell" ? "Sell as it is" : "—"}</span><span class="muted">→ sells for ~${meso(r.gross)}</span></div>
      <div class="mcard__math"><span>bought ${meso(r.price)}</span><span>+ scrolls ~${meso(r.spend)}</span><span>= in ${meso(r.price + r.spend)}</span><span>sells ~${meso(r.gross)}</span></div>
      <footer class="mcard__who"><span title="Seller's shop name">${r.shop ? "🏪 " + esc(r.shop) : '<span class="muted">seller unknown (scan again)</span>'}</span>${r.shop_title ? `<span class="muted mcard__title">“${esc(r.shop_title)}”</span>` : ""}<span class="muted">${r.channel != null ? "Ch " + r.channel : ""}${r.room != null ? " · Room " + r.room : ""}${r.map_name ? " · " + esc(r.map_name) : ""}${r.listed_at ? " · " + esc(ago(r.listed_at)) : ""}</span>
        <span class="mcard__acts"><button type="button" class="btn btn--sm" data-plan="${i}">Steps</button><button type="button" class="btn btn--sm btn--ghost" data-gone="${i}" title="Gone, sold or fake: remove it from the data for good">Unavailable</button></span></footer>
    </article>`;
  host.insertAdjacentHTML("beforeend", tile("Merching: which listings to buy", `${S.fee ? "" : '<p class="small neg">Fee not set: sales are counted with no market fee, so profits are optimistic. Set it under Assumptions.</p>'}
      <div class="form-row"><label class="field"><span class="field__label">Listed within the last</span><span class="cluster"><input id="m-age" type="number" min="0" max="${S.ageUnit === "h" ? 24 : 59}" value="${S.ageValue || 0}" style="width:5rem" aria-label="Amount"><select id="m-unit" aria-label="Unit"><option value="min"${S.ageUnit !== "h" ? " selected" : ""}>minutes (0 = any)</option><option value="h"${S.ageUnit === "h" ? " selected" : ""}>hours (1-24)</option></select></span></label></div>
      <p class="small muted">Expected profit = what the best plan sells for (after fee) minus the price. Mark a listing “Unavailable” when it is gone: it stays out of every calculation, even if a later scan brings it back.</p>
      <div class="mcards">${rows.slice(0, 12).map(cardHtml).join("") || '<p class="empty">No listing has a positive expected profit with these assumptions and filters. Scan again, relax the age filter, or lower the resale percentile.</p>'}</div><div id="merch-plan"></div>
      <details class="more"><summary>All ${rows.length} as a table</summary><div id="merch-table"></div></details>`,
    { sub: `${rows.length} listings with a positive expected profit${S.capital ? ` under ${meso(S.capital)}` : ""}.` }));
  const drawM = () => { $("#merch-table").innerHTML = table({ columns: [
    { key: "price", label: "Buy at", num: true, cell: (r) => meso(r.price) },
    { key: "vsMedian", label: "vs usual", num: true, cell: (r) => (r.vsMedian == null ? "—" : Math.round(r.vsMedian * 100) + "%") },
    { key: "state", label: "State", cell: (r) => esc(stateLabel(r.s, r.g)), value: (r) => r.s * 1000 + r.g },
    { key: "value", label: "Expected sale", num: true, cell: (r) => meso(r.value) }, { key: "profit", label: "Profit", num: true, cell: (r) => `<b class="${r.profit >= 0 ? "pos" : "neg"}">${meso(r.profit)}</b>` },
    { key: "shop", label: "Seller", cell: (r) => esc(r.shop || "—") }, { key: "channel", label: "Ch", num: true, cell: (r) => (r.channel ?? "—") }, { key: "room", label: "Room", num: true, cell: (r) => (r.room ?? "—") },
    { key: "listed_at", label: "Listed", cell: (r) => (r.listed_at ? esc(ago(r.listed_at)) : "—") },
  ], rows, sort: sorts.merch }); };
  drawM(); bindSort($("#merch-table"), sorts.merch, drawM);
  host.onclick = async (e) => {
    const plan = e.target.closest("[data-plan]"), gone = e.target.closest("[data-gone]");
    if (plan) { const r = rows[Number(plan.dataset.plan)]; if (r) $("#merch-plan").innerHTML = tile(`Steps for the ${meso(r.price)} listing`, phasesHtml(r.plan, `sells for about ${meso(r.gross)} after ~${meso(r.spend)} of scrolls`), { sub: `${esc(stateLabel(r.s, r.g))}: you pay ${meso(r.price)} + ~${meso(r.spend)} of scrolls, it sells for ~${meso(r.gross)}, profit ~${meso(r.profit)}. Risky scrolls come first so a failure costs less.` }); }
    if (gone) { const r = rows[Number(gone.dataset.gone)]; if (r?.sig) { await hubPostJson("/api/listing-flags", { item_id: S.itemId, sig: r.sig, price: r.price, reason: "unavailable", detail: { shop: r.shop, channel: r.channel, room: r.room, state: stateLabel(r.s, r.g) } }); await refresh(); } }
  };
  $("#m-age").addEventListener("change", (e) => { const max = S.ageUnit === "h" ? 24 : 59; S.ageValue = Math.max(0, Math.min(max, Number(e.target.value) || 0)); save(); renderLab(); });
  $("#m-unit").addEventListener("change", (e) => { S.ageUnit = e.target.value; S.ageValue = Math.min(S.ageValue || 0, S.ageUnit === "h" ? 24 : 59); save(); renderLab(); });

  // background data, collapsed
  host.insertAdjacentHTML("beforeend", `<details class="more tile-surface pad" open><summary>Assumptions and filters</summary>${assumptionsHtml()}</details><details class="more tile-surface pad" open><summary>Market states (price of every slots × stat)</summary><div id="cells"></div></details><details class="more tile-surface pad" open><summary>Scrolls & rules for ${esc(STAT_LABEL[S.stat] || S.stat)}</summary><div id="sc-table"></div></details>`);
  bindAssumptions();
  const gone = DATA?.removed || [];
  host.insertAdjacentHTML("beforeend", `<details class="more tile-surface pad" open><summary>Removed listings (${gone.length}): marked unavailable</summary>${gone.length ? `<div class="removed">${gone.map((g, i) => `<div class="removed__row"><span>${meso(g.price)} · ${esc(stateLabel(g.slots ?? g.stats?.slots, g.stats?.[S.stat]))} · ${esc(g.shop || "seller unknown")} · ${g.channel != null ? "Ch " + g.channel : ""}</span><button type="button" class="btn btn--sm" data-restore="${i}">Bring back</button></div>`).join("")}</div>` : '<p class="empty">Nothing removed.</p>'}</details>`);
  host.querySelectorAll("[data-restore]").forEach((bt) => bt.addEventListener("click", async () => { const g = gone[Number(bt.dataset.restore)]; await hubPostJson("/api/listing-flags", { item_id: S.itemId, sig: g.sig, restore: true }); await refresh(); }));
  const crow = m.cells.map((c) => ({ ...c }));
  const drawC = () => { $("#cells").innerHTML = table({ columns: [{ key: "s", label: "Slots left", num: true }, { key: "g", label: (STAT_LABEL[S.stat] || S.stat).toUpperCase(), num: true, cell: (r) => gLabel(r.g) }, { key: "n", label: "Listings", num: true }, { key: "min", label: "Lowest", num: true, cell: (r) => meso(r.min) }, { key: "sell", label: "Resale", num: true, cell: (r) => meso(r.sell) }, { key: "median", label: "Median", num: true, cell: (r) => meso(r.median) }], rows: crow, sort: sorts.cells }); };
  drawC(); bindSort($("#cells"), sorts.cells, drawC);
  renderScrollRules();
}

function assumptionsHtml() {
  return `<div class="form-row">
    <label class="field"><span class="field__label">Slots when clean</span><input id="f-slots" type="number" min="1" max="10" value="${S.maxSlots}"></label>
    <label class="field"><span class="field__label" title="Resale price = this percentile of listings in the same state">Resale percentile (%)</span><input id="f-q" type="number" min="0" max="100" value="${S.sellQ}"></label>
    <label class="field"><span class="field__label" title="Market fee taken from every sale. Enter the real value.">Fee on sales (%)</span><input id="f-fee" type="number" min="0" max="50" step="0.5" value="${S.fee}"></label>
    <label class="field"><span class="field__label" title="Extra chance a failed non-chaos scroll destroys the item. Chaos has its own destroy chance.">Extra destroy chance (%)</span><input id="f-destroy" type="number" min="0" max="100" value="${S.destroy}"></label>
    <label class="field"><span class="field__label">Capital cap (meso, 0 = none)</span><input id="f-cap" type="number" min="0" step="100000" value="${S.capital}"></label>
    <label class="field"><span class="field__label" title="Below this share of the usual price for its state a listing is treated as a mistake or already gone.">Hide below (% of usual)</span><input id="f-low" type="number" min="0" max="100" value="${S.low}"></label>
    <label class="field"><span class="field__label">Hide above (% of usual)</span><input id="f-high" type="number" min="100" max="2000" value="${S.high}"></label></div>
    <p class="small muted">${CLEAN.removed.length ? `${CLEAN.removed.length} listing(s) hidden as mistakes: ${CLEAN.removed.slice(0, 4).map((x) => meso(x.price) + " vs usual " + meso(x.usual)).join(", ")}${CLEAN.removed.length > 4 ? ", …" : ""}.` : "No listing was hidden as a mistake."}</p>`;
}
function bindAssumptions() {
  const num = (id, key) => $(id).addEventListener("change", (e) => { S[key] = Number(e.target.value) || 0; save(); recompute(); renderLab(); });
  num("#f-slots", "maxSlots"); num("#f-q", "sellQ"); num("#f-fee", "fee"); num("#f-destroy", "destroy"); num("#f-cap", "capital"); num("#f-low", "low"); num("#f-high", "high");
}
function renderScrollRules() {
  const rows = SCROLLS.map((x) => ({ ...x }));
  const draw = () => {
    $("#sc-table").innerHTML = `<p class="small muted">Odds per tier are the same for every scroll: Lesser 100%, Intermediate 60%, Greater 10%, Chaos 10% (a failed Chaos destroys the item 50% of the time, per henesys.gg). Gains differ per scroll; where the gain is blank it is unknown and the scroll is not used until you enter it.</p>` + table({ columns: [
      { key: "label", label: "Scroll" }, { key: "success", label: "Success", num: true, cell: (r) => pct(r.success, 0) },
      { key: "gain", label: "Gain", num: true, cell: (r) => `<input class="sc-in" data-id="${esc(r.id)}" data-f="gain" type="number" step="${unitOf()}" value="${r.gain ?? ""}" placeholder="?" style="width:5.5rem">` },
      { key: "price", label: "Price used", num: true, cell: (r) => `<input class="sc-in" data-id="${esc(r.id)}" data-f="price" type="number" min="0" value="${r.price ?? ""}" placeholder="?" style="width:8rem">` },
      { key: "destroyOnFail", label: "Destroyed on fail", num: true, cell: (r) => pct(r.destroyOnFail, 0) },
      { key: "hubPrice", label: "Hub", num: true, cell: (r) => (r.hubPrice != null ? meso(r.hubPrice) : "—") },
      { key: "status", label: "Status", cell: (r) => statusChip(r.status) }, { key: "source", label: "Source", cell: (r) => `<span class="small muted">${esc(r.source)}</span>` },
    ], rows, sort: sorts.scrolls, empty: "No scrolls for this slot and stat." });
  };
  draw(); bindSort($("#sc-table"), sorts.scrolls, draw);
  $("#sc-table").addEventListener("change", (e) => { const i = e.target.closest(".sc-in"); if (!i) return; const o = (S.custom[i.dataset.id] = S.custom[i.dataset.id] || {}); o[i.dataset.f] = i.value === "" ? null : Number(i.value); save(); refresh(); });
}

// ---------- data tab ----------
function renderData() {
  const o = DATA?.scan;
  $("#lab").insertAdjacentHTML("beforeend", `<details class="more tile-surface pad" open><summary>Where the data comes from, and what is still missing</summary>` + tile("Where the data comes from", `<ul class="small"><li>Listings: cozy.markets item pages, read by the Chrome extension into the hub (${o ? esc(ago(o.captured_at)) : "no scan yet"}, window ${esc(o?.window_label || "—")}).</li><li>Scroll odds: the same for every scroll (Lesser 100%, Intermediate 60%, Greater 10%, Chaos 10% with a 50% destroy chance on failure); gains from the workbook where known.</li><li>Scroll prices: the hub's usual price from cozy.markets.</li></ul><p class="small">The scan buttons are above the item list. “Get new listings” in the bar re-reads the item you have open.</p>`, { sub: "Nothing is guessed: unknown gains stay blank until you enter them." })
    + tile("Still to collect", `<ul class="small"><li>Sold prices and history per item (resale is priced from asking prices until then).</li><li>Shop name and the seller's room for each listing (channel and room are shown when the site gives them).</li><li>The market fee, to count it exactly.</li></ul>`) + `</details>`);
}

async function refresh() {
  await loadItem();
  await renderPicker(); renderLab(); renderData(); mountBar();
  status(`${DATA?.item?.name || "Item"}: ${listings().length} listings kept.`);
}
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
  await initShell({ appId: "scroll-lab", liveInputs: true, defaultNav: "left", defaultShape: "soft", footer: { about: "Expected profit of buying, scrolling and reselling gear. Your data stays on your computer.", sources: [{ name: "cozy.markets", url: "https://cozy.markets/", used: "Listings and scroll prices", ageFrom: "cozy" }, { name: "Workbook", url: "#", used: "Scroll gains" }] } });
  try { KB = await (await fetch("/data/knowledge/sin.json", { cache: "no-store" })).json(); } catch { /* optional */ }
  if (!localStorage.getItem(KEY)) { try { const p = await (await fetch("/api/prefs?keys=labState")).json(); if (p.prefs?.labState?.value) Object.assign(S, JSON.parse(p.prefs.labState.value)); } catch { /* hub off */ } }
  try { const f = await (await fetch("/data/knowledge/scrolls.json", { cache: "no-store" })).json(); FACTS = Object.fromEntries(f.scrolls.map((x) => [norm(x.name), x])); } catch { /* optional */ }
  try { await refreshScanned(); } catch (e) { status("The hub is off: " + e.message); return; }
  const q = new URLSearchParams(location.search);
  if (q.get("item")) S.itemId = Number(q.get("item"));
  if (q.get("stat")) S.stat = q.get("stat");
  $("#tabs")?.addEventListener("click", (e) => { const b = e.target.closest(".tab"); if (b) switchView(b.dataset.view); });
  bindPicker();
  await refresh();
  const hash = (location.hash || "").slice(1);
  if (["lab", "data"].includes(hash)) switchView(hash);
}
main().catch((e) => { console.error(e); status("Error: " + e.message); });
