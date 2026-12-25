
import { loadForecast } from "/shared/js/forecast.mjs";
import { makeSeq, slotsFor, cachedRead } from "./logic.mjs";
import { scrollCalc, STALE } from "./scroll-api.mjs";
import { hub, hubAll, hubPost } from "/shared/js/hub.mjs";
import { eyeView } from "/shared/js/bento.mjs";
import { html, nothing, render } from "/shared/js/view.mjs";
import { itemIcon } from "/shared/js/item-icon.mjs";
import { scrollMarket } from "/shared/js/scroll-market.mjs";
import { genderOf, genderOk } from "/shared/js/gender.mjs";
import { appPrefs } from "/shared/js/app-prefs.mjs";
import { scrollSet, usable, statsFor, norm, FAMILY } from "/shared/js/scrolls-catalog.mjs";
import { CAL, canWear, set_CAL } from "./sl-hot.mjs";
import { refresh } from "./sl-start.mjs";

export let FC = null;   // the look-alike forecast for this item (hub /api/forecast)
export const hubPostJson = (p, b) => hubPost(p, b);
// static blocks added after what is already in a host (never redrawn; their own listeners stay)
export const addTo = (host, t) => { const f = document.createDocumentFragment(); render(t, f); host.append(f); };
export const addFirst = (host, t) => { const f = document.createDocumentFragment(); render(t, f); host.prepend(f); };
const FAMILY_OF = (slot, stat) => FAMILY[slot]?.[stat];

/** @param {string} s @param {ParentNode} [r] @returns {any} */
export const $ = (s, r = document) => r.querySelector(s);
const KEY = "scroll-lab.v2";
export const S = Object.assign({
  itemId: 699, cat: "Claw", stat: null, sellBasis: "realistic", maxSlots: 7, sellQ: 25, fee: 3, destroy: 0, capital: 0, low: 50, high: 300, ageValue: 0, ageUnit: "min",
  hotMode: "steady", minP: 70, minRoi: 25, hidden: {}, favs: {}, showCosmetic: false, sort: "level", job: "all", lvMin: 30, lvMax: 60, target: null, custom: {},
}, (() => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } })());
S.fee = 3; S.destroy = 0; if (S.riskTol === undefined) S.riskTol = 5;   // the market takes 3% of every sale (set it yourself to change it)
export const prefs = appPrefs({ app: "scroll-lab", onStatus: (_s, t) => { try { status(t); } catch { /* page not ready */ } }, readLocal: () => { try { return JSON.parse(localStorage.getItem(KEY)); } catch { return null; } }, writeLocal: (d) => { try { localStorage.setItem(KEY, JSON.stringify(d)); } catch { /* storage blocked */ } } });
addEventListener("pagehide", () => { prefs.flush(); });
export const save = () => {
  try { localStorage.setItem(KEY, JSON.stringify(S)); } catch { /* storage blocked */ }
  prefs.save(S);   // hub copy per profile, 700 ms after the last change
};
export const sorts = { routes: { key: "target", dir: 1 }, gaps: { key: "gap", dir: -1 }, merch: { key: "profit", dir: -1 }, cells: { key: "s", dir: 1 }, ladder: { key: "target", dir: 1 }, scrolls: { key: "label", dir: 1 } };
export const status = (t) => { $("#status").textContent = t; };
export const CATS = ["Claw", "Dagger", "Bow", "Crossbow", "Spear", "Polearm", "One-Handed Sword", "One-Handed Axe", "One-Handed Blunt Weapon", "Two-Handed Sword", "Two-Handed Axe", "Two-Handed Blunt Weapon", "Wand", "Staff", "Gloves", "Earring", "Cape", "Hat", "Top", "Bottom", "Overall", "Shoes", "Shield"];
export const SLOT_OF = { Dagger: "dagger", Bow: "bow", Crossbow: "crossbow", Spear: "spear", Polearm: "polearm", "One-Handed Sword": "ohsword", "One-Handed Axe": "ohaxe", "One-Handed Blunt Weapon": "ohblunt", "Two-Handed Sword": "thsword", "Two-Handed Axe": "thaxe", "Two-Handed Blunt Weapon": "thblunt", Wand: "wand", Staff: "staff", Shield: "shield", Claw: "claw", Gloves: "gloves", Earring: "earring", Cape: "cape", Hat: "hat", Top: "top", Bottom: "bottom", Overall: "overall", Shoes: "shoes" };
export const CAT = {};                       // category -> items from the hub
let BASE = {};   // the open item's own stats (slots, base values) from the hub
export let SCROLLMKT = null;   // what each scroll costs now and whether anybody lists it (last 24 h listings)
let CALWAIT = false;
export let USED = {}, NPCSCROLL = {}, FACTS = {}, KB = null, DATA = null, SCROLLS = [], HUBSCROLLS = [], ITEMSCANNED = new Set(), ITEMMETA = [], HOT = null, CLEAN = { kept: [], removed: [] };

// ---------- data ----------
export const slotOf = () => SLOT_OF[DATA?.item?.site_sub] || SLOT_OF[S.cat] || "claw";
const cosmetic = (i) => /^cash/i.test(i.stats?.category_meowdb?.raw || "") || i.stats?.slots?.value === 0 || (i.job == null && i.level == null && !Object.keys(i.stats || {}).length);   // no slots, or never in a wearable equip list (cash cosmetics)              // no upgrade slots = cosmetic (e.g. cash gloves): cannot be scrolled
// E6: both draw through the shared itemIcon(); the size follows the class (36 list, 96 big, 32 hot card).
const sizeOf = (cls) => (cls.includes("big") ? 96 : cls.includes("hot-icon") ? 32 : 36);
export const iconView = (i, cls = "") => itemIcon(i, { size: sizeOf(cls), cls: `pick-icon ${cls}`.trim(), eager: cls.includes("big") });
export const toned = (v, text) => html`<span class=${v >= 0 ? "pos" : "neg"}>${text}</span>`;
export const iconOf = (i, cls = "") => itemIcon(i, { size: sizeOf(cls), cls: `pick-icon ${cls}`.trim(), eager: cls.includes("hot-icon") || cls.includes("big") });

// market reads use ttl 0: the module variables are the only cache, and resetMarket() empties them after every scan
export async function ensureScrollMarket() { if (!HUBSCROLLS.length) { try { HUBSCROLLS = (await hub("/api/items?category=Scrolls&limit=500&fields=id,name,usual", { ttl: 0 })).items; } catch { /* optional */ } } if (!SCROLLMKT) { try { SCROLLMKT = await scrollMarket(HUBSCROLLS, { ttl: 0 }); } catch { SCROLLMKT = null; } } }
export const loadCategory = (cat) => cachedRead(CAT, cat, async () => (await hubAll(`/api/equip?category=${encodeURIComponent(cat)}`, { ttl: 0 })).items, []);
/** New scan or changed listings: scroll prices and item lists are read again. */
export function resetMarket() { HUBSCROLLS = []; SCROLLMKT = null; for (const k of Object.keys(CAT)) delete CAT[k]; }

const itemRuns = makeSeq();
export let LOADS = 0, LOADERR = null;
/** Reads the open item. false: another item was opened meanwhile, so draw nothing. A failure is kept in LOADERR (the lab shows it). */
export async function loadItem() {
  const run = itemRuns.next(), id = Number(S.itemId);
  status("Loading listings…");
  try {
    const ok = await readItem(id, () => itemRuns.isCurrent(run));
    if (ok) { LOADERR = null; LOADS++; }
    return ok;
  } catch (e) {
    if (!itemRuns.isCurrent(run)) return false;
    DATA = null; FC = null; LAB = null; CLEAN = { kept: [], removed: [] }; UNREAD = 0; LOADERR = e; status(String(e.message || e));
    return true;
  }
}
async function readItem(id, current) {
  const data = await hub(`/api/listings?item_id=${id}`, { ttl: 0 });
  if (!current()) return false;
  const forecast = loadForecast({ ids: [id] }).then((m) => m.get(id) || null);
  // the hub keys item data by a simplified name (hyphens and case dropped), so take the one entry that came back
  const stats1 = hub(`/api/item-stats?names=${encodeURIComponent(data.item.name)}`, { ttl: 20000 }).then((st) => st.stats?.[data.item.name] || Object.values(st.stats || {})[0] || {}).catch(() => ({}));
  // upgrade slots of a clean copy: the game client knows them exactly
  const game = data.item?.game_id ? hub(`/api/game/items/${Number(data.item.game_id)}`, { ttl: 600000 }).catch(() => null) : null;
  const [fc, o, g] = await Promise.all([forecast, stats1, game, ensureScrollMarket()]);
  if (!current()) return false;
  DATA = data; FC = fc;
  // not needed for the first screen: the lab values at asks until the calibration arrives, then redraws once
  if (!CAL && !CALWAIT) {
    CALWAIT = true; status("Loading market calibration…");
    hub("/api/market-calibration", { ttl: 600000 }).then((c) => { set_CAL(c); return refresh(); }).catch(() => { /* the lab then values at asks */ }).finally(() => { CALWAIT = false; });
  }
  const slot = slotOf();
  const stats = statsFor(slot);
  if (!S.stat || !stats.includes(S.stat)) S.stat = (KB?.scroll_stats?.[slot] || [])[0] || stats[0] || "watk";
  BASE = Object.fromEntries(Object.entries(o).map(([k, x]) => [k, x?.value]));
  S.maxSlots = slotsFor(g?.slots, BASE.slots);
  if (Number(g?.slots) > 0) BASE.slots = g.slots;
  SCROLLS = scrollSet({ slot, stat: S.stat, hubScrolls: HUBSCROLLS, kbRows: KB?.scrolls || [], custom: S.custom, facts: FACTS, market: SCROLLMKT, npc: NPCSCROLL });
  try { if (!(await recompute())) return current(); } catch (e) { if (!current()) return false; LAB = null; CLEAN = { kept: [], removed: [] }; status(String(e.message || e)); }
  return current();
}
// cozy.markets shows a listing's stats only for some items (Claw, Gloves, Earring); for Shoes, Hats, Capes... a listing has its slots but no stat.
// When NO listing of this item shows the chosen stat, every listing with known slots counts as the item's base value (or the value you set):
// pessimistic, never invented, and it is what makes the scroll route possible for those items.
export let UNREAD = 0;
export const baseOfStat = () => (S.unread != null && S.unread !== "" ? Number(S.unread) : Number(BASE[S.stat]) || 0);
/** What the hub worked out for the open item (ROADMAP B9): clean listings, market cells, route, ladder and merching rows. */
export let LAB = null;
export const labSettings = () => ({ stat: S.stat, maxSlots: S.maxSlots, sellQ: S.sellQ, fee: S.fee, low: S.low, high: S.high, destroy: S.destroy, riskTol: Number(S.riskTol) || 0, capital: S.capital || 0, ageMinutes: ageMinutes(), base: baseOfStat(), target: S.target ?? null, sellBasis: S.sellBasis });
export const labBody = (extra = {}) => ({ itemId: S.itemId, settings: labSettings(), scrolls: active(), ...extra });
/** One request to the hub per change; a newer one replaces the one in flight (its answer is dropped). */
export async function recompute() {
  const r = await scrollCalc("lab", labBody(), { delay: 120 });
  if (r === STALE) return false;
  LAB = r; UNREAD = r.unread; CLEAN = { kept: r.kept, removed: r.removed };
  return true;
}
export const listings = () => CLEAN.kept;
export const unitOf = () => 1;   // every stat counts in whole points (a crit scroll adds +1, +2 ... percent points)
export const fmtG = (stat, g) => "+" + g + (stat === "critRate" || stat === "critDmg" ? "%" : "");
/** What a sale pays as a share of the asked price (measured by the hub from real sales): the item's own, else its category's, else the market's. 1 when you chose to value at asks. */
export const sellFactorFor = (id, cat) => { if (S.sellBasis === "asks" || !CAL) return 1; const own = CAL.items?.[id]; return own?.factor ?? CAL.priors?.[cat] ?? CAL.priors?._all ?? 1; };
export const active = () => usable(SCROLLS).map((x) => ({ ...x }));
export const gLabel = (g) => fmtG(S.stat, g);
export const stateLabel = (s, g) => `${s} slot${s === 1 ? "" : "s"} · ${gLabel(g)}`;
// Merching only looks at listings of the last hour (older ones are gone or sniped); you may narrow it, never widen it. Older listings still set prices.
export const ageMinutes = () => Math.max(1, Math.min(60, S.ageValue ? S.ageValue * (S.ageUnit === "h" ? 60 : 1) : 60));

// Only the scrolls that matter for a slot (its stats, the chosen stat first), not every family: stat scrolls (DEX, LUK, crit...) come before filler like Accuracy.
// scroll names the hub has not seen yet: a scan sends them by name and the extension finds them with the site search
export const MISSING_SCROLLS = new Set();
export function scrollIdsFor(cat) {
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
export function visibleItems(cat) {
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
export const unavailable = (i) => i.usual == null && !(i.listings > 0);
export const pickTile = (i, hiddenSection) => html`<div class="pick-wrap"><button type="button" role="option" class="pick${i.id === S.itemId ? " is-on" : ""}${ITEMSCANNED.has(i.id) ? "" : " is-dim"}${unavailable(i) ? " is-unavailable" : ""}" data-id="${i.id}" aria-selected="${i.id === S.itemId}" title="${i.name}${i.level != null ? " · Lv" + i.level : ""}${i.job ? " · " + (i.job) : ""}${ITEMSCANNED.has(i.id) ? "" : " · no scan yet"}">${iconOf(i)}<span class="pick__name">${i.name}</span><small class="pick__meta">${unavailable(i) ? "Not available" : (i.level != null ? "Lv" + i.level : "") + (i.job ? " · " + (i.job) : "")}</small></button>
  <button type="button" class="pick-act pick-fav${S.favs[i.id] ? " is-on" : ""}" data-fav="${i.id}" title="${S.favs[i.id] ? "Remove from favourites" : "Favourite: shows first"}" aria-pressed="${!!S.favs[i.id]}">★</button>
  ${eyeView({ hidden: !!hiddenSection, label: i.name, data: { eye: String(i.id) }, size: "sm", overlay: true, hideTitle: "Hide this item", showTitle: "Show this item again" })}</div>`;
export const STAT_CHIPS = [["watk", "W.ATK", "good"], ["luk", "LUK", "good"], ["dex", "DEX", "good"], ["str", "STR", ""], ["int", "INT", ""], ["wdef", "W.DEF", ""], ["mdef", "M.DEF", ""], ["critDamage", "CRIT DMG", "good"], ["critRate", "CRIT RATE", "good"], ["acc", "ACC", ""], ["avoid", "AVOID", ""], ["slots", "SLOTS", ""], ["req_level", "REQ LV", ""]];
export const heroChips = (it) => STAT_CHIPS.map(([k, label, tone]) => {
  const v = it.stats?.[k]?.value; if (v == null) return "";
  // A dropped copy rolls each stat within 10% of the listed value, rounded outward (henesys.gg): that is the clean range.
  const rolls = ["watk", "luk", "dex", "str", "int", "wdef", "mdef", "acc", "avoid", "critDamage", "critRate"].includes(k) && v > 0;
  const lo = rolls ? Math.floor(v * 0.9) : null, hi = rolls ? Math.ceil(v * 1.1) : null;
  return html`<span class="stat-chip${tone ? " stat-chip--" + tone : ""}" title="${rolls ? "Clean range " + lo + "–" + hi + " (a dropped copy rolls within 10%)" : ""}"><small>${label}</small>${v}${rolls && hi > lo ? html`<em> ${lo}–${hi}</em>` : ""}</span>`;
});

export const TIER_GLYPH = { lesser: "🟢", intermediate: "🟡", greater: "🟠", chaos: "🔥" };
export const catTabs = () => { const hc = S.hiddenCats || {}; const shown = CATS.filter((c) => !hc[c]), gone = CATS.filter((c) => hc[c]);
  return html`<div class="cat-tabs" role="group" aria-label="Item category"><button type="button" class="cat-tab cat-tab--fav${S.cat === "Fav" ? " is-on" : ""}" data-cat="Fav" aria-pressed="${S.cat === "Fav"}" title="Your favourites from every category">★ Favourites</button><button type="button" class="cat-tab cat-tab--hot${S.cat === "Hot" ? " is-on" : ""}" data-cat="Hot" aria-pressed="${S.cat === "Hot"}" title="The best ways to make mesos by scrolling, from all scanned data">🔥 Hot</button>${shown.map((c) => html`<span class="cat-wrap"><button type="button" class="cat-tab${c === S.cat ? " is-on" : ""}" data-cat="${c}" aria-pressed="${c === S.cat}">${c}</button><button type="button" class="cat-eye" data-cat-eye="${c}" title="Hide the ${c} category (you can show it again below)" aria-label="Hide ${c}">👁</button></span>`)}</div>${gone.length ? html`<div class="cat-hidden small muted">Hidden: ${gone.map((c) => html`<button type="button" class="cat-eye cat-eye--off" data-cat-eye="${c}" title="Show the ${c} category again" aria-label="Show ${c}">🚫 ${c}</button>`)}</div>` : ""}`; };

export const set_NPCSCROLL = (v) => { NPCSCROLL = v; };
export const set_ITEMSCANNED = (v) => { ITEMSCANNED = v; };
export const set_ITEMMETA = (v) => { ITEMMETA = v; };
export const set_HOT = (v) => { HOT = v; };
export const set_USED = (v) => { USED = v; };
export const set_FACTS = (v) => { FACTS = v; };
export const set_KB = (v) => { KB = v; };
