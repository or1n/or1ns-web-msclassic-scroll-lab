// Scroll Lab: pick an item, then on ONE page see the cheapest route to a target stat (with every scroll step drawn per
// slot), what each listing is worth if you buy and scroll it (merching), and the market behind both.
// Maths in ../lib/engine.mjs and ../lib/scrolls.mjs; data from the hub, which the Chrome extension fills from cozy.markets.
import { keepPosition } from "/shared/js/keep-position.mjs";
import { keepPlace } from "/shared/js/keep-place.mjs";
import { initShell, loading } from "/shared/js/shell.mjs";
import { startLoad } from "/shared/js/loader.mjs";
import { loadForecast, forecastView, FORECAST_TITLE } from "/shared/js/forecast.mjs";
let FC = null;   // the look-alike forecast for this item (hub /api/forecast)
import { settings as engineSettings } from "/formulas/scroll/engine.mjs";
import { npcPricesFor, getCitizen, setCitizen, bindCitizenBox } from "/formulas/npc.mjs";
import { citizenBoxView } from "/shared/js/citizen-box.mjs";
import { mountSourceBar } from "/shared/js/source-bar.mjs";
import { hub, hubUrl, hubEquip, getNewData, hubPost, hubGameScrolls, GAME_SOURCE } from "/shared/js/hub.mjs";
import { EYE_OPEN_VIEW, eyeView } from "/shared/js/bento.mjs";
const hubPostJson = (p, b) => hubPost(p, b);
import { fmt, meso, pct, ago, ageClass, bindSort } from "/shared/js/bento.mjs";
import { html, svg, nothing, render, draw as paint, fresh } from "/shared/js/view.mjs";
// static blocks added after what is already in a host (never redrawn; their own listeners stay)
const addTo = (host, t) => { const f = document.createDocumentFragment(); render(t, f); host.append(f); };
const addFirst = (host, t) => { const f = document.createDocumentFragment(); render(t, f); host.prepend(f); };
import { tableView } from "/shared/js/table-view.mjs";
import { tileView, badge } from "/shared/js/parts.mjs";
import { optionTable, cleanListings, withStat, withinMinutes, policyTable, routeTable, strictMarket, buildMarket, merchRank, buildCost, cheapestAtLeast, startsFromListings, conditionOf, quantile } from "/formulas/scroll/engine.mjs";
import { hotWays, HOT_MODES } from "/formulas/scroll/hot.mjs";
import { mountVariantPanel } from "/shared/js/variant-panel.mjs";
import { addMathPanel } from "/shared/js/math-logic.mjs";
import { labMath } from "/formulas/math/lab.mjs";
import { allocate } from "/formulas/scroll/risk.mjs";
import * as MODEL from "/formulas/market-model.mjs";
import { enhanceInputs } from "/shared/js/inputs.mjs";
import { scrollMarket } from "/shared/js/scroll-market.mjs";
import { getGender, setGender, genderOf, genderOk, genderSelect } from "/shared/js/gender.mjs";
import { stepsView, merchSummary, routeSummary, planView } from "./steps.mjs";
import { freshOnly, preferFresh, isFresh } from "/shared/js/fresh-listings.mjs";
import { appPrefs } from "/shared/js/app-prefs.mjs";
import { scrollSet, usable, statsFor, STAT_LABEL, norm, FAMILY, gameScrollFacts } from "/shared/js/scrolls-catalog.mjs";
const FAMILY_OF = (slot, stat) => FAMILY[slot]?.[stat];

/** @param {string} s @param {ParentNode} [r] @returns {any} */
const $ = (s, r = document) => r.querySelector(s);
const KEY = "scroll-lab.v2";
const S = Object.assign({
  itemId: 699, cat: "Claw", stat: null, sellBasis: "realistic", maxSlots: 7, sellQ: 25, fee: 3, destroy: 0, capital: 0, low: 50, high: 300, ageValue: 0, ageUnit: "min",
  hotMode: "steady", minP: 70, minRoi: 25, hidden: {}, favs: {}, showCosmetic: false, sort: "level", job: "all", lvMin: 30, lvMax: 60, target: null, custom: {},
}, (() => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } })());
S.fee = 3; S.destroy = 0; if (S.riskTol === undefined) S.riskTol = 5; engineSettings.riskTol = S.riskTol / 100;   // the market takes 3% of every sale (set it yourself to change it)
const prefs = appPrefs({ app: "scroll-lab", onStatus: (_s, t) => { try { status(t); } catch { /* page not ready */ } }, readLocal: () => { try { return JSON.parse(localStorage.getItem(KEY)); } catch { return null; } }, writeLocal: (d) => { try { localStorage.setItem(KEY, JSON.stringify(d)); } catch { /* storage blocked */ } } });
addEventListener("pagehide", () => { prefs.flush(); });
const save = () => {
  try { localStorage.setItem(KEY, JSON.stringify(S)); } catch { /* storage blocked */ }
  prefs.save(S);   // hub copy per profile, 700 ms after the last change
};
const sorts = { merch: { key: "profit", dir: -1 }, cells: { key: "s", dir: 1 }, ladder: { key: "target", dir: 1 }, scrolls: { key: "label", dir: 1 } };
const status = (t) => { $("#status").textContent = t; };
const CATS = ["Claw", "Dagger", "Bow", "Crossbow", "Spear", "Polearm", "One-Handed Sword", "One-Handed Axe", "One-Handed Blunt Weapon", "Two-Handed Sword", "Two-Handed Axe", "Two-Handed Blunt Weapon", "Wand", "Staff", "Gloves", "Earring", "Cape", "Hat", "Top", "Bottom", "Overall", "Shoes", "Shield"];
const SLOT_OF = { Dagger: "dagger", Bow: "bow", Crossbow: "crossbow", Spear: "spear", Polearm: "polearm", "One-Handed Sword": "ohsword", "One-Handed Axe": "ohaxe", "One-Handed Blunt Weapon": "ohblunt", "Two-Handed Sword": "thsword", "Two-Handed Axe": "thaxe", "Two-Handed Blunt Weapon": "thblunt", Wand: "wand", Staff: "staff", Shield: "shield", Claw: "claw", Gloves: "gloves", Earring: "earring", Cape: "cape", Hat: "hat", Top: "top", Bottom: "bottom", Overall: "overall", Shoes: "shoes" };
const CAT = {};                       // category -> items from the hub
let BASE = {};   // the open item's own stats (slots, base values) from the hub
let SCROLLMKT = null;   // what each scroll costs now and whether anybody lists it (last 24 h listings)
let CALWAIT = false;
let USED = {}, NPCSHOPS = [], NPCSCROLL = {}, FACTS = {}, KB = null, DATA = null, SCROLLS = [], HUBSCROLLS = [], ITEMSCANNED = new Set(), ITEMMETA = [], HOT = null, HOTBUSY = false, CLEAN = { kept: [], removed: [] };

// ---------- data ----------
const slotOf = () => SLOT_OF[DATA?.item?.site_sub] || SLOT_OF[S.cat] || "claw";
const cosmetic = (i) => /^cash/i.test(i.stats?.category_meowdb?.raw || "") || i.stats?.slots?.value === 0 || (i.job == null && i.level == null && !Object.keys(i.stats || {}).length);   // no slots, or never in a wearable equip list (cash cosmetics)              // no upgrade slots = cosmetic (e.g. cash gloves): cannot be scrolled
const iconView = (i, cls = "") => (i?.icon_url ? html`<img class=${`pick-icon ${cls}`} src=${hubUrl(i.icon_url)} alt="" loading="lazy">` : nothing);
const toned = (v, text) => html`<span class=${v >= 0 ? "pos" : "neg"}>${text}</span>`;
const iconOf = (i, cls = "") => (i?.icon_url ? html`<img class="pick-icon ${cls}" src="${hubUrl(i.icon_url)}" alt="" loading="${cls.includes("hot-icon") || cls.includes("big") ? "eager" : "lazy"}">` : html`<span class="pick-icon pick-icon--empty ${cls}" aria-hidden="true">?</span>`);

async function ensureScrollMarket() { if (!HUBSCROLLS.length) { try { HUBSCROLLS = (await hub("/api/items?category=Scrolls&limit=500", { ttl: 60000 })).items; } catch { /* optional */ } } if (!SCROLLMKT) { try { SCROLLMKT = await scrollMarket(HUBSCROLLS); } catch { SCROLLMKT = null; } } }
async function loadCategory(cat) { if (!CAT[cat]) { try { CAT[cat] = await hubEquip(cat); } catch { CAT[cat] = []; } } return CAT[cat]; }

async function loadItem() {
  status("Loading listings…");
  DATA = await hub(`/api/listings?item_id=${S.itemId}`, { ttl: 0 });
  FC = (await loadForecast({ ids: [Number(S.itemId)] })).get(Number(S.itemId)) || null;
  // not needed for the first screen: the lab values at asks until the calibration arrives, then redraws once
  if (!CAL && !CALWAIT) {
    CALWAIT = true; status("Loading market calibration…");
    hub("/api/market-calibration", { ttl: 600000 }).then((c) => { CAL = c; return refresh(); }).catch(() => { /* the lab then values at asks */ }).finally(() => { CALWAIT = false; });
  }
  const slot = slotOf();
  const stats = statsFor(slot);
  if (!S.stat || !stats.includes(S.stat)) S.stat = (KB?.scroll_stats?.[slot] || [])[0] || stats[0] || "watk";
  BASE = {}; // the hub keys item data by a simplified name (hyphens and case dropped), so take the one entry that came back
  try { const st = await hub(`/api/item-stats?names=${encodeURIComponent(DATA.item.name)}`, { ttl: 20000 }); const o = st.stats?.[DATA.item.name] || Object.values(st.stats || {})[0] || {}; BASE = Object.fromEntries(Object.entries(o).map(([k, x]) => [k, x?.value])); if (BASE.slots) S.maxSlots = BASE.slots; } catch { /* optional */ }
  // upgrade slots of a clean copy: the game client knows them exactly
  if (DATA.item?.game_id) { try { const g = await hub(`/api/game/items/${Number(DATA.item.game_id)}`, { ttl: 600000 }); if (Number.isFinite(g.slots) && g.slots > 0) { S.maxSlots = g.slots; BASE.slots = g.slots; } } catch { /* not in the client */ } }
  await ensureScrollMarket();
  SCROLLS = scrollSet({ slot, stat: S.stat, hubScrolls: HUBSCROLLS, kbRows: KB?.scrolls || [], custom: S.custom, facts: FACTS, market: SCROLLMKT, npc: NPCSCROLL });
  recompute();
}
// cozy.markets shows a listing's stats only for some items (Claw, Gloves, Earring); for Shoes, Hats, Capes... a listing has its slots but no stat.
// When NO listing of this item shows the chosen stat, every listing with known slots counts as the item's base value (or the value you set):
// pessimistic, never invented, and it is what makes the scroll route possible for those items.
let UNREAD = 0;
const baseOfStat = () => (S.unread != null && S.unread !== "" ? Number(S.unread) : Number(BASE[S.stat]) || 0);
function recompute() {
  engineSettings.riskTol = (Number(S.riskTol) || 0) / 100; const w = withStat(DATA?.listings || [], S.stat, baseOfStat()); UNREAD = w.filled; CLEAN = cleanListings(w.rows, { stat: S.stat, low: S.low / 100, high: S.high / 100 }); }
const listings = () => CLEAN.kept;
const unitOf = () => 1;   // every stat counts in whole points (a crit scroll adds +1, +2 ... percent points)
const fmtG = (stat, g) => "+" + g + (stat === "critRate" || stat === "critDmg" ? "%" : "");
/** What a sale pays as a share of the asked price (measured by the hub from real sales): the item's own, else its category's, else the market's. 1 when you chose to value at asks. */
const sellFactorFor = (id, cat) => { if (S.sellBasis === "asks" || !CAL) return 1; const own = CAL.items?.[id]; return own?.factor ?? CAL.priors?.[cat] ?? CAL.priors?._all ?? 1; };
const market = () => buildMarket(listings(), { stat: S.stat, maxSlots: S.maxSlots, sellQuantile: S.sellQ / 100, fee: S.fee / 100, sellFactor: sellFactorFor(DATA?.item?.id, DATA?.item?.site_sub || DATA?.item?.category) });
const active = () => usable(SCROLLS).map((x) => ({ ...x }));
const gLabel = (g) => fmtG(S.stat, g);
const stateLabel = (s, g) => `${s} slot${s === 1 ? "" : "s"} · ${gLabel(g)}`;
// Merching only looks at listings of the last hour (older ones are gone or sniped); you may narrow it, never widen it. Older listings still set prices.
const ageMinutes = () => Math.max(1, Math.min(60, S.ageValue ? S.ageValue * (S.ageUnit === "h" ? 60 : 1) : 60));

// Only the scrolls that matter for a slot (its stats, the chosen stat first), not every family: stat scrolls (DEX, LUK, crit...) come before filler like Accuracy.
// scroll names the hub has not seen yet: a scan sends them by name and the extension finds them with the site search
const MISSING_SCROLLS = new Set();
function scrollIdsFor(cat) {
  const cats = cat === "Fav" ? CATS : [cat];
  const ids = [];
  for (const c of cats) {
    const slot = SLOT_OF[c]; if (!slot) continue;
    const stats = statsFor(slot).sort((a, b) => Number(b === S.stat) - Number(a === S.stat));
    for (const st of stats) for (const t of ["Lesser", "Intermediate", "Greater", "Chaos"]) { const fam = FAMILY_OF(slot, st); const nm = `${fam} Scroll: ${t}`, h = HUBSCROLLS.find((x) => norm(x.name) === norm(nm)); if (h) ids.push(h.id); else if (fam) MISSING_SCROLLS.add(nm); }
  }
  return [...new Set(ids)];
}
// ---------- picker: categories, favourites, hide, sort, scan ----------
function visibleItems(cat) {
  const list = (cat === "Fav" ? CATS.flatMap((c) => CAT[c] || []).filter((i) => S.favs[i.id]) : (CAT[cat] || [])).filter((i) => i.level == null || i.level <= 70);
  const actChars = (S.chars || []).filter((c) => c.on);
  // only gear one of your ticked characters can wear: its class (or all classes) and up to its level; never NX, never items nobody can get
  const charOk = (i) => !actChars.length || actChars.some((c) => canWear(i, c));
  const pass = (i) => charOk(i) && (!S.q || i.name.toLowerCase().includes(S.q.toLowerCase())) &&(S.job === "all" || i.job === "Any" || String(i.job || "").toLowerCase().includes(S.job.toLowerCase())) && (!(S.lvMin > 0) || (i.level ?? 0) >= S.lvMin) && (!(S.lvMax > 0) || (i.level ?? 0) <= S.lvMax) && !cosmetic(i) && !unavailable(i) && genderOk(genderOf(i.game_id));
  const by = { level: (a, b) => (a.level ?? 0) - (b.level ?? 0), name: (a, b) => a.name.localeCompare(b.name), class: (a, b) => String(a.job).localeCompare(String(b.job)), scanned: (a, b) => Number(ITEMSCANNED.has(b.id)) - Number(ITEMSCANNED.has(a.id)) }[S.sort] || (() => 0);
  const sorted = list.filter(pass).sort((a, b) => (Number(!!S.favs[b.id]) - Number(!!S.favs[a.id])) || (Number(unavailable(a)) - Number(unavailable(b))) || by(a, b) || a.name.localeCompare(b.name));
  return { shown: sorted.filter((i) => !S.hidden[i.id]), hidden: sorted.filter((i) => S.hidden[i.id]) };
}
// An item nobody has priced, listed or sold has no way to be obtained (meowdb lists no drop or shop for it either, e.g. Firefly Earrings): it is shown greyed and last.
const unavailable = (i) => i.usual == null && !(i.listings > 0);
const pickTile = (i, hiddenSection) => html`<div class="pick-wrap"><button type="button" role="option" class="pick${i.id === S.itemId ? " is-on" : ""}${ITEMSCANNED.has(i.id) ? "" : " is-dim"}${unavailable(i) ? " is-unavailable" : ""}" data-id="${i.id}" aria-selected="${i.id === S.itemId}" title="${i.name}${i.level != null ? " · Lv" + i.level : ""}${i.job ? " · " + (i.job) : ""}${ITEMSCANNED.has(i.id) ? "" : " · no scan yet"}">${iconOf(i)}<span class="pick__name">${i.name}</span><small class="pick__meta">${unavailable(i) ? "Not available" : (i.level != null ? "Lv" + i.level : "") + (i.job ? " · " + (i.job) : "")}</small></button>
  <button type="button" class="pick-act pick-fav${S.favs[i.id] ? " is-on" : ""}" data-fav="${i.id}" title="${S.favs[i.id] ? "Remove from favourites" : "Favourite: shows first"}" aria-pressed="${!!S.favs[i.id]}">★</button>
  ${eyeView({ hidden: !!hiddenSection, label: i.name, data: { eye: String(i.id) }, size: "sm", overlay: true, hideTitle: "Hide this item", showTitle: "Show this item again" })}</div>`;
const STAT_CHIPS = [["watk", "W.ATK", "good"], ["luk", "LUK", "good"], ["dex", "DEX", "good"], ["str", "STR", ""], ["int", "INT", ""], ["wdef", "W.DEF", ""], ["mdef", "M.DEF", ""], ["critDamage", "CRIT DMG", "good"], ["critRate", "CRIT RATE", "good"], ["acc", "ACC", ""], ["avoid", "AVOID", ""], ["slots", "SLOTS", ""], ["req_level", "REQ LV", ""]];
const heroChips = (it) => STAT_CHIPS.map(([k, label, tone]) => {
  const v = it.stats?.[k]?.value; if (v == null) return "";
  // A dropped copy rolls each stat within 10% of the listed value, rounded outward (henesys.gg): that is the clean range.
  const rolls = ["watk", "luk", "dex", "str", "int", "wdef", "mdef", "acc", "avoid", "critDamage", "critRate"].includes(k) && v > 0;
  const lo = rolls ? Math.floor(v * 0.9) : null, hi = rolls ? Math.ceil(v * 1.1) : null;
  return html`<span class="stat-chip${tone ? " stat-chip--" + tone : ""}" title="${rolls ? "Clean range " + lo + "–" + hi + " (a dropped copy rolls within 10%)" : ""}"><small>${label}</small>${v}${rolls && hi > lo ? html`<em> ${lo}–${hi}</em>` : ""}</span>`;
});

const TIER_GLYPH = { lesser: "🟢", intermediate: "🟡", greater: "🟠", chaos: "🔥" };
const catTabs = () => { const hc = S.hiddenCats || {}; const shown = CATS.filter((c) => !hc[c]), gone = CATS.filter((c) => hc[c]);
  return html`<div class="cat-tabs" role="tablist" aria-label="Item category"><button type="button" role="tab" class="cat-tab cat-tab--fav${S.cat === "Fav" ? " is-on" : ""}" data-cat="Fav" aria-selected="${S.cat === "Fav"}" title="Your favourites from every category">★ Favourites</button><button type="button" role="tab" class="cat-tab cat-tab--hot${S.cat === "Hot" ? " is-on" : ""}" data-cat="Hot" aria-selected="${S.cat === "Hot"}" title="The best ways to make mesos by scrolling, from all scanned data">🔥 Hot</button>${shown.map((c) => html`<span class="cat-wrap"><button type="button" role="tab" class="cat-tab${c === S.cat ? " is-on" : ""}" data-cat="${c}" aria-selected="${c === S.cat}">${c}</button><button type="button" class="cat-eye" data-cat-eye="${c}" title="Hide the ${c} category (you can show it again below)" aria-label="Hide ${c}">👁</button></span>`)}</div>${gone.length ? html`<div class="cat-hidden small muted">Hidden: ${gone.map((c) => html`<button type="button" class="cat-eye cat-eye--off" data-cat-eye="${c}" title="Show the ${c} category again" aria-label="Show ${c}">🚫 ${c}</button>`)}</div>` : ""}`; };

// ---------- Hot: the best ways to make mesos by scrolling, from every scanned item ----------
// Buying only from listings of the last hour (older ones are gone or sniped); prices come from every listing; a failed scroll
// is only resold at a price somebody really lists. Click a way to see exactly what to buy and what to do at every step.
let HOTINFO = { stale: 0, newest: null };
let HOTSETS = [], CAL = null, HOTFUNNEL = null, HOTHIDDEN = 0;
/** Can this character wear the item? Class (an item for "Any" class fits all) and level. */
const JOBWORD = { warrior: "warrior", mage: "mage", magician: "mage", bowman: "bowman", archer: "bowman", thief: "thief" };   // Mage is the class (Magician is its first job); Pirate is not out yet
function canWear(item, c) {
  if (!item || !c) return true;
  const ij = String(item.job ?? "").toLowerCase(), cj = JOBWORD[String(c.job).toLowerCase()] || String(c.job).toLowerCase();
  const jobOk = !ij || ij === "any" || ij === "all" || ij.includes(cj) || cj === "any";
  const lvOk = item.level == null || !(Number(c.level) > 0) || Number(item.level) <= Number(c.level);
  return jobOk && lvOk;
}
const tierBar = () => html`<section class="tile-surface pad" id="tier-bar"><div class="filters"><span class="seg" role="group" aria-label="Kind of way">${[["all", "All"], ["sure", "Sure"], ["steady", "Steady"], ["gamble", "Gamble"]].map(([k, l]) => html`<button type="button" class="seg__btn${(S.hotTier || "all") === k ? " is-active" : ""}" data-tier="${k}">${l}</button>`)}</span>
  <label class="field"><span class="field__label">Sort by</span><select id="hot-sort">${[["profit", "Most profit"], ["roi", "Best return on what you put in"], ["wins", "Wins most often"], ["trust", "Profit to trust"], ["cost", "Least to put in"]].map(([k, l]) => html`<option value="${k}" ?selected=${(S.hotSort || "profit") === k}>${l}</option>`)}</select></label></div></section>`;
// Your characters sit at the very top of the page. Citizenship and crafting levels belong to a character: the one marked
// "prices" sets the NPC scroll prices (its citizenship is the one the shared box shows and edits).
const mainChar = () => (S.chars || []).find((c) => c.main) || (S.chars || [])[0] || null;
const charsHtml = () => {
  const cs = S.chars || [], mc = mainChar();
  return html`<section class="tile-surface" id="chars-box" aria-labelledby="chars-h"><header class="tile__head"><h2 class="tile__title" id="chars-h">Your characters</h2><p class="tile__sub">Class, level, citizenship and crafting per character. Only gear the ticked characters can wear (their class or all classes, up to their level) is shown, scanned and used for ways; the character marked “prices” sets the NPC scroll prices.</p></header>
    <div class="tile__body">
    <div class="filters">${!cs.length ? html`<span class="muted small">No characters yet.</span>` : cs.map((c) => html`<span class="chip chip--char"><label><input type="checkbox" data-char-on="${c.id}" ?checked=${c.on}> <strong>${c.name}</strong> <span class="muted small">${c.job} Lv ${c.level}${c.citizen ? " · " + (c.citizen.town || "no town") + " · grade " + (c.citizen.grade ?? 0) + Object.entries(c.citizen.craft || {}).filter(([, v]) => v).map(([k, v]) => " · " + (k) + " " + (v)).join("") : ""}</span></label> <label class="small" title="Use this character's citizenship for NPC prices"><input type="radio" name="char-main" data-char-main="${c.id}" ?checked=${mc && mc.id === c.id}> prices</label> <button type="button" class="btn btn--ghost btn--sm" data-char-del="${c.id}" aria-label="Remove ${c.name}">×</button></span>`)}</div>
    <div class="filters"><label class="field"><span class="field__label">Name</span><input id="ch-name" maxlength="24" placeholder="Skid"></label>
      <label class="field"><span class="field__label">Class</span><select id="ch-job">${["Warrior", "Mage", "Bowman", "Thief"].map((j) => html`<option>${j}</option>`)}</select></label>
      <label class="field"><span class="field__label">Level</span><input id="ch-lv" type="number" min="1" max="200" value="50" style="width:5rem"></label>
      <button type="button" class="btn btn--sm btn--primary" id="ch-add">Add character</button>
      <label class="small" style="display:inline-flex;gap:.4rem;align-items:center"><input type="checkbox" id="ch-all" ?checked=${S.showAllWays}> Show ways I cannot wear too</label></div>
    <details class="citizen-details" open><summary>Citizenship and crafting levels${mc ? ": " + (mc.name) : " (add a character to keep them per character)"}</summary><div id="citizen-host">${citizenBoxView()}</div></details>
    ${HOTHIDDEN ? html`<p class="small muted">${HOTHIDDEN} way${HOTHIDDEN === 1 ? "" : "s"} hidden: no ticked character can wear that gear.</p>` : ""}</div></section>`;
};
function renderChars() {
  let box = $("#chars-top");
  if (!box) { box = document.createElement("div"); box.id = "chars-top"; ($("#lab-settings") || $("#picker"))?.before(box); }
  fresh(charsHtml(), box);
  const ch = $("#citizen-host", box);
  if (ch) bindCitizenBox(ch, () => { const mc = mainChar(); if (mc) { mc.citizen = getCitizen(); save(); const sp = box.querySelector(`[data-char-main="${mc.id}"]`)?.closest(".chip")?.querySelector(".muted"); if (sp) sp.textContent = `${mc.job} Lv ${mc.level} · ${mc.citizen.town || "no town"} · grade ${mc.citizen.grade ?? 0}` + Object.entries(mc.citizen.craft || {}).filter(([, v]) => v).map(([k, v]) => ` · ${k} ${v}`).join(""); } NPCSCROLL = npcPricesFor(NPCSHOPS, getCitizen()); refresh(); });
}
const again = async () => { renderChars(); if (S.cat !== "Hot") return; if (HOTSETS.length) HOT = computeWays(); await renderHot(); };   // the characters changed: work the ways out again from the data already read
document.addEventListener("click", (e) => {
  const tb = /** @type {any} */ (e.target).closest("[data-tier]"); if (tb) { S.hotTier = tb.dataset.tier; save(); again(); return; }
  const ce = /** @type {any} */ (e.target).closest("[data-cat-eye]"); if (ce) { const c = ce.dataset.catEye; S.hiddenCats = { ...(S.hiddenCats || {}) }; S.hiddenCats[c] ? delete S.hiddenCats[c] : (S.hiddenCats[c] = true); if (S.cat === c && S.hiddenCats[c]) S.cat = "Fav"; save(); renderPicker(); return; }
  if (/** @type {any} */ (e.target).closest("#ch-add")) { const name = $("#ch-name").value.trim() || "Character " + ((S.chars || []).length + 1); S.chars = [...(S.chars || []), { id: Math.random().toString(36).slice(2, 8), name, job: $("#ch-job").value, level: Number($("#ch-lv").value) || 1, on: true, main: !(S.chars || []).length, citizen: getCitizen() }]; save(); again(); return; }
  const d = /** @type {any} */ (e.target).closest("[data-char-del]"); if (d) { e.preventDefault(); S.chars = S.chars.filter((c) => c.id !== d.dataset.charDel); save(); again(); }
});
document.addEventListener("change", (e) => {
  const mm = /** @type {any} */ (e.target).closest?.("[data-char-main]"); if (mm) { for (const c of S.chars || []) c.main = c.id === mm.dataset.charMain; const mc = mainChar(); if (mc?.citizen) setCitizen(mc.citizen); else if (mc) mc.citizen = getCitizen(); save(); NPCSCROLL = npcPricesFor(NPCSHOPS, getCitizen()); renderChars(); refresh(); return; }
  const t = /** @type {any} */ (e.target).closest?.("[data-char-on]"); if (t) { const c = (S.chars || []).find((x) => x.id === t.dataset.charOn); if (c) { c.on = t.checked; save(); again(); } return; }
  if (/** @type {any} */ (e.target).id === "hot-sort") { S.hotSort = /** @type {any} */ (e.target).value; save(); again(); return; }
  if (/** @type {any} */ (e.target).id === "p-charonly") { S.charOnly = /** @type {any} */ (e.target).checked; save(); renderPicker(); return; }
  if (/** @type {any} */ (e.target).id === "ch-all") { S.showAllWays = /** @type {any} */ (e.target).checked; save(); again(); }
});   // CAL: what the hub measured from sales and scans (sold against asked, sales a day, how long listings last)
const hotOptions = () => ({ fee: S.fee / 100, sellQ: S.sellQ / 100, low: S.low / 100, high: S.high / 100, capital: S.capital || Infinity, top: 20, mode: S.hotMode || "steady", minP: (S.minP ?? 70) / 100, minRoi: (S.minRoi ?? 25) / 100, model: MODEL, survival: CAL?.survival, reactionMin: S.reactionMin ?? 30 });
function computeWays() {
  const opt = hotOptions();
  /** @type {any[] & { funnel?: any }} */ let ways = hotWays(HOTSETS, opt);
  const funnel = ways.funnel || null;
  ways = ways.filter((w) => w.kind !== "flip" && genderOk(genderOf(w.item?.game_id)) && !S.hidden[w.item?.id]); ways.funnel = funnel;   /* your gender, nothing you hid */   /* plain flips (buy and resell, no scrolling) belong to the Market app */
  // your characters: a way that scrolls gear none of your active characters can wear (class and level) is hidden
  const act = (S.chars || []).filter((c) => c.on);
  HOTHIDDEN = 0;
  if (act.length && !S.showAllWays) { const keep = /** @type {any[] & { funnel?: any }} */ (ways.filter((w) => act.some((c) => canWear(w.item, c)))); HOTHIDDEN = ways.length - keep.length; keep.funnel = funnel; ways = keep; }
  HOTFUNNEL = funnel;
  { // kind of way and order, chosen above the list
    const tier = S.hotTier || "all", srt = S.hotSort || "profit";
    let k = ways; if (tier !== "all") k = k.filter((w) => w.tier === tier);
    const key = { profit: (w) => w.profit, roi: (w) => w.roi, wins: (w) => w.stats?.pProfit ?? 0, trust: (w) => w.robust ?? -Infinity, cost: (w) => -w.invested }[srt] || ((w) => w.profit);
    k = [...k].sort((a, b) => key(b) - key(a)); k.funnel = funnel; ways = k;
  }
  const older = ways.length ? [] : hotWays(HOTSETS, { ...opt, mode: "all", freshMinutes: 1e9 });       // would exist from older listings: they are gone by now
  const times = HOTSETS.flatMap((x) => x.listings.map((l) => Date.parse(l.listed_at || 0))).filter(Boolean);
  const win = (HOT_MODES[opt.mode] || HOT_MODES.all).minutes;
  HOTINFO = { stale: older.length, newest: times.length ? new Date(Math.max(...times)).toISOString() : null, fresh: HOTSETS.reduce((n, x) => n + freshOnly(x.listings, win).length, 0), win };
  return ways;
}
async function loadHot(onProgress) {
  const sets = [];
  let done = 0;
  const one = async (it) => {
    const slot = SLOT_OF[it.site_sub]; if (!slot) { done++; return; }
    const [D, st] = await Promise.all([hub(`/api/listings?item_id=${it.id}`, { ttl: 60000 }), hub(`/api/item-stats?names=${encodeURIComponent(it.name)}`, { ttl: 60000 }).catch(() => ({}))]);
    const o = Object.values(st.stats || {})[0] || {};
    const base = Object.fromEntries(Object.entries(o).map(([k, x]) => [k, x?.value]));
    const scrollsByStat = {};
    for (const stat of statsFor(slot)) scrollsByStat[stat] = usable(scrollSet({ slot, stat, hubScrolls: HUBSCROLLS, kbRows: KB?.scrolls || [], custom: S.custom, facts: FACTS, market: SCROLLMKT, npc: NPCSCROLL }));
    const own = CAL?.items?.[it.id], cal = CAL ? { ...(own || { perDay: null, clearDays: null, prior: true }), homogeneous: own?.category === "Scrolls", stress: own?.factor ?? CAL.priors?.Scrolls ?? CAL.priors?._all ?? 0.76 } : null;   // stress = what a sale pays as a share of the asks (the item's own, else the scrolls')
    sets.push({ item: { id: it.id, name: it.name, category: it.site_sub, icon_url: it.icon_url, job: it.job ?? null, level: it.level ?? null }, listings: D.listings || [], maxSlots: base.slots || 7, base, scrollsByStat, cal });
    onProgress?.(++done, ITEMMETA.length);
  };
  await ensureScrollMarket();
  try { CAL = await hub("/api/market-calibration", { ttl: 600000 }); } catch { CAL = null; }
  const queue = [...ITEMMETA];
  await Promise.all(Array.from({ length: 6 }, async () => { for (let it; (it = queue.shift()); ) { try { await one(it); } catch { done++; } } }));
  HOTSETS = sets;
  return computeWays();
}
const whereOf = (l) => [l.channel != null ? "Ch " + l.channel : null, l.room != null ? "Room " + l.room : null, /^free market\s*<\d+>$/i.test(String(l.map_name || "").trim()) ? null : l.map_name].filter(Boolean).join(" · ");
const TIER_TEXT = { sure: ["Sure", "good", "Wins in (almost) every outcome"], steady: ["Steady", "info", "Pays on average and wins most of the time"], gamble: ["Gamble", "warn", "Pays on average but loses often: a few big wins pay for many losses"], skip: ["Skip", "bad", "Does not pay on average"] };
const TIER_BLURB = { sure: "Wins in almost every outcome: close to a sure profit.", steady: "Pays on average and wins most of the time.", gamble: "Pays on average but loses often: a few big wins pay for many losses.", skip: "Does not pay on average." };
const tierBox = (r) => { const t = TIER_TEXT[r.tier] || TIER_TEXT.skip, x = r.stats; return html`<div class="tier-box tier-box--${r.tier || "skip"}"><b>${t[0]}</b><span>${TIER_BLURB[r.tier] || TIER_BLURB.skip}</span><em>${x ? "makes a profit " + pct(x.pProfit, 0) + " of the time" : ""}</em></div>`; };
const riskChips = (r) => {
  if (!r.stats) return "";
  const t = TIER_TEXT[r.tier] || TIER_TEXT.skip, x = r.stats;
  return html`<span class="badge badge--${t[1]}" title="${t[2]}">${t[0]}</span>
    <span class="badge badge--muted" title="How often this way ends with a profit">wins ${pct(x.pProfit, 0)}</span>
    <span class="badge badge--muted" title="Worst and best ending, counting the purchase and every scroll">worst ${meso(x.worst)} · best ${meso(x.best)}</span>
    ${r.robust != null ? html`<span class="badge badge--${r.robust > 0 ? "good" : "bad"}" title="The same way valued on the 6 hour, 24 hour and all-listings price lists: the worst of them is the profit to trust">trust ${meso(r.robust)}</span>` : ""}
    ${r.units ? html`<span class="badge badge--muted" title="Half-Kelly: how many to buy so your pile grows fastest, with the capital cap you set">buy up to ${r.units}</span>` : ""}
    ${r.pAvail != null ? html`<span class="badge badge--${r.pAvail >= 0.85 ? "good" : r.pAvail >= 0.65 ? "info" : "warn"}" title="Chance this listing is still there when you arrive (${S.reactionMin ?? 30} min): older listings last longer, a bargain goes faster. Measured from the hub's repeated scans.">still there ~${pct(r.pAvail, 0)}</span>` : ""}
    ${r.robustValues?.stress != null ? html`<span class="badge badge--${r.robustValues.stress > 0 ? "good" : "warn"}" title="If sales pay only ${pct(r.stress, 0)} of the asked price (what the hub's sales show), the average profit is this. Gear sells at the cheap end of its state, so this is the number to be careful with.">at ${pct(r.stress, 0)} of asks: ${meso(r.robustValues.stress)}</span>` : ""}
    ${r.sellDays != null ? html`<span class="badge badge--muted" title="${r.perDay ? "About " + Math.round(r.perDay) + " of these sell a day. " : ""}A price at this share of the asks waits about this long. Profit per day tied up: ${r.roiPerDay != null ? pct(r.roiPerDay, 1) : "?"}">~${r.sellDays < 1 ? Math.round(r.sellDays * 24) + " h" : r.sellDays.toFixed(1) + " d"} to sell</span>` : ""}
    ${r.bookShort ? html`<span class="badge badge--warn" title="Fewer scrolls are listed than a full set needs">scrolls short</span>` : ""}`;
};
// The normal stats of each item (its own page), so a listing is compared with the normal one, not with zero.
const NORMAL = {};
async function loadNormal(names) {
  for (const n of [...new Set(names)].filter((x) => x && !(x in NORMAL))) {
    try { const j = await hub("/api/item-stats?names=" + encodeURIComponent(n), { ttl: 60000 }); NORMAL[n] = Object.values(j.stats || {})[0] || {}; } catch { NORMAL[n] = {}; }
  }
}
// listing vs normal, for every stat the item has normally: "LUK 2 of 3 (below normal)"
const vsNormal = (name, listingStats) => Object.entries(NORMAL[name] || {}).filter(([k, v]) => v && Number.isFinite(v.value) && !/^(range_|npc_|price|usual)/.test(k)).map(([k, v]) => {
  const got = Number(listingStats?.[k]); const val = Number.isFinite(got) ? got : 0;
  return html`${STAT_LABEL[k]} ${val} of ${v.value}${val < v.value ? html` <b class="neg">below normal</b>` : val > v.value ? html` <b class="pos">above</b>` : ""}`;
}).flatMap((x, i) => (i ? [" · ", x] : [x]));
// redraw an area without it changing size under the pointer: its old height is kept until the new content is in
const keepSize = (el, draw) => { if (!el) return draw(); const h = el.offsetHeight; if (h) el.style.minHeight = h + "px"; draw(); requestAnimationFrame(() => { el.style.minHeight = ""; }); };
const hotCard = (r, i) => html`<button type="button" class="mcard hot-card${i === HOTOPEN ? " is-on" : ""}" data-hot="${i}" title="Click for the exact steps">
  <header class="mcard__top"><span class="hot-head">${iconOf(r.item, "hot-icon")}<b class="mcard__price">${r.item.name}</b></span><span class="mcard__profit pos">+${meso(r.profit)} <small>(${pct(r.roi, 0)})</small></span></header>
  <div class="mcard__chips"><span class="stat-chip stat-chip--good"><small>${STAT_LABEL[r.stat] || r.stat}</small>${fmtG(r.stat, r.g)} now</span><span class="stat-chip"><small>slots</small>${r.s}</span><span class="badge badge--muted">${TIER_GLYPH[r.firstTier] || "📜"} first: ${r.firstScroll || ""}</span>${r.bestEnd ? html`<span class="badge badge--muted" title="The best result and how often it happens">best: ${fmtG(r.stat, r.bestEnd.g)} (${pct(r.bestEnd.p, 0)} of tries)</span>` : ""}</div>
  ${tierBox(r)}
  <div class="mcard__chips">${riskChips(r)}</div>
  <div class="small muted">${vsNormal(r.item.name, r.listing?.stats).length ? vsNormal(r.item.name, r.listing?.stats) : "normal stats not known yet"}</div>
  <div class="hot-sum"><div class="hot-sum__b"><small>You put in</small><b>${meso(r.invested)}</b><span>buy ${meso(r.price)} + scrolls ~${meso(r.spend)}</span></div><div class="hot-sum__b"><small>You get back</small><b>${meso(r.gross)}</b><span>sale ~${meso(r.gross / 0.97)} − 3% tax, on average</span></div><div class="hot-sum__b hot-sum__b--profit"><small>Profit</small><b>${r.profit >= 0 ? "+" : ""}${meso(r.profit)}</b><span>${pct(r.roi, 0)} on what you put in</span></div></div>
  <div class="mcard__math muted"><span>🕒 listed ${ago(r.listing.listed_at)}</span><span>📍 ${whereOf(r.listing) || "place unknown"}</span><span>👤 ${r.listing.shop || "seller unknown"}${r.listing.shop_title ? ` · 🏪 “${(r.listing.shop_title)}”` : ""}</span></div></button>`;
let HOTOPEN = -1;
/** What to buy with the capital you set: the best risk-adjusted ways, spread out (no more than 40% in one). */
function hotPlan(ways) {
  if (!S.capital || !ways.length) return "";
  const plan = allocate(ways.map((w) => ({ key: w, invested: w.invested, stats: w.stats, tier: w.tier, stock: w.listing?.stock || 1 })), S.capital, { maxShare: 0.4 });
  if (!plan.picks.length) return html`<p class="small muted">With ${meso(S.capital)} no sure or steady way fits.</p>`;
  return html`<section class="tile-surface pad"><h3 class="hero__name">Plan for ${meso(S.capital)}</h3>
    <p class="small muted">Sure and steady ways only, best risk-adjusted first, never more than 40% in one. Ends are treated as independent.</p>
    <div class="stat-chips"><span class="stat-chip stat-chip--good"><small>put in</small>${meso(plan.put)}</span><span class="stat-chip stat-chip--good"><small>expected profit</small>+${meso(plan.ev)}</span><span class="stat-chip"><small>typical swing</small>± ${meso(plan.sd)}</span><span class="stat-chip"><small>every one wins</small>${pct(plan.pAllProfit, 0)}</span></div>
    <ol class="small">${plan.picks.map((p) => html`<li><b>${p.way.key.item.name}</b> ${p.units > 1 ? "× " + p.units + " " : ""}at ${meso(p.way.key.price)} → ${meso(p.way.stats.ev)} on average (${TIER_TEXT[p.way.tier]?.[0] || ""}, wins ${pct(p.way.stats.pProfit, 0)})</li>`)}</ol></section>`;
}
const stateName = (stat) => (s, g) => `${s} slot${s === 1 ? "" : "s"} left, ${fmtG(stat, g)} ${STAT_LABEL[stat] || stat}`;
function hotDetail(r) {
  const l = r.listing || {};
  return html`<section class="tile-surface pad hot-detail"><header class="hot-detail__top"><span class="hot-head">${iconOf(r.item, "pick-icon--big")}<h3 class="hero__name">${r.item.name}: ${STAT_LABEL[r.stat] || r.stat}</h3></span><span class="cluster"><button type="button" class="btn btn--sm" data-hot-lab="${HOT.indexOf(r)}" title="Open this item in the lab with this stat">Open in the lab</button><button type="button" class="btn btn--sm btn--ghost" data-hot-close>Close</button></span></header>
    ${planView({ buy: html`<p>The listing at <b>${meso(r.price)}</b>: ${stateName(r.stat)(r.s, r.g)}.<br><span class="muted">🕒 listed ${ago(l.listed_at)} · 📍 ${whereOf(l) || "place unknown"} · 👤 ${l.shop || "seller unknown"}${l.shop_title ? ` · 🏪 “${(l.shop_title)}”` : ""}</span></p>`, summary: merchSummary(r.table, { price: r.price, stat: stateName(r.stat), salesSeen: r.salesSeen }), tree: stepsView(r.table, { state: stateName(r.stat) }) })}</section>`;
}
async function renderHot() {
  HOTOPEN = -1;
  const host = $("#picker");
  keepSize(host, () => { fresh([catTabs(), tierBar(), html`<section class="tile-surface pad"><h2 class="hero__name">🔥 Hot: the best ways to make mesos by scrolling</h2><div class="pick-tools">${genderSelect("p-gender")}</div><p class="small muted">From every scanned item (${ITEMMETA.length}). Each way is one listing to buy, the scroll steps (or a plain resale), and what the result sells for. <b>Outliers</b>: listings of the last hour that pay a high percentage (they can lose: see the odds). <b>Steady</b>: listings of the last 6 hours that pay on the 6 hour, 24 hour and all-listing price lists, and win most of the time. Sure, Steady and Gamble say how often a way ends with a profit. An item is only sold in a state that 3+ listings really show, so a failed scroll is never counted at a made-up price. Click a way for the steps. Shoes, Hats, Capes and the like cannot be priced (the site does not show their stats) and are left out.</p><div class="cluster" role="group" aria-label="How to look at the market">${Object.entries(HOT_MODES).map(([k, m]) => html`<button type="button" class="seg__btn${(S.hotMode || "steady") === k ? " is-active" : ""}" data-hot-mode="${k}" aria-pressed="${(S.hotMode || "steady") === k}" title="${m.hint}">${m.label}</button>`)}<label class="field"><span class="field__label" title="A steady way must win at least this often">Wins at least (%)</span><input id="hot-minp" type="number" min="1" max="100" step="5" value="${S.minP ?? 70}"></label><label class="field"><span class="field__label" title="How long you need to get to the shop: used for the chance a listing is still there">Minutes to get there</span><input id="hot-react" type="number" min="0" max="240" step="5" value="${S.reactionMin ?? 30}"></label><label class="field"><span class="field__label" title="An outlier must pay at least this percentage of what you put in">Outlier at least (% profit)</span><input id="hot-minroi" type="number" min="1" max="1000" step="5" value="${S.minRoi ?? 25}"></label></div><p class="small muted" id="hot-hint">${(HOT_MODES[S.hotMode || "steady"] || HOT_MODES.all).hint}</p><div id="hot-detail"></div><div id="hot-plan"></div><div id="hot-body"><p class="empty" id="hot-msg">Working out the ways…</p></div></section>`], host); });
  if (HOT) await loadNormal(HOT.map((w) => w.item.name));
  if (!HOT && !HOTBUSY) { HOTBUSY = true; try { HOT = await loadHot((d, n) => { const m = $("#hot-msg"); if (m) m.textContent = `Reading ${d} of ${n} items…`; }); } finally { HOTBUSY = false; } }
  const body = $("#hot-body"); if (!body || S.cat !== "Hot") return;
  const plan = $("#hot-plan"); if (plan) fresh(hotPlan(HOT || []), plan);
  fresh(HOT?.length ? html`<div class="mcards">${HOT.map(hotCard)}</div><p class="small muted">${HOT.length} way${HOT.length === 1 ? "" : "s"} found${HOT.length < 20 ? ": that is all the data supports right now." : "."}</p>`
    : HOTFUNNEL && HOTFUNNEL.listings ? html`<p class="empty">Nothing passes every test. Of ${HOTFUNNEL.listings} listings checked (${(HOT_MODES[S.hotMode || "steady"] || HOT_MODES.all).label}): ${HOTFUNNEL.pay} pay on average, ${HOTFUNNEL.wins} of those win often enough, ${HOTFUNNEL.trusted} still pay on every price list including "sales pay less than the asks", ${HOTFUNNEL.there} are probably still there. Loosen "Wins at least", or scan again for fresh listings.</p>`
    : html`<p class="empty">No way right now: ${HOTINFO.fresh ? `${HOTINFO.fresh} listings from the last hour were checked and none makes a profit once failed scrolls are resold only at really listed prices` : `none of your scanned listings was posted in the last hour${HOTINFO.newest ? ` (the newest one is ${(ago(HOTINFO.newest))})` : ""}`}${HOTINFO.stale ? `; ${HOTINFO.stale} way${HOTINFO.stale === 1 ? "" : "s"} would exist from older listings, but those are gone or sniped by now` : ""}. Scan the items again (“Get new listings” above, or pick a category and scan it) and come back.</p>`, body);
}

async function renderPicker() {
  if (S.cat === "Hot") return renderHot();
  if (S.cat === "Fav") { for (const c of CATS) await loadCategory(c); } else await loadCategory(S.cat);
  const { shown, hidden } = visibleItems(S.cat);
  const cur = (S.cat === "Fav" ? CATS.flatMap((c) => CAT[c] || []) : (CAT[S.cat] || [])).find((i) => i.id === S.itemId) || (DATA?.item ? { id: DATA.item.id, name: DATA.item.name, level: DATA.item.level, usual: DATA.item.usual, icon_url: DATA.item.icon_url, stats: {}, job: null } : null);
    keepSize($("#picker"), () => { fresh(html`
    ${catTabs()}
    <div class="pick-tools">
      <label class="field"><span class="field__label">Search</span><input id="p-q" type="search" placeholder="name…" value="${S.q || ""}"></label>
      <span class="small muted" title="Set under Your characters">Showing gear for: ${(S.chars || []).filter((c) => c.on).map((c) => `${c.name} (${c.job}, up to level ${c.level})`).join(", ") || "every class (add a character to narrow it)"}</span>
      ${genderSelect("p-gender")}
      <label class="field"><span class="field__label">Class</span><select id="p-job">${[["all", "All classes"], ["Warrior", "Warrior"], ["Mage", "Mage"], ["Bowman", "Bowman"], ["Thief", "Thief"]].map(([k, l]) => html`<option value="${k}" ?selected=${S.job === k}>${l}</option>`)}</select></label>
      <label class="field"><span class="field__label">Level from</span><input id="p-lv1" type="number" min="0" max="200" value="${S.lvMin || ""}" placeholder="0"></label>
      <label class="field"><span class="field__label">to</span><input id="p-lv2" type="number" min="0" max="200" value="${S.lvMax || ""}" placeholder="any"></label>
      <label class="field"><span class="field__label">Sort (★ favourites always first)</span><select id="p-sort">${[["level", "Level"], ["name", "Name"], ["class", "Class"], ["scanned", "Scanned first"]].map(([v, l]) => html`<option value="${v}" ?selected=${S.sort === v}>${l}</option>`)}</select></label>
</div>
    <div class="scan-row"><label class="field"><span class="field__label" title="Every page of the listings from this long ago until now">Scan listings of the last</span><select id="p-scanh">${[1, 6, 12, 24, 72, 168].map((h) => html`<option value="${h}" ?selected=${(Number(S.scanHours) || 24) === h}>${h < 72 ? h + " h" : h / 24 + " days"}</option>`)}</select></label>
      <button class="btn btn--primary btn--sm" id="scan-item" type="button" title="Reads every listing of this item from cozy.markets with the Chrome extension">Scan this item</button>
      <button class="btn btn--sm" id="scan-cat" type="button">Scan the ${shown.length} shown in ${S.cat}</button>
      <button class="btn btn--sm" id="scan-all" type="button">Scan everything not hidden</button>
      <button class="btn btn--sm" id="scan-scrolls" type="button" title="Prices and listings of every scroll for this kind of item">Scan ${S.cat === "Fav" ? "all" : S.cat} scrolls</button><span id="scan-msg" class="small muted" role="status" aria-live="polite"></span></div>
    <div class="picker" role="listbox" aria-label="Items">${shown.length ? shown.map((i) => pickTile(i, false)) : html`<p class="empty">Nothing to show with these filters.</p>`}</div>
    ${hidden.length ? html`<details class="hidden-box"><summary>${EYE_OPEN_VIEW} Hidden in ${S.cat} (${hidden.length}): click the eye to show again</summary><div class="picker">${hidden.map((i) => pickTile(i, true))}</div></details>` : ""}
    ${cur ? html`<section class="hero tile-surface"><div class="hero__icon">${iconOf(cur, "pick-icon--big")}</div>
      <div class="hero__main"><p class="hero__eyebrow">${DATA?.item?.site_sub || S.cat}${cur.level != null ? " · Lv " + (cur.level) : ""}${cur.job ? " · " + (cur.job) : ""}</p><h2 class="hero__name">${cur.name}</h2><div class="stat-chips">${STAT_CHIPS.some(([k]) => cur.stats?.[k]?.value != null) ? heroChips(cur) : html`<span class="small muted">Stats not read yet.</span>`}</div></div>
      <div class="hero__price"><div class="kpi"><b>${cur.usual != null ? meso(cur.usual) : "—"}</b><small>usual price</small></div><div class="kpi"><b>${listings().length}</b><small>listings kept</small></div><div class="kpi">${DATA?.scan ? html`<span class="age ${ageClass(DATA.scan.captured_at, 6, 48)}">read ${ago(DATA.scan.captured_at)}</span>` : html`<span class="age stale">no scan yet</span>`}<small>${DATA?.scan?.window_label ? "listings of the last " + (DATA.scan.window_label) : ""}</small></div></div></section>` : ""}`, $("#picker")); });
}

let pickerBound = false;
function bindPicker() {
  if (pickerBound) return; pickerBound = true;
  const root = $("#picker");
  root.addEventListener("change", async (e) => {
    const id = /** @type {any} */ (e.target).id;
    if (id !== "hot-minp" && id !== "hot-minroi" && id !== "hot-react") return;
    const v = Number(/** @type {any} */ (e.target).value); if (!(v > 0)) return;
    if (id === "hot-minp") S.minP = v; else if (id === "hot-react") S.reactionMin = v; else S.minRoi = v;
    save(); HOT = computeWays(); await renderHot();
  });
  root.addEventListener("click", async (e) => {
    const cat = /** @type {any} */ (e.target).closest("[data-cat]"), fav = /** @type {any} */ (e.target).closest("[data-fav]"), eye = /** @type {any} */ (e.target).closest("[data-eye]"), pick = /** @type {any} */ (e.target).closest(".pick");
    const hot = /** @type {any} */ (e.target).closest("[data-hot]"), hotLab = /** @type {any} */ (e.target).closest("[data-hot-lab]"), hotMode = /** @type {any} */ (e.target).closest("[data-hot-mode]");
    if (hotMode) { S.hotMode = hotMode.dataset.hotMode; save(); HOT = computeWays(); await renderHot(); return; }
    if (/** @type {any} */ (e.target).closest("[data-hot-close]")) { HOTOPEN = -1; fresh("", $("#hot-detail")); $("#hot-body")?.querySelectorAll(".hot-card.is-on").forEach((x) => x.classList.remove("is-on")); return; }
    if (hotLab && HOT) { const r = HOT[Number(hotLab.dataset.hotLab)]; if (r) { S.cat = r.item.category; S.itemId = r.item.id; S.stat = r.stat; S.target = r.bestEnd ? r.bestEnd.g : null; S.unread = null; save(); await refresh(); $("#lab")?.scrollIntoView({ behavior: "smooth" }); } return; }
    if (hot && HOT) {
      HOTOPEN = Number(hot.dataset.hot); const r = HOT[HOTOPEN];
      // everything below the way is about THIS item and stat: its market, route, merching and scroll rules
      S.itemId = r.item.id; S.stat = r.stat; S.target = r.bestEnd ? r.bestEnd.g : null; S.unread = null; save();
      await loadItem(); renderLab(); renderData(); mountBar();
      fresh(hotDetail(r), $("#hot-detail")); $("#hot-body").querySelectorAll(".hot-card").forEach((x, i) => x.classList.toggle("is-on", i === HOTOPEN)); $("#hot-detail").scrollIntoView({ behavior: "smooth", block: "start" }); return; }
    if (cat) { S.cat = cat.dataset.cat; save(); await renderPicker(); return; }
    if (fav) { const id = fav.dataset.fav; S.favs[id] ? delete S.favs[id] : (S.favs[id] = true); save(); await renderPicker(); return; }
    if (eye) { const id = eye.dataset.eye; S.hidden[id] ? delete S.hidden[id] : (S.hidden[id] = true); save(); await renderPicker(); return; }
    if (pick) { S.itemId = Number(pick.dataset.id); S.unread = null; save(); await refresh(); return; }
    if (/** @type {any} */ (e.target).id === "scan-item" && !visibleItems(S.cat === "Fav" ? "Fav" : S.cat).shown.concat(visibleItems(S.cat).hidden).some((i) => i.id === S.itemId)) { const m = $("#scan-msg"); if (m) m.textContent = "This item is not for your characters' class or level, is NX or cannot be had: not scanned."; return; }
    if (/** @type {any} */ (e.target).id === "scan-item") return scan([S.itemId, ...scrollIdsFor(SLOT_OF[DATA?.item?.site_sub] ? DATA.item.site_sub : S.cat)], "this item and its scrolls");
    if (/** @type {any} */ (e.target).id === "scan-scrolls") return scan(scrollIdsFor(S.cat), `${S.cat === "Fav" ? "all" : S.cat} scrolls`);
    if (/** @type {any} */ (e.target).id === "scan-cat") return scan([...new Set([...visibleItems(S.cat).shown.map((i) => i.id), ...scrollIdsFor(S.cat)])], `the shown ${S.cat} and their scrolls`);
    if (/** @type {any} */ (e.target).id === "scan-all") return scan(await allShownIds(), "everything not hidden, with its scrolls");
  });
  root.addEventListener("change", async (e) => {
    const id = /** @type {any} */ (e.target).id;
    if (id === "p-gender") setGender(/** @type {any} */ (e.target).value); else if (id === "p-job") S.job = /** @type {any} */ (e.target).value; else if (id === "p-lv1") S.lvMin = Number(/** @type {any} */ (e.target).value) || 0; else if (id === "p-lv2") S.lvMax = Number(/** @type {any} */ (e.target).value) || 0;
    else if (id === "p-scanh") S.scanHours = Number(/** @type {any} */ (e.target).value); else if (id === "p-q") S.q = /** @type {any} */ (e.target).value; else if (id === "p-sort") S.sort = /** @type {any} */ (e.target).value; else return;
    save(); await renderPicker();
  });
}
// every item not hidden (hidden items and hidden categories stay out) and every scroll for those categories
async function allShownIds() {
  const ids = [];
  for (const c of CATS) { if (S.hiddenCats?.[c]) continue; await loadCategory(c); ids.push(...visibleItems(c).shown.map((i) => i.id), ...scrollIdsFor(c)); }
  return [...new Set(ids)];   // the extension finds the site id of any item the hub numbered itself
}
let scanning = false;
async function scan(ids, what, extra = {}) {
  // the message line exists only in the item picker; from the variants table (or anywhere else) it goes to the status bar instead of failing silently
  const msg = $("#scan-msg") || { set textContent(t) { status(t); } };
  if (scanning) { msg.textContent = "A scan is already running."; return; }
  if (!ids.length) { msg.textContent = "Nothing to scan."; return; }
  scanning = true; msg.textContent = `Asking the extension to scan ${ids.length} item(s) (${what})…`;
  // the progress also goes to the status bar: a redraw of the page must not hide it
  const say = (t) => { msg.textContent = t; try { status(t); } catch { /* status bar optional */ } };
  try {
    const j = await getNewData({ kind: "items-scan", params: { ids, names: [...MISSING_SCROLLS], window_seconds: (Number(S.scanHours) || 24) * 3600, ...extra } }, { onProgress: (t) => say(t) });
    LAST_SCAN = `Done: ${j.result?.count} items, ${j.result?.listings} listings saved${j.result?.rate_limited ? ` (the site slowed us down ${j.result.rate_limited}×, handled)` : ""}.`;
    say(LAST_SCAN);
    await refreshScanned(); await refresh();
    // the redraw replaces the message line: show the last result again, so "Scan N variants" never looks like it did nothing
    const m2 = $("#scan-msg"); if (m2) m2.textContent = LAST_SCAN;
  } catch (err) { LAST_SCAN = err.message; say(err.message); } finally { scanning = false; }
}
let LAST_SCAN = "";
async function refreshScanned() { try { ITEMMETA = (await hub("/api/scanned-items?limit=5000", { ttl: 0 })).items.filter((i) => i.listing_count > 0); ITEMSCANNED = new Set(ITEMMETA.map((i) => i.id)); HOT = null; } catch { /* optional */ } }

// ---------- the item page ----------
const bar = (v, max) => html`<span class="mini-bar"><i style="width:${Math.max(2, Math.min(100, (v / max) * 100))}%"></i></span>`;
function overviewHtml() {
  const all = listings(), vals = all.map((l) => l.stats?.[S.stat]).filter(Number.isFinite).sort((a, b) => a - b);
  const clean = all.filter((l) => (l.slots ?? l.stats?.slots) === S.maxSlots);
  const cleanVals = clean.map((l) => l.stats?.[S.stat]).filter(Number.isFinite).sort((a, b) => a - b);
  const counts = {};
  for (const l of all) { if (!Number.isFinite(l.stats?.[S.stat])) continue; const k = conditionOf(l, clean, { stat: S.stat, maxSlots: S.maxSlots }).kind; counts[k] = (counts[k] || 0) + 1; }
  const rows = [...new Set(cleanVals)].map((g) => { const p = clean.filter((l) => l.stats?.[S.stat] === g).map((l) => l.price); return { g, n: p.length, min: Math.min(...p), med: quantile(p, 0.5) }; });
  const rng = (a) => (a.length ? gLabel(a[0]) + " – " + gLabel(a.at(-1)) : "—");
  return html`<div class="kpis">
      <div class="kpi"><b>${rng(cleanVals)}</b><small>clean ${STAT_LABEL[S.stat] || S.stat} on sale (${cleanVals.length} listings)</small></div>
      <div class="kpi"><b>${cleanVals.length ? gLabel(quantile(cleanVals, 0.5)) : "—"}</b><small>clean median (middle 80%: ${cleanVals.length ? gLabel(quantile(cleanVals, 0.1)) + "–" + gLabel(quantile(cleanVals, 0.9)) : "—"})</small></div>
      <div class="kpi"><b>${rng(vals)}</b><small>whole market, every state (${vals.length})</small></div>
      ${Object.entries(counts).map(([k, v]) => html`<div class="kpi"><b>${v}</b><small>${k}</small></div>`)}</div>
    <div class="clean-ladder"><h3 class="small">Clean (all ${S.maxSlots} slots free) by ${STAT_LABEL[S.stat] || S.stat}: what you can buy</h3>
      ${rows.length ? html`<div class="ladder">${rows.map((r) => html`<div class="ladder__row"><span class="ladder__g">${gLabel(r.g)}</span>${bar(r.n, Math.max(...rows.map((x) => x.n)))}<span class="ladder__n">${r.n}×</span><span class="ladder__p">from ${meso(r.min)}</span><span class="ladder__m muted">median ${meso(r.med)}</span></div>`)}</div>` : html`<p class="empty">No clean listing with a readable stat yet. Scan this item.</p>`}</div>`;
}


// who, where and when for a listing: seller, shop name, channel, room, map, how long ago
const whereText = (l) => [l.listed_at ? "🕒 " + (ago(l.listed_at)) : null, l.channel != null ? "Ch " + l.channel : null, l.room != null ? "Room " + l.room : null, l.map_name && !/^free market\s*<\d+>$/i.test(String(l.map_name).trim()) ? (l.map_name) : null, l.shop ? "👤 " + (l.shop) : null, l.shop_title ? "🏪 “" + (l.shop_title) + "”" : null].filter(Boolean).map((x) => " · " + x).join("");   // plain text
// ---------- compare every variant of this slot ----------
// A scroll route is about the slot, never one item: steel, adamantium, blood, dark... claws of the same level are all candidates, so the cheapest way
// to reach a target total is looked for across every scanned item of this kind and level, with its own listings, prices and slots.
const CMP = new Map();   // item id + stat + target -> row (kept until the data changes)
const tick = () => new Promise((r) => setTimeout(r, 0));
async function renderCompare(token, target) {
  const box = $("#compare-box"); if (!box || !DATA?.item) return;
  const cur = DATA.item, cat = cur.site_sub || S.cat;
  await loadCategory(cat);
  // variants: the same class, the same level, the same category and sub category (a Warrior's glove is not a variant of a Thief's)
  const meta = (CAT[cat] || []).find((i) => i.id === cur.id), myJob = meta?.job ?? cur.job ?? null, mySub = meta?.site_sub ?? cur.site_sub ?? cat;
  const peers = (CAT[cat] || []).filter((i) => (cur.level == null || i.level === cur.level) && (myJob == null || i.job === myJob) && (i.site_sub ?? mySub) === mySub && genderOk(genderOf(i.game_id)));
  if (peers.length < 2 || target == null) { fresh("", box); return; }
  fresh(tileView(`Every ${cat} at level ${cur.level ?? "?"}: cheapest to reach ${gLabel(target)} ${STAT_LABEL[S.stat] || S.stat}`, html`<p class="empty" id="cmp-msg">Comparing…</p>`, { sub: "The same routes, listings and prices as above, worked out for every variant of this slot." }), box);
  const sc = active(), rows = [];
  let i = 0;
  const unscanned = peers.filter((p) => !ITEMSCANNED.has(p.id));
  for (const it of peers.filter((p) => ITEMSCANNED.has(p.id))) {
    if (token !== CMPTOKEN) return;
    $("#cmp-msg") && ($("#cmp-msg").textContent = `Comparing ${++i} of ${peers.length}: ${it.name}`);
    const key = [it.id, S.stat, target, S.fee, S.sellQ, S.destroy, S.riskTol, S.sellBasis].join("|");
    if (!CMP.has(key)) {
      try {
        const [d, st] = await Promise.all([hub(`/api/listings?item_id=${it.id}`, { ttl: 60000 }), hub(`/api/item-stats?names=${encodeURIComponent(it.name)}`, { ttl: 60000 }).catch(() => ({}))]);
        const o = Object.values(st.stats || {})[0] || {}, slots = o.slots?.value || S.maxSlots, base = Number(o[S.stat]?.value) || 0, npc = Number(o.npc_price?.value) || 0;
        const w = withStat(d.listings || [], S.stat, base);
        const kept = cleanListings(w.rows, { stat: S.stat, low: S.low / 100, high: S.high / 100 }).kept;
        const mk = buildMarket(kept, { stat: S.stat, maxSlots: slots, sellQuantile: S.sellQ / 100, fee: S.fee / 100, sellFactor: sellFactorFor(it.id, it.site_sub || it.category) });
        const strict = strictMarket(mk, { npc, scrolls: sc });
        const buyable = preferFresh(kept, { key: (l) => (l.slots ?? l.stats?.slots) + "|" + l.stats?.[S.stat] });
        const below = startsFromListings(buyable, { stat: S.stat }).filter((x) => x.g < target);
        const solid = below.filter((x) => x.n >= 3);
        const built = (solid.length ? solid : below).length ? buildCost({ starts: solid.length ? solid : below, scrolls: sc, market: strict, target, unit: 1, destroy: S.destroy / 100 }) : null;
        const fin = cheapestAtLeast(freshOnly(kept), { stat: S.stat, target }) || cheapestAtLeast(kept, { stat: S.stat, target });
        CMP.set(key, { id: it.id, name: it.name, icon: it.icon_url, route: built?.cost ?? null, start: built?.start?.price ?? null, finished: fin?.price ?? null, listings: kept.length });
      } catch { CMP.set(key, { id: it.id, name: it.name, icon: it.icon_url, route: null, finished: null, listings: 0 }); }
    }
    rows.push({ ...CMP.get(key) });
    await tick();
  }
  if (token !== CMPTOKEN) return;
  for (const u of unscanned) rows.push({ id: u.id, name: u.name, icon: u.icon_url, route: null, finished: null, start: null, listings: 0, how: "not scanned yet" });
  for (const r of rows) { r.best = Math.min(r.route ?? Infinity, r.finished ?? Infinity); r.how = r.how || (r.best === Infinity ? "—" : r.route != null && r.route <= (r.finished ?? Infinity) ? "scroll it" : "buy it finished"); }
  rows.sort((a, b) => a.best - b.best);
  fresh(html`${tileView(`Every ${cat} at level ${cur.level ?? "?"}: cheapest to reach ${gLabel(target)} ${STAT_LABEL[S.stat] || S.stat}`, tableView({ columns: [
    { key: "name", label: "Item", cell: (r) => html`<span class="tt-row-icon">${iconView({ icon_url: r.icon })}<b>${r.name}</b>${r.id === cur.id ? html` <span class="badge badge--good">open</span>` : nothing}</span>`, value: (r) => r.name },
    { key: "best", label: "Cheapest", num: true, cell: (r) => (r.best === Infinity ? "—" : html`<b>${meso(r.best)}</b>`) },
    { key: "how", label: "How" },
    { key: "route", label: "Scroll route", num: true, cell: (r) => (r.route != null ? meso(r.route) : "—") },
    { key: "finished", label: "Buy finished", num: true, cell: (r) => (r.finished != null ? meso(r.finished) : "—") },
    { key: "start", label: "Start from", num: true, cell: (r) => (r.start != null ? meso(r.start) : "—") },
    { key: "listings", label: "Listings", num: true },
  ], rows, sort: { key: "best", dir: 1 } }), { sub: "The same routes, listings and prices as above, worked out for every variant of this slot." })}${unscanned.length ? html`<p class="small"><button type="button" class="btn btn--sm btn--primary" id="cmp-scan">Scan the ${unscanned.length} variant${unscanned.length === 1 ? "" : "s"} not scanned yet</button> <span class="muted">to include ${unscanned.map((u) => u.name).join(", ")}</span></p>` : nothing}`, box);
  $("#cmp-scan")?.addEventListener("click", () => scan(unscanned.map((u) => u.id), "the other variants of this slot"));
}
let CMPTOKEN = 0;

// ---------- market history of this item (saved by the Chrome extension on every scan) ----------
async function renderHistory() {
  const box = $("#history-box"); if (!box || !DATA?.item) return;
  let h = null;
  try { h = await hub(`/api/history?item_id=${DATA.item.id}`, { ttl: 20000 }); } catch { /* hub older than the history feature */ }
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
  fresh(tileView(`History: ${DATA.item.name}`, body, { sub: "Market numbers and the sales seen on cozy.markets (each sale once, with the seller, shop, channel and room)." }), box);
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
document.addEventListener("click", async (e) => { const b = /** @type {any} */ (e.target).closest?.("[data-group-item]"); if (!b) return; S.itemId = Number(b.dataset.groupItem); S.unread = null; save();
  // only the item's own blocks change: the characters, filters and picker above stay as they are (no full redraw, no jump)
  document.querySelectorAll("[data-group-item]").forEach((x) => x.setAttribute("aria-pressed", String(x === b)));
  await keepPosition(document.body, async () => { await loadItem(); renderLab(); mountBar(); }, { key: b.dataset.groupItem });
  status(`${DATA?.item?.name || "Item"}: ${listings().length} listings kept.`); });

function renderLab() { return keepPosition(document.body, renderLabNow); }
function renderLabNow() {
  const host = $("#lab");
  const m = market(), unit = unitOf(), sc = active();
  const gs = m.cells.map((c) => c.g), top = gs.length ? Math.max(...gs) : 0, lo = gs.length ? Math.min(...gs) : 0;
  const target = S.target ?? Math.min(top, lo + 4 * (unit === 0.01 ? 0.01 : 1));
  // what you can BUY: the last hour's listings of each state; a state with none that recent falls back to older ones (marked as maybe gone)
  const buyable = preferFresh(listings(), { key: (l) => (l.slots ?? l.stats?.slots) + "|" + l.stats?.[S.stat] });
  const allStarts = startsFromListings(buyable, { stat: S.stat });
  const startsFor = (t) => allStarts.filter((x) => x.g < t);   // every state on sale below the target: a +30 with two listings can beat a +29 that needs more scrolls
  const one = (t) => ({ target: t, built: buildCost({ starts: startsFor(t), scrolls: sc, market: strictMarket(m, { npc: Number(BASE.npc_price) || 0, scrolls: sc }), target: t, unit, destroy: S.destroy / 100 }), finished: cheapestAtLeast(freshOnly(listings()), { stat: S.stat, target: t }) || cheapestAtLeast(listings(), { stat: S.stat, target: t }) });
  const cur = one(target);
  const slotStats = statsFor(slotOf());
  const verdict = !cur.built && !cur.finished ? "Not reachable from the listings seen." : !cur.finished ? "Scrolling is the only way: nobody lists one finished." : !cur.built ? "Buying finished is the only way." : cur.built.cost < cur.finished.price ? `Scrolling saves ${meso(cur.finished.price - cur.built.cost)}.` : `Buying finished saves ${meso(cur.built.cost - cur.finished.price)}.`;
  const good = cur.built && cur.finished ? cur.built.cost < cur.finished.price : !!cur.built;
  const maxGain = sc.length ? Math.max(...sc.map((x) => x.gain)) * S.maxSlots : 0;
  const why = cur.built && cur.built.cost > 1e9 ? html`<p class="small neg">That is huge because the target is far above what the clean items have: ${S.maxSlots} slots can add at most ${gLabel(maxGain)} even if every scroll passes, and the risky scrolls usually fail, so many items are burned on the way.</p>` : "";
  const best = cur.built?.cheapestNow;
  const cleanCells = m.cells.filter((c) => c.s === S.maxSlots), cleanLo = cleanCells.length ? Math.min(...cleanCells.map((c) => c.g)) : null, cleanHi = cleanCells.length ? Math.max(...cleanCells.map((c) => c.g)) : null;
  fresh([tileView(`Market: ${DATA?.item?.name || "this item"}`, overviewHtml(), { sub: "What the clean ones look like and what is on sale, from every listing kept." }), tileView(`Cheapest route: ${DATA?.item?.name || "this item"} to ${gLabel(target)} ${STAT_LABEL[S.stat] || S.stat}`, html`<div class="form-row">
        <label class="field"><span class="field__label">Stat to scroll</span><select id="b-stat">${slotStats.map((s) => html`<option value="${s}" ?selected=${s === S.stat}>${STAT_LABEL[s] || s}</option>`)}</select></label>
        <label class="field"><span class="field__label">Target total (at least) · clean ${cleanLo != null ? gLabel(cleanLo) + "–" + gLabel(cleanHi) : "?"}</span><input id="b-target" type="number" value="${target}" step="${unit}" min=${cleanLo ?? nothing}></label>
        <label class="field"><span class="field__label" title="How many you buy before you start reselling the failed ones, so you do not run back and forth for every single item">Items I buy at a time</span><input id="b-batch" type="number" min="1" max="200" value="${S.batch || 5}"></label></div>
      ${UNREAD ? html`<p class="small muted">${STAT_LABEL[S.stat] || S.stat} is not shown on any listing of this item (cozy.markets does not give it for ${DATA?.item?.site_sub || "this kind of item"}), so the ${UNREAD} listings with known slots count as ${gLabel(baseOfStat())}. <label class="field" style="display:inline-flex;gap:.4rem;align-items:center">Count them as <input id="b-unread" type="number" step="${unit}" value="${baseOfStat()}" style="width:5rem"></label></p>` : ""}
      ${sc.length ? "" : html`<p class="empty">No usable scroll for ${STAT_LABEL[S.stat] || S.stat} on this slot yet: its gain or price is unknown. Enter them under “Scrolls & rules” below (nothing is guessed).</p>`}
      <div class="route-cards">
        <div class="rcard"><small>Scroll route</small><b>${cur.built ? (cur.built.cost < 0 ? "profit " + meso(-cur.built.cost) : meso(cur.built.cost)) : "—"}</b><span>expected net cost${cur.built?.limited ? " · sells only when slots are used up" : ""}</span></div>
        <div class="rcard"><small>Buy it finished</small><b>${cur.finished ? meso(cur.finished.price) : "—"}</b><span>${cur.finished ? (stateLabel(cur.finished.slots ?? cur.finished.stats.slots, cur.finished.stats[S.stat])) + whereText(cur.finished) + (isFresh(cur.finished) ? "" : " · ⚠ listed over an hour ago: may be gone") : "nobody lists one"}</span></div>
        <div class="rcard rcard--verdict ${good ? "is-good" : "is-bad"}"><small>Verdict</small><b>${verdict}</b>${best && cur.built && best.cost < cur.built.cost ? html`<span>The cheapest listing right now gets you there for about ${meso(best.cost)}.</span>` : ""}</div>
        <div class="rcard" title="${FORECAST_TITLE}"><small>This item in 30 days</small><b>${forecastView(FC)}</b></div>
        <div class="rcard"><small>Start from</small><b>${cur.built ? meso(cur.built.start.price) : "—"}</b><span>${cur.built ? (stateLabel(cur.built.start.s, cur.built.start.g)) : ""}</span></div>
      </div>${why}
      ${cur.built ? (() => { const tb = routeTable(cur.built); const nm = (s0, g0) => `${s0} slot${s0 === 1 ? "" : "s"} left, ${gLabel(g0)} ${STAT_LABEL[S.stat] || S.stat}`; return planView({ summary: routeSummary(tb, { start: cur.built.start.price, cost: cur.built.cost, batch: S.batch || 5 }), tree: stepsView(tb, { state: nm }) }); })() : ""}
      <details class="more"><summary>Every target the market shows: what it costs to make and what it sells for</summary><div id="ladder"></div></details>`,
      { sub: "Start from the best clean (or part-scrolled) listing, scroll slot by slot, sell what fails, buy again if needed. Each column is one slot." })], host);
  const targets = [...new Set(m.cells.map((c) => c.g))].sort((a, b) => a - b).filter((g) => g > lo);
  const ladder = targets.map((t) => {
    const r = one(t);
    // making it yourself and SELLING it: what the finished state sells for (after the fee), the margin over the cost to make it, how often one try finishes, and the mesos a try ties up
    const sell = m.price(0, t).value ?? null, rt = r.built ? (() => { try { return routeTable(r.built); } catch { return null; } })() : null;
    const startCell = r.built ? m.cells.find((c) => c.s === r.built.start.s && c.g === r.built.start.g) : null;
    return { target: t, scroll: r.built?.cost ?? null, finished: r.finished?.price ?? null, best: r.built && r.finished ? (r.built.cost < r.finished.price ? "scroll" : "buy finished") : r.built ? "scroll" : r.finished ? "buy finished" : "—", saving: r.built && r.finished ? r.finished.price - r.built.cost : null,
      sell, margin: sell != null && r.built ? sell - r.built.cost : null, marginPct: sell != null && r.built && r.built.cost > 0 ? (sell - r.built.cost) / r.built.cost : null, chance: rt ? rt.done : null, capital: r.built ? r.built.start.price + (rt?.spend ?? 0) : null, startN: startCell?.n ?? null };
  });
  const drawLadder = () => paint(tableView({ columns: [{ key: "target", label: "Target", num: true, cell: (r) => gLabel(r.target) }, { key: "scroll", label: "Scroll route", num: true, cell: (r) => (r.scroll == null ? "—" : r.scroll < 0 ? html`<span class="pos">profit ${meso(-r.scroll)}</span>` : meso(r.scroll)) }, { key: "finished", label: "Buy finished", num: true, cell: (r) => meso(r.finished) }, { key: "best", label: "Cheaper" }, { key: "saving", label: "Saving (scroll)", num: true, cell: (r) => (r.saving == null ? "—" : toned(r.saving, meso(r.saving))) },
    { key: "sell", label: "Sells for (after fee)", num: true, cell: (r) => (r.sell == null ? "—" : meso(r.sell)) },
    { key: "margin", label: "Margin if you make and sell it", num: true, cell: (r) => (r.margin == null ? "—" : toned(r.margin, html`${meso(r.margin)}${r.marginPct != null ? html` <small>(${pct(r.marginPct, 0)})</small>` : nothing}`)) },
    { key: "chance", label: "A try finishes", num: true, cell: (r) => (r.chance == null ? "—" : pct(r.chance, 0)) },
    { key: "capital", label: "Mesos tied up per try", num: true, cell: (r) => (r.capital == null ? "—" : meso(r.capital)) },
    { key: "startN", label: "Starts for sale", num: true, cell: (r) => (r.startN == null ? "—" : r.startN < 3 ? html`<span class="neg" title=${`Only ${r.startN} listing${r.startN === 1 ? "" : "s"} of the state you start from: a one-off, not something to repeat`}>${r.startN}</span>` : r.startN) }], rows: ladder, sort: sorts.ladder }), $("#ladder"));
  drawLadder(); bindSort($("#ladder"), sorts.ladder, drawLadder);
  $("#b-batch")?.addEventListener("change", (e) => { S.batch = Math.max(1, Math.min(200, Number(/** @type {any} */ (e.target).value) || 5)); save(); keepPlace(() => renderLab(), e.target); });
  $("#b-target").addEventListener("change", (e) => { S.target = Number(/** @type {any} */ (e.target).value); save(); keepPlace(() => renderLab(), e.target); });   // the box stays where it is on screen
  $("#b-unread")?.addEventListener("change", (e) => { S.unread = /** @type {any} */ (e.target).value === "" ? null : Number(/** @type {any} */ (e.target).value); save(); recompute(); keepPlace(() => renderLab(), e.target); });
  $("#b-stat").addEventListener("change", async (e) => { S.stat = /** @type {any} */ (e.target).value; S.target = null; S.unread = null; save(); await keepPlace(refreshNow, e.target); });

  // merching: cards for the best listings, the full table underneath
  const clean = listings().filter((l) => (l.slots ?? l.stats?.slots) === S.maxSlots);
  const strict = strictMarket(m, { npc: Number(BASE.npc_price) || 0, scrolls: sc });   // a failed scroll is only resold where the market really lists that state
  const ranked = merchRank({ listings: freshOnly(listings(), ageMinutes()), scrolls: sc, market: strict, stat: S.stat, unit, destroy: S.destroy / 100, capital: S.capital || Infinity }).slice(0, 300);
  const rows = ranked.map((r) => {
    const c = m.cells.find((x) => x.s === r.s && x.g === r.g);
    const l = listings().find((x) => x.price === r.price && (x.slots ?? x.stats?.slots) === r.s && x.stats?.[S.stat] === r.g && (x.listed_at ?? null) === (r.listed_at ?? null)) || {};
    return { ...r, vsMedian: c?.median ? r.price / c.median : null, channel: l.channel ?? null, room: l.room ?? null, shop: l.shop ?? null, shop_title: l.shop_title ?? null, map_name: l.map_name ?? null, sig: l.sig ?? null, was: l.was ?? null, stats: l.stats ?? {}, slotsLeft: l.slots ?? l.stats?.slots ?? null };
  });
  // every stat this listing shows (accuracy, crit, slots, attack, magic attack...): a listing below its usual value is explained by these
  const STAT_NAMES = { slots: "Slots", watk: "W.ATK", matk: "M.ATK", luk: "LUK", dex: "DEX", str: "STR", int: "INT", acc: "ACC", avoid: "AVOID", critRate: "Crit rate", critDamage: "Crit DMG", wdef: "W.DEF", mdef: "M.DEF", speed: "Speed", jump: "Jump", req_level: "Req Lv" };
  const statLine = (r) => Object.keys(STAT_NAMES).filter((k) => Number.isFinite(r.stats?.[k]) && r.stats[k] !== 0).map((k) => `${STAT_NAMES[k]} ${(String(r.stats[k]))}`).join(" · ");
  const cardHtml = (r, i) => html`<article class="mcard" data-i="${i}">
      <header class="mcard__top"><b class="mcard__price">${meso(r.price)}</b><span class="mcard__profit ${r.profit >= 0 ? "pos" : "neg"}">${r.profit >= 0 ? "+" : ""}${meso(r.profit)} <small>(${pct(r.roi, 0)})</small></span></header>
      <div class="mcard__chips"><span class="stat-chip stat-chip--good"><small>${STAT_LABEL[S.stat] || S.stat}</small>${gLabel(r.g)}</span><span class="stat-chip"><small>slots</small>${r.s}</span><span class="badge badge--muted">${conditionOf({ slots: r.s, stats: { [S.stat]: r.g } }, clean, { stat: S.stat, maxSlots: S.maxSlots }).kind}</span>${r.vsMedian != null ? html`<span class="badge ${r.vsMedian < 0.5 ? "badge--warn" : "badge--muted"}" title="Price against the median of the same state">${Math.round(r.vsMedian * 100)}% of usual</span>` : ""}</div>
      <div class="mcard__stats small">${statLine(r) || html`<span class="muted">no stats saved for this listing</span>`}</div>
      <div class="mcard__plan"><img class="scroll-ico" src="/shared/assets/app-icons/sc-${r.firstTier || "lesser"}.png" alt="" width="20" height="20"><span>${r.firstScroll ? "First: " + (r.firstScroll) : r.action === "sell" ? "Sell as it is" : "—"}</span><span class="muted" title="The market takes 3% of every sale">→ sells for ~${meso(r.gross / 0.97)}, you receive ~${meso(r.gross)} after the 3% tax</span></div>
      <div class="mcard__math"><span>bought ${meso(r.price)}</span><span>+ scrolls ~${meso(r.spend)}</span><span>= in ${meso(r.price + r.spend)}</span><span>sale ~${meso(r.gross / 0.97)}</span><span>− 3% tax</span><span>= you get ~${meso(r.gross)}</span></div>
      <footer class="mcard__who"><span title="Seller's shop name">${r.shop ? "🏪 " + (r.shop) : html`<span class="muted">seller unknown (scan again)</span>`}</span>${r.shop_title ? html`<span class="muted mcard__title">“${r.shop_title}”</span>` : ""}<span class="muted">${r.channel != null ? "Ch " + r.channel : ""}${r.room != null ? " · Room " + r.room : ""}${r.map_name && !/^free market\s*<\d+>$/i.test(String(r.map_name).trim()) ? " · " + (r.map_name) : ""}${r.listed_at ? " · " + (ago(r.listed_at)) : ""}</span>
        <span class="mcard__acts"><button type="button" class="btn btn--sm" data-plan="${i}">Steps</button><button type="button" class="btn btn--sm btn--ghost" data-gone="${i}" title="Gone, sold or fake: remove it from the data for good">Unavailable</button></span></footer>
    </article>`;
  addTo(host, html`<div id="history-box"></div>`);
  renderHistory();
  addTo(host, html`<div id="compare-box"></div>`);
  renderCompare(++CMPTOKEN, target);
  addTo(host, tileView(`Merching ${DATA?.item?.name || ""}: which listings to buy`, html`${S.fee ? "" : html`<p class="small muted">Every sale pays the 3% meso tax of the market (trades, Free Market shops and NX stalls alike). The seller gets 97%; what you pay as a buyer is unchanged.</p>`}
      <div class="form-row"><label class="field"><span class="field__label">Listed within (min, 60 max)</span><input id="m-age" type="number" min="1" max="60" value="${ageMinutes()}" style="width:5rem" aria-label="Minutes"></label></div>
      <p class="small muted">Expected profit = what the best plan sells for (after fee) minus the price. Mark a listing “Unavailable” when it is gone: it stays out of every calculation, even if a later scan brings it back.</p>
      <div class="mcards">${rows.length ? rows.slice(0, 12).map(cardHtml) : html`<p class="empty">No listing from the last hour has a positive expected profit with these assumptions. Older listings are gone or sniped, so scan again for fresh ones (or lower the resale percentile).</p>`}</div><div id="merch-plan"></div>
      <details class="more"><summary>All ${rows.length} as a table</summary><div id="merch-table"></div></details>`,
    { sub: `${rows.length} listings with a positive expected profit${S.capital ? ` under ${meso(S.capital)}` : ""}.` }));
  const drawM = () => paint(tableView({ columns: [
    { key: "price", label: "Buy at", num: true, cell: (r) => meso(r.price) },
    { key: "vsMedian", label: "vs usual", num: true, cell: (r) => (r.vsMedian == null ? "—" : Math.round(r.vsMedian * 100) + "%") },
    { key: "state", label: "State", cell: (r) => stateLabel(r.s, r.g), value: (r) => r.s * 1000 + r.g },
    { key: "value", label: "Expected sale", num: true, cell: (r) => meso(r.value) }, { key: "profit", label: "Profit", num: true, cell: (r) => html`<b class=${r.profit >= 0 ? "pos" : "neg"}>${meso(r.profit)}</b>` },
    { key: "shop", label: "Seller", cell: (r) => r.shop || "—" }, { key: "channel", label: "Ch", num: true, cell: (r) => r.channel ?? "—" }, { key: "room", label: "Room", num: true, cell: (r) => r.room ?? "—" },
    { key: "listed_at", label: "Listed", cell: (r) => (r.listed_at ? ago(r.listed_at) : "—") },
  ], rows, sort: sorts.merch }), $("#merch-table"));
  drawM(); bindSort($("#merch-table"), sorts.merch, drawM);
  host.onclick = async (e) => {
    const plan = /** @type {any} */ (e.target).closest("[data-plan]"), gone = /** @type {any} */ (e.target).closest("[data-gone]");
    if (plan) { const r = rows[Number(plan.dataset.plan)]; if (r) { const tb = policyTable({ s: r.s, g: r.g, scrolls: sc, market: strict, unit, destroy: S.destroy / 100, price: r.price }); const nm = (s0, g0) => `${s0} slot${s0 === 1 ? "" : "s"} left, ${gLabel(g0)} ${STAT_LABEL[S.stat] || S.stat}`; fresh(tileView(`Plan for the ${meso(r.price)} listing`, planView({ summary: merchSummary(tb, { price: r.price, stat: nm }), tree: stepsView(tb, { state: nm }) }), { sub: `${(nm(r.s, r.g))}.` }), $("#merch-plan")); } }
    if (gone) { const r = rows[Number(gone.dataset.gone)]; if (r?.sig) { await hubPostJson("/api/listing-flags", { item_id: S.itemId, sig: r.sig, price: r.price, reason: "unavailable", detail: { shop: r.shop, channel: r.channel, room: r.room, state: stateLabel(r.s, r.g) } }); await refresh(); } }
  };
  $("#m-age").addEventListener("change", (e) => { S.ageValue = Math.max(1, Math.min(60, Number(/** @type {any} */ (e.target).value) || 60)); S.ageUnit = "min"; save(); keepPlace(() => renderLab(), e.target); });

  // every choice at one state, side by side: nothing is ruled out in advance
  addTo(host, tileView("Every option at one state", html`<p class="small muted">Pick slots left and the gain so far: the value of selling as it is and of each scroll once (then playing on the best way), from the market and scroll prices above. The best row is what the plan does.</p>
    <div class="filters"><label class="field"><span class="field__label">Slots left</span><input id="opt-s" type="number" min="0" max="12" value="${S.optS ?? S.maxSlots}"></label><label class="field"><span class="field__label">Gain so far</span><input id="opt-g" type="number" min="0" max="200" value="${S.optG ?? 0}"></label></div><div id="opt-out"></div>`));
  const drawOpt = () => {
    const s0 = Number($("#opt-s").value) || 0, g0 = Number($("#opt-g").value) || 0; S.optS = s0; S.optG = g0;
    const rows = optionTable({ s: s0, g: g0, scrolls: sc, market: strictMarket(m, { npc: Number(BASE.npc_price) || 0, scrolls: sc }), unit, destroy: S.destroy / 100 });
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
  mountVariantPanel($("#variants-out"), { itemId: S.itemId, target: Number(S.target) || null, scrolls: usable(SCROLLS || []), stats: [S.stat === "critDmg" ? "critDamage" : S.stat] });
  // background data, collapsed
  addTo(host, html`<section class="tile-surface" id="lab-filters"><header class="tile__head"><h2 class="tile__title">Market states and filters</h2><p class="tile__sub">Resale, risk, capital and which listings count as real, for every item below</p></header><div class="tile__body">${assumptionsHtml()}</div></section><details class="more tile-surface pad" open><summary>Market states (price of every slots × stat)</summary><div id="cells"></div></details><details class="more tile-surface pad" open><summary>Scrolls & rules for ${STAT_LABEL[S.stat] || S.stat}</summary><div id="sc-table"></div></details>`);
  bindAssumptions();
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
  return html`<p class="small muted">Known and fixed: ${S.maxSlots} upgrade slots when clean (from the item), 3% market tax on every sale, and each scroll's own destroy chance (Chaos: 50% on failure).</p>
    <div class="form-row">
    <label class="field"><span class="field__label" title="Used only where the market has no sold or listed data for a state: resale = this percentile of the listings in that state">Resale percentile (%)</span><input id="f-q" type="number" min="0" max="100" value="${S.sellQ}"></label>
    <label class="field"><span class="field__label" title="Realistic: a sale pays what the hub's sales show against the asked price (about ${Math.round(sellFactorFor(DATA?.item?.id, DATA?.item?.site_sub || DATA?.item?.category) * 100)}% for this item). Asked prices: value resales at the asks, as the old lab did.">Resale value basis</span><select id="f-basis"><option value="realistic" ?selected=${S.sellBasis !== "asks"}>Realistic sales</option><option value="asks" ?selected=${S.sellBasis === "asks"}>Asked prices</option></select></label>
    <label class="field"><span class="field__label" title="Use the 10% scroll first when that costs at most this share of the plan with the best average: a failed one is sold with one slot less. 0 = always the best average.">Try the 10% scroll first (% I accept to lose)</span><input id="f-risk" type="number" min="0" max="50" value="${S.riskTol ?? 5}"></label>
    <label class="field"><span class="field__label">Capital cap (meso, 0 = none)</span><input id="f-cap" type="number" min="0" step="100000" value="${S.capital}"></label>
    <label class="field"><span class="field__label" title="Below this share of the usual price for its state a listing is treated as a mistake or already gone.">Hide below (% of usual)</span><input id="f-low" type="number" min="0" max="100" value="${S.low}"></label>
    <label class="field"><span class="field__label">Hide above (% of usual)</span><input id="f-high" type="number" min="100" max="2000" value="${S.high}"></label></div>
    <p class="small muted">${CLEAN.removed.length ? `${CLEAN.removed.length} listing(s) hidden as mistakes: ${CLEAN.removed.slice(0, 4).map((x) => meso(x.price) + " vs usual " + meso(x.usual)).join(", ")}${CLEAN.removed.length > 4 ? ", …" : ""}.` : "No listing was hidden as a mistake."}</p>`;
}
function bindAssumptions() {
  const num = (id, key) => $(id).addEventListener("change", (e) => { S[key] = Number(/** @type {any} */ (e.target).value) || 0; save(); recompute(); keepPlace(() => renderLab(), e.target); });
  $("#f-basis").addEventListener("change", (e) => { S.sellBasis = /** @type {any} */ (e.target).value; save(); recompute(); keepPlace(() => renderLab(), e.target); });
  num("#f-q", "sellQ"); num("#f-risk", "riskTol"); num("#f-cap", "capital"); num("#f-low", "low"); num("#f-high", "high");
}
function renderScrollRules() {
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
  draw(); bindSort($("#sc-table"), sorts.scrolls, draw);
  $("#sc-table").addEventListener("change", (e) => { const i = /** @type {any} */ (e.target).closest(".sc-in-disabled"); if (!i) return; const o = (S.custom[i.dataset.id] = S.custom[i.dataset.id] || {}); o[i.dataset.f] = i.value === "" ? null : Number(i.value); save(); refresh(); });
}

// ---------- data tab ----------
function renderData() { /* where the data comes from is in the footer */ }

async function refresh() { return keepPlace(refreshNow); }
async function refreshNow() {
  await loadItem();
  renderChars(); await renderPicker(); renderLab(); renderData(); mountBar();
  status(`${DATA?.item?.name || "Item"}: ${listings().length} listings kept.`);
}
function mountBar() {
  // "Get new listings": every page of every listing of every item you have not hidden (hidden items and categories are left out), and
  // every scroll for those items, over the window picked above the items (default 24 h)
  mountSourceBar($("#source-bar"), { label: "Listings", source: { name: "cozy.markets", url: `https://cozy.markets/items/${S.itemId}` }, job: async () => ({ kind: "items-scan", params: { ids: await allShownIds(), names: [...MISSING_SCROLLS], window_seconds: (Number(S.scanHours) || 24) * 3600 } }),
    load: async () => { const d = await hub(`/api/listings?item_id=${S.itemId}`, { ttl: 0 }); return { capturedAt: d.scan?.captured_at, count: d.listings?.length, unit: "listings", window: d.scan?.window_label ? "listings of the last " + d.scan.window_label : "" }; }, getLabel: "Get new listings", onUpdated: () => refresh() });
}
function switchView(v) {
  document.querySelectorAll(".tab").forEach((t) => { const on = /** @type {any} */ (t).dataset.view === v; t.classList.toggle("is-active", on); t.setAttribute("aria-selected", String(on)); });
  document.querySelectorAll(".view").forEach((s) => s.classList.toggle("is-active", s.id === "view-" + v));
  try { history.replaceState(null, "", "#" + v); } catch { /* ignore */ }
}

async function main() {
  /** @type {any} */ (window).__appLoading = true;
  // the page order changed (settings first, then rules, item, routes): start once from the new order instead of an old saved one
  try { if (localStorage.getItem("scroll-lab.order") !== "2") { localStorage.removeItem("bento.scroll-lab.lab"); localStorage.setItem("scroll-lab.order", "2"); } } catch { /* private mode */ }
  await initShell({ appId: "scroll-lab", arrange: [{ at: "#view-lab", flatten: ["#chars-top", "#lab-settings", "#picker", "#lab"], block: ".tile-surface, #compare-box, #history-box" }],   /* one grid: every section of the page moves on its own */ liveInputs: true, defaultNav: "left", defaultShape: "soft", footer: { about: "Expected profit of buying, scrolling and reselling gear. Your data stays on your computer.", sources: [{ name: "cozy.markets", url: "https://cozy.markets/", used: "Listings and scroll prices", ageFrom: "cozy" }, { name: "Workbook", url: "#", used: "Scroll gains" }, { ...GAME_SOURCE, used: "Scroll success, destroy chance and stats; equip upgrade slots. " + GAME_SOURCE.used }] } });
  // first screen needs: knowledge, saved state, scroll facts, NPC shops and the scanned-item list; "seen used" counts load after it
  const load = startLoad({ label: "Starting Scroll Lab" });
  const jobs = [];
  const track = (what, p) => { const j = p.then((v) => { load.step("Read " + what + " (" + (++got) + " of " + jobs.length + " requests)", got, jobs.length); return v; }); jobs.push(j); return j; };
  let got = 0;
  const pKb = track("knowledge", fetch("/data/knowledge/sin.json", { cache: "no-store" }).then((r) => r.json()).catch(() => null));
  const pPrefs = track("saved settings", prefs.reconcile().catch(() => ({ source: "offline" })));
  const pFacts = track("scroll facts", fetch("/data/knowledge/scrolls.json", { cache: "no-store" }).then((r) => r.json()).catch(() => null));
  const pGame = track("game scrolls", hubGameScrolls().catch(() => null));
  const pShops = track("NPC shops", hub("/api/npc-shops", { ttl: 600000 }).catch(() => null));
  const pScanned = track("scanned items", hub("/api/scanned-items?limit=5000", { ttl: 0 }).then((r) => ({ ok: r })).catch((e) => ({ err: e })));
  const pUsed = fetch("/api/scroll-usage").then((r) => r.json()).catch(() => null);
  load.step("Asking the hub (0 of " + jobs.length + " requests)", 0, jobs.length);
  const [kb, savedPrefs, facts, game, shops, scanned] = await Promise.all([pKb, pPrefs, pFacts, pGame, pShops, pScanned]);
  if (kb) KB = kb;
  if (savedPrefs?.source === "hub" && savedPrefs.doc) Object.assign(S, savedPrefs.doc);   // the hub's copy was newer than this browser's
  if (facts?.scrolls) FACTS = Object.fromEntries(facts.scrolls.map((x) => [norm(x.name), x]));
  try { if (game) FACTS = gameScrollFacts(game, FACTS); } catch { /* hub without game data */ }
  loading.step("Reading scanned items", 0.5);
  if (shops) { NPCSHOPS = shops.shops || []; NPCSCROLL = npcPricesFor(NPCSHOPS, getCitizen()); }
  if (scanned.err) { load.fail(scanned.err); status("The hub is off: " + scanned.err.message); return; }
  ITEMMETA = scanned.ok.items.filter((i) => i.listing_count > 0); ITEMSCANNED = new Set(ITEMMETA.map((i) => i.id)); HOT = null;
  const q = new URLSearchParams(location.search);
  if (q.get("item")) S.itemId = Number(q.get("item"));
  if (q.get("stat")) S.stat = q.get("stat");
  $("#tabs")?.addEventListener("click", (e) => { const b = /** @type {any} */ (e.target).closest(".tab"); if (b) switchView(b.dataset.view); });
  bindPicker();
  loading.step("Working out the routes", 0.8);
  await refresh();
  const hash = (location.hash || "").slice(1);
  if (["lab", "data"].includes(hash)) switchView(hash);
  addMathPanel({ render: async () => { if (!CAL) { try { CAL = await hub("/api/market-calibration", { ttl: 600000 }); } catch { /* optional */ } } return labMath(CAL); } });
  setTimeout(() => loading.done(), 80);
  load.done();
  pUsed.then((u) => { if (!u?.scrolls) return; USED = Object.fromEntries(u.scrolls.map((x) => [norm(x.scroll.trim()), x.used])); try { renderScrollRules(); } catch { /* not drawn yet */ } });
}
main().catch((e) => { loading.done(); console.error(e); status("Error: " + e.message); });
