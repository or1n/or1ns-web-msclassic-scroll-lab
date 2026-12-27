// Scroll Lab page: characters, Hot, picker and scanning (split from main.mjs).
import { itemLink } from "/shared/js/item-link.mjs";
import "./sl-state.mjs";
import { scrollCalc, STALE } from "./scroll-api.mjs";
import { errorBanner } from "/shared/js/data-states.mjs";
import { loadNpcPrices, getCitizen, setCitizen, bindCitizenBox } from "/shared/js/citizen.mjs";
import { citizenBoxView } from "/shared/js/citizen-box.mjs";
import { hub, getNewData } from "/shared/js/hub.mjs";
import { EYE_OPEN_VIEW } from "/shared/js/bento.mjs";
import { meso, pct, ago, ageClass } from "/shared/js/bento.mjs";
import { MARKET_TAX } from "/shared/js/market-tax.mjs";
import { toast } from "/shared/js/feedback.mjs";
import { html, fresh, sty } from "/shared/js/view.mjs";
import { getGender, setGender, genderSelect } from "/shared/js/gender.mjs";
import { stepsView, merchSummary, planView } from "./steps.mjs";
import { pickItem, statsByName } from "./logic.mjs";
import { clearCompare } from "./sl-item.mjs";
import { scrollSet, usable, statsFor, STAT_LABEL } from "/shared/js/scrolls-catalog.mjs";
import { $, CAT, CATS, DATA, FACTS, HOT, HUBSCROLLS, ITEMMETA, KB, MISSING_SCROLLS, NPCSCROLL, S, SCROLLMKT, SLOT_OF, STAT_CHIPS, TIER_GLYPH, catTabs, ensureScrollMarket, fmtG, heroChips, iconOf, listings, loadCategory, loadItem, pickTile, resetMarket, save, scrollIdsFor, set_HOT, set_ITEMMETA, set_ITEMSCANNED, set_NPCSCROLL, status, visibleItems } from "./sl-state.mjs";
import { renderLab } from "./sl-item.mjs";
import { mountBar, refresh, renderData } from "./sl-start.mjs";

// ---------- Hot: the best ways to make mesos by scrolling, from every scanned item ----------
// Buying only from listings of the last hour (older ones are gone or sniped); prices come from every listing; a failed scroll
// is only resold at a price somebody really lists. Click a way to see exactly what to buy and what to do at every step.
let HOTINFO = { stale: 0, newest: null };
export let CAL = null, HOTFUNNEL = null, HOTHIDDEN = 0;
/** Can this character wear the item? Class (an item for "Any" class fits all) and level. */
const JOBWORD = { warrior: "warrior", mage: "mage", magician: "mage", bowman: "bowman", archer: "bowman", thief: "thief" };   // Mage is the class (Magician is its first job); Pirate is not out yet
export function canWear(item, c) {
  if (!item || !c) return true;
  const ij = String(item.job ?? "").toLowerCase(), cj = JOBWORD[String(c.job).toLowerCase()] || String(c.job).toLowerCase();
  const jobOk = !ij || ij === "any" || ij === "all" || ij.includes(cj) || cj === "any";
  const lvOk = item.level == null || !(Number(c.level) > 0) || Number(item.level) <= Number(c.level);
  return jobOk && lvOk;
}
const tierBar = () => html`<section class="tile-surface pad" id="tier-bar" data-title="Filters" data-sub="The item category and the kind of way to look at">${catTabs()}<div class="filters"><span class="seg" role="group" aria-label="Kind of way">${[["all", "All"], ["sure", "Sure"], ["steady", "Steady"], ["gamble", "Gamble"]].map(([k, l]) => html`<button type="button" class="seg__btn${(S.hotTier || "all") === k ? " is-active" : ""}" data-tier="${k}">${l}</button>`)}</span>
  <label class="field"><span class="field__label">Sort by</span><select id="hot-sort">${[["profit", "Most profit"], ["roi", "Best return on what you put in"], ["wins", "Wins most often"], ["trust", "Profit to trust"], ["cost", "Least to put in"]].map(([k, l]) => html`<option value="${k}" ?selected=${(S.hotSort || "profit") === k}>${l}</option>`)}</select></label></div></section>`;
// Your characters sit at the very top of the page. Citizenship and crafting levels belong to a character: the one marked
// "prices" sets the NPC scroll prices (its citizenship is the one the shared box shows and edits).
const mainChar = () => (S.chars || []).find((c) => c.main) || (S.chars || [])[0] || null;
const charsHtml = () => {
  const cs = S.chars || [], mc = mainChar();
  return html`<section class="tile-surface" id="chars-box" aria-labelledby="chars-h"><header class="tile__head"><h2 class="tile__title" id="chars-h">Your characters</h2><p class="tile__sub">Class, level, citizenship and crafting per character. Only gear the ticked characters can wear (their class or all classes, up to their level) is shown, scanned and used for ways; the character marked “prices” sets the NPC scroll prices.</p></header>
    <div class="tile__body">
    <div class="filters">${!cs.length ? html`<span class="muted small">No characters yet.</span>` : cs.map((c) => html`<span class="chip chip--char"><label><input type="checkbox" data-char-on="${c.id}" ?checked=${c.on}> <strong>${c.name}</strong> <span class="muted small">${c.job} Lv ${c.level}${c.citizen ? " · " + (c.citizen.town || "no town") + " · grade " + (c.citizen.grade ?? 0) + Object.entries(c.citizen.craft || {}).filter(([, v]) => v).map(([k, v]) => " · " + (k) + " " + (v)).join("") : ""}</span></label> <label class="small" title="Use this character's citizenship for NPC prices"><input type="radio" name="char-main" data-char-main="${c.id}" ?checked=${mc && mc.id === c.id}> prices</label> <button type="button" class="btn btn--ghost btn--sm" data-char-del="${c.id}" aria-label="Remove ${c.name}">×</button></span>`)}</div>
    <div class="filters"><label class="field"><span class="field__label">Name</span><input id="ch-name" maxlength="24" placeholder="Your character"></label>
      <label class="field"><span class="field__label">Class</span><select id="ch-job">${["Warrior", "Mage", "Bowman", "Thief"].map((j) => html`<option>${j}</option>`)}</select></label>
      <label class="field"><span class="field__label">Level</span><input id="ch-lv" type="number" min="1" max="200" value="50" ${sty("width:5rem")}></label>
      <button type="button" class="btn btn--sm btn--primary" id="ch-add">Add character</button>
      <label class="small" ${sty("display:inline-flex;gap:.4rem;align-items:center")}><input type="checkbox" id="ch-all" ?checked=${S.showAllWays}> Show ways I cannot wear too</label></div>
    <details class="citizen-details" open><summary>Citizenship and crafting levels${mc ? ": " + (mc.name) : " (add a character to keep them per character)"}</summary><div id="citizen-host">${citizenBoxView()}</div></details>
    ${HOTHIDDEN ? html`<p class="small muted">${HOTHIDDEN} way${HOTHIDDEN === 1 ? "" : "s"} hidden: no ticked character can wear that gear.</p>` : ""}</div></section>`;
};
export function renderChars() {
  let box = $("#chars-top");
  if (!box) { box = document.createElement("div"); box.id = "chars-top"; ($("#lab-settings") || $("#picker"))?.before(box); }
  fresh(charsHtml(), box);
  const ch = $("#citizen-host", box);
  if (ch) bindCitizenBox(ch, () => { const mc = mainChar(); if (mc) { mc.citizen = getCitizen(); save(); const sp = box.querySelector(`[data-char-main="${mc.id}"]`)?.closest(".chip")?.querySelector(".muted"); if (sp) sp.textContent = `${mc.job} Lv ${mc.level} · ${mc.citizen.town || "no town"} · grade ${mc.citizen.grade ?? 0}` + Object.entries(mc.citizen.craft || {}).filter(([, v]) => v).map(([k, v]) => ` · ${k} ${v}`).join(""); } loadNpcPrices().then((p) => { set_NPCSCROLL(p); refresh(); }).catch(() => {}); });
}
export const again = async () => { renderChars(); set_HOT(null); await renderPicker(); };   // the characters changed: work the ways out again from the data already read
document.addEventListener("click", (e) => {
  const tb = /** @type {any} */ (e.target).closest("[data-tier]"); if (tb) { S.hotTier = tb.dataset.tier; save(); again(); return; }
  const ce = /** @type {any} */ (e.target).closest("[data-cat-eye]"); if (ce) { const c = ce.dataset.catEye; S.hiddenCats = { ...(S.hiddenCats || {}) }; S.hiddenCats[c] ? delete S.hiddenCats[c] : (S.hiddenCats[c] = true); if (S.cat === c && S.hiddenCats[c]) S.cat = "Fav"; save(); renderPicker(); return; }
  if (/** @type {any} */ (e.target).closest("#ch-add")) { const name = $("#ch-name").value.trim() || "Character " + ((S.chars || []).length + 1); S.chars = [...(S.chars || []), { id: Math.random().toString(36).slice(2, 8), name, job: $("#ch-job").value, level: Number($("#ch-lv").value) || 1, on: true, main: !(S.chars || []).length, citizen: getCitizen() }]; save(); again(); return; }
  const d = /** @type {any} */ (e.target).closest("[data-char-del]"); if (d) { e.preventDefault(); const before = S.chars; S.chars = S.chars.filter((c) => c.id !== d.dataset.charDel); save(); again(); toast("Character removed.", { action: { label: "Undo", run: () => { S.chars = before; save(); again(); } } }); }
});
document.addEventListener("change", (e) => {
  const mm = /** @type {any} */ (e.target).closest?.("[data-char-main]"); if (mm) { for (const c of S.chars || []) c.main = c.id === mm.dataset.charMain; const mc = mainChar(); if (mc?.citizen) setCitizen(mc.citizen); else if (mc) mc.citizen = getCitizen(); save(); loadNpcPrices().then((p) => { set_NPCSCROLL(p); refresh(); }).catch(() => {}); renderChars(); refresh(); return; }
  const t = /** @type {any} */ (e.target).closest?.("[data-char-on]"); if (t) { const c = (S.chars || []).find((x) => x.id === t.dataset.charOn); if (c) { c.on = t.checked; save(); again(); } return; }
  if (/** @type {any} */ (e.target).id === "hot-sort") { S.hotSort = /** @type {any} */ (e.target).value; save(); again(); return; }
  if (/** @type {any} */ (e.target).id === "p-charonly") { S.charOnly = /** @type {any} */ (e.target).checked; save(); renderPicker(); return; }
  if (/** @type {any} */ (e.target).id === "ch-all") { S.showAllWays = /** @type {any} */ (e.target).checked; save(); again(); }
});   // CAL: what the hub measured from sales and scans (sold against asked, sales a day, how long listings last)
// How to look at the market: the words only; the windows and tests are on the hub (hub/formulas/scroll/hot.mjs).
const HOT_MODES = {
  outliers: { label: "Outliers (1 hour)", hint: "Listings from the last hour that pay a high percentage. They can lose: look at the odds." },
  steady: { label: "Steady (6 hours)", hint: "Listings from the last 6 hours that pay on every price list (6h, 24h, all) and win most of the time." },
  all: { label: "All (1 hour)", hint: "Everything that pays on average, best average profit first." },
};
let HOTPLAN = null;
/** Every scroll list the hub needs: per slot, per stat, the usable ones (the page owns the scroll catalog and your custom scrolls). */
const scrollsBySlot = () => Object.fromEntries(Object.values(SLOT_OF).map((slot) => [slot, Object.fromEntries(statsFor(slot).map((stat) => [stat, usable(scrollSet({ slot, stat, hubScrolls: HUBSCROLLS, kbRows: KB?.scrolls || [], custom: S.custom, facts: FACTS, market: SCROLLMKT, npc: NPCSCROLL }))]))]));
const hotBody = () => ({
  options: { fee: MARKET_TAX * 100, riskTol: Number(S.riskTol) || 0, sellQ: S.sellQ, low: S.low, high: S.high, capital: S.capital || 0, mode: S.hotMode || "steady", minP: S.minP ?? 70, minRoi: S.minRoi ?? 25, reactionMin: S.reactionMin ?? 30 },
  filter: { tier: S.hotTier || "all", sort: S.hotSort || "profit", gender: getGender(), hiddenCats: Object.keys(S.hiddenCats || {}).filter((k) => S.hiddenCats[k]), hidden: Object.keys(S.hidden || {}).filter((k) => S.hidden[k]).map(Number), chars: (S.chars || []).filter((c) => c.on).map((c) => ({ job: c.job, level: c.level })), showAll: !!S.showAllWays },
  scrollsBySlot: scrollsBySlot(), sellBasis: S.sellBasis,
});
/** The hub reads every scanned item, searches the ways and ranks them in one request (a newer request replaces this one). */
async function loadHot() {
  await ensureScrollMarket();
  try { CAL = await hub("/api/market-calibration", { ttl: 600000 }); } catch { CAL = null; }
  const r = await scrollCalc("hot", hotBody(), { key: "hot", delay: 150 });
  if (r === STALE) return null;
  HOTFUNNEL = r.funnel || null; HOTHIDDEN = r.hiddenByChars || 0; HOTINFO = r.info; HOTPLAN = r.plan;
  return r.ways;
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
  const want = [...new Set(names)].filter((x) => x && !(x in NORMAL));
  if (!want.length) return;
  try { const j = await hub("/api/item-stats?names=" + want.map(encodeURIComponent).join("|"), { ttl: 60000 }); Object.assign(NORMAL, statsByName(want, j.stats)); } catch { /* not remembered: asked again next time */ }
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
  <div class="hot-sum"><div class="hot-sum__b"><small>You put in</small><b>${meso(r.invested)}</b><span>buy ${meso(r.price)} + scrolls ~${meso(r.spend)}</span></div><div class="hot-sum__b"><small>You get back</small><b>${meso(r.gross)}</b><span>on average, after tax</span></div><div class="hot-sum__b hot-sum__b--profit"><small>Profit</small><b>${r.profit >= 0 ? "+" : ""}${meso(r.profit)}</b><span>${pct(r.roi, 0)} on what you put in</span></div></div>
  <div class="mcard__math muted"><span>🕒 listed ${ago(r.listing.listed_at)}</span><span>📍 ${whereOf(r.listing) || "place unknown"}</span><span>👤 ${r.listing.shop || "seller unknown"}${r.listing.shop_title ? ` · 🏪 “${(r.listing.shop_title)}”` : ""}</span></div></button>`;
let HOTOPEN = -1;
/** What to buy with the capital you set: the best risk-adjusted ways, spread out (no more than 40% in one). */
function hotPlan(ways) {
  if (!S.capital || !ways.length) return "";
  const plan = HOTPLAN;
  if (!plan) return "";
  if (!plan.picks.length) return html`<p class="small muted">With ${meso(S.capital)} no sure or steady way fits.</p>`;
  return html`<section class="tile-surface pad"><h3 class="hero__name">Plan for ${meso(S.capital)}</h3>
    <p class="small muted">Sure and steady ways only, best risk-adjusted first, never more than 40% in one. Ends are treated as independent.</p>
    <div class="stat-chips"><span class="stat-chip stat-chip--good"><small>put in</small>${meso(plan.put)}</span><span class="stat-chip stat-chip--good"><small>expected profit</small>+${meso(plan.ev)}</span><span class="stat-chip"><small>typical swing</small>± ${meso(plan.sd)}</span><span class="stat-chip"><small>every one wins</small>${pct(plan.pAllProfit, 0)}</span></div>
    <ol class="small">${plan.picks.map((p) => html`<li><b>${ways[p.way].item.name}</b> ${p.units > 1 ? "× " + p.units + " " : ""}at ${meso(ways[p.way].listing.price)} → ${meso(ways[p.way].stats.ev)} on average (${TIER_TEXT[ways[p.way].tier]?.[0] || ""}, wins ${pct(ways[p.way].stats.pProfit, 0)})</li>`)}</ol></section>`;
}
const stateName = (stat) => (s, g) => `${s} slot${s === 1 ? "" : "s"} left, ${fmtG(stat, g)} ${STAT_LABEL[stat] || stat}`;
function hotDetail(r) {
  const l = r.listing || {};
  return html`<section class="tile-surface pad hot-detail"><header class="hot-detail__top"><span class="hot-head">${iconOf(r.item, "pick-icon--big")}<h3 class="hero__name">${itemLink(r.item)}: ${STAT_LABEL[r.stat] || r.stat}</h3></span><span class="cluster"><button type="button" class="btn btn--sm" data-hot-lab="${HOT.indexOf(r)}" title="Open this item in the lab with this stat">Open in the lab</button><button type="button" class="btn btn--sm btn--ghost" data-hot-close>Close</button></span></header>
    ${planView({ buy: html`<p>The listing at <b>${meso(r.price)}</b>: ${stateName(r.stat)(r.s, r.g)}.<br><span class="muted">🕒 listed ${ago(l.listed_at)} · 📍 ${whereOf(l) || "place unknown"} · 👤 ${l.shop || "seller unknown"}${l.shop_title ? ` · 🏪 “${(l.shop_title)}”` : ""}</span></p>`, summary: merchSummary(r.table, { price: r.price, stat: stateName(r.stat), salesSeen: r.salesSeen }), tree: stepsView(r.table, { state: stateName(r.stat) }) })}</section>`;
}
async function renderHot() {
  HOTOPEN = -1;
  const host = $("#picker");
  keepSize(host, () => { fresh([tierBar(), html`<section class="tile-surface pad"><h2 class="hero__name">🔥 Hot: the best ways to make mesos by scrolling</h2><div class="pick-tools">${genderSelect("p-gender")}</div><p class="small muted">From every scanned item (${ITEMMETA.length}). Each way is one listing to buy, the scroll steps (or a plain resale), and what the result sells for. <b>Outliers</b>: listings of the last hour that pay a high percentage (they can lose: see the odds). <b>Steady</b>: listings of the last 6 hours that pay on the 6 hour, 24 hour and all-listing price lists, and win most of the time. Sure, Steady and Gamble say how often a way ends with a profit. An item is only sold in a state that 3+ listings really show, so a failed scroll is never counted at a made-up price. Click a way for the steps. Shoes, Hats, Capes and the like cannot be priced (the site does not show their stats) and are left out.</p><div class="cluster" role="group" aria-label="How to look at the market">${Object.entries(HOT_MODES).map(([k, m]) => html`<button type="button" class="seg__btn${(S.hotMode || "steady") === k ? " is-active" : ""}" data-hot-mode="${k}" aria-pressed="${(S.hotMode || "steady") === k}" title="${m.hint}">${m.label}</button>`)}<label class="field"><span class="field__label" title="A steady way must win at least this often">Wins at least (%)</span><input id="hot-minp" type="number" min="1" max="100" step="5" value="${S.minP ?? 70}"></label><label class="field"><span class="field__label" title="How long you need to get to the shop: used for the chance a listing is still there">Minutes to get there</span><input id="hot-react" type="number" min="0" max="240" step="5" value="${S.reactionMin ?? 30}"></label><label class="field"><span class="field__label" title="An outlier must pay at least this percentage of what you put in">Outlier at least (% profit)</span><input id="hot-minroi" type="number" min="1" max="1000" step="5" value="${S.minRoi ?? 25}"></label></div><p class="small muted" id="hot-hint">${(HOT_MODES[S.hotMode || "steady"] || HOT_MODES.all).hint}</p><div id="hot-detail"></div><div id="hot-plan"></div><div id="hot-body"><p class="empty" id="hot-msg">Working out the ways…</p></div></section>`], host); });
  if (!HOT) { try { const got = await loadHot(); if (got === null) return; set_HOT(got); } catch (err) { const b = $("#hot-body"); if (b) fresh(errorBanner({ message: "The hub could not search the ways", error: err, onRetry: () => renderHot() }), b); return; } }
  await loadNormal((HOT || []).map((w) => w.item.name));
  const body = $("#hot-body"); if (!body || S.cat !== "Hot") return;
  const plan = $("#hot-plan"); if (plan) fresh(hotPlan(HOT || []), plan);
  fresh(HOT?.length ? html`<div class="mcards">${HOT.map(hotCard)}</div><p class="small muted">${HOT.length} way${HOT.length === 1 ? "" : "s"} found${HOT.length < 20 ? ": that is all the data supports right now." : "."}</p>`
    : HOTFUNNEL && HOTFUNNEL.listings ? html`<p class="empty">Nothing passes every test. Of ${HOTFUNNEL.listings} listings checked (${(HOT_MODES[S.hotMode || "steady"] || HOT_MODES.all).label}): ${HOTFUNNEL.pay} pay on average, ${HOTFUNNEL.wins} of those win often enough, ${HOTFUNNEL.trusted} still pay on every price list including "sales pay less than the asks", ${HOTFUNNEL.there} are probably still there. Loosen "Wins at least", or scan again for fresh listings.</p>`
    : html`<p class="empty">No way right now: ${HOTINFO.fresh ? `${HOTINFO.fresh} listings from the last hour were checked and none makes a profit once failed scrolls are resold only at really listed prices` : `none of your scanned listings was posted in the last hour${HOTINFO.newest ? ` (the newest one is ${(ago(HOTINFO.newest))})` : ""}`}${HOTINFO.stale ? `; ${HOTINFO.stale} way${HOTINFO.stale === 1 ? "" : "s"} would exist from older listings, but those are gone or sniped by now` : ""}. Scan the items again (“Get new listings” above, or pick a category and scan it) and come back.</p>`, body);
}

export async function renderPicker() {
  if (S.cat === "Hot") return renderHot();
  if (S.cat === "Fav") await Promise.all(CATS.map(loadCategory)); else await loadCategory(S.cat);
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
    <div class="picker" role=${shown.length ? "listbox" : "presentation"} aria-label=${shown.length ? "Items" : ""}>${shown.length ? shown.map((i) => pickTile(i, false)) : html`<p class="empty">Nothing to show with these filters.</p>`}</div>
    ${hidden.length ? html`<details class="hidden-box"><summary>${EYE_OPEN_VIEW} Hidden in ${S.cat} (${hidden.length}): click the eye to show again</summary><div class="picker">${hidden.map((i) => pickTile(i, true))}</div></details>` : ""}
    ${cur ? html`<section class="hero tile-surface"><div class="hero__icon">${iconOf(cur, "pick-icon--big")}</div>
      <div class="hero__main"><p class="hero__eyebrow">${DATA?.item?.site_sub || S.cat}${cur.level != null ? " · Lv " + (cur.level) : ""}${cur.job ? " · " + (cur.job) : ""}</p><h2 class="hero__name">${cur.name}</h2><div class="stat-chips">${STAT_CHIPS.some(([k]) => cur.stats?.[k]?.value != null) ? heroChips(cur) : html`<span class="small muted">Stats not read yet.</span>`}</div></div>
      <div class="hero__price"><div class="kpi"><b>${cur.usual != null ? meso(cur.usual) : "—"}</b><small>usual price</small></div><div class="kpi"><b>${listings().length}</b><small>listings kept</small></div><div class="kpi">${DATA?.scan ? html`<span class="age ${ageClass(DATA.scan.captured_at, 6, 48)}">read ${ago(DATA.scan.captured_at)}</span>` : html`<span class="age stale">no scan yet</span>`}<small>${DATA?.scan?.window_label ? "listings of the last " + (DATA.scan.window_label) : ""}</small></div></div></section>` : ""}`, $("#picker")); });
}

let pickerBound = false;
export function bindPicker() {
  if (pickerBound) return; pickerBound = true;
  const root = $("#picker");
  root.addEventListener("change", async (e) => {
    const id = /** @type {any} */ (e.target).id;
    if (id !== "hot-minp" && id !== "hot-minroi" && id !== "hot-react") return;
    const v = Number(/** @type {any} */ (e.target).value); if (!(v > 0)) return;
    if (id === "hot-minp") S.minP = v; else if (id === "hot-react") S.reactionMin = v; else S.minRoi = v;
    save(); set_HOT(null); await renderHot();
  });
  root.addEventListener("click", async (e) => {
    const cat = /** @type {any} */ (e.target).closest("[data-cat]"), fav = /** @type {any} */ (e.target).closest("[data-fav]"), eye = /** @type {any} */ (e.target).closest("[data-eye]"), pick = /** @type {any} */ (e.target).closest(".pick");
    const hot = /** @type {any} */ (e.target).closest("[data-hot]"), hotLab = /** @type {any} */ (e.target).closest("[data-hot-lab]"), hotMode = /** @type {any} */ (e.target).closest("[data-hot-mode]");
    if (hotMode) { S.hotMode = hotMode.dataset.hotMode; save(); set_HOT(null); await renderHot(); return; }
    if (/** @type {any} */ (e.target).closest("[data-hot-close]")) { HOTOPEN = -1; fresh("", $("#hot-detail")); $("#hot-body")?.querySelectorAll(".hot-card.is-on").forEach((x) => x.classList.remove("is-on")); return; }
    if (hotLab && HOT) { const r = HOT[Number(hotLab.dataset.hotLab)]; if (r) { S.cat = r.item.category; pickItem(S, r.item.id); S.stat = r.stat; S.target = r.bestEnd ? r.bestEnd.g : null; S.unread = null; save(); await refresh(); $("#lab")?.scrollIntoView({ behavior: "smooth" }); } return; }
    if (hot && HOT) {
      HOTOPEN = Number(hot.dataset.hot); const r = HOT[HOTOPEN];
      // everything below the way is about THIS item and stat: its market, route, merching and scroll rules
      pickItem(S, r.item.id); S.stat = r.stat; S.target = r.bestEnd ? r.bestEnd.g : null; save();
      if (!(await loadItem())) return; renderLab(); renderData(); mountBar();
      fresh(hotDetail(r), $("#hot-detail")); $("#hot-body").querySelectorAll(".hot-card").forEach((x, i) => x.classList.toggle("is-on", i === HOTOPEN)); $("#hot-detail").scrollIntoView({ behavior: "smooth", block: "start" }); return; }
    if (cat) { S.cat = cat.dataset.cat; save(); await renderPicker(); return; }
    if (fav) { const id = fav.dataset.fav; S.favs[id] ? delete S.favs[id] : (S.favs[id] = true); save(); await renderPicker(); return; }
    if (eye) { const id = eye.dataset.eye; S.hidden[id] ? delete S.hidden[id] : (S.hidden[id] = true); save(); await renderPicker(); return; }
    if (pick) { pickItem(S, pick.dataset.id); save(); await refresh(); return; }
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
    if (S.cat === "Hot") set_HOT(null);   // a filter changed: the ways are searched again
    save(); await renderPicker();
  });
}
// every item not hidden (hidden items and hidden categories stay out) and every scroll for those categories
export async function allShownIds() {
  const ids = [];
  const cats = CATS.filter((c) => !S.hiddenCats?.[c]);
  await Promise.all(cats.map(loadCategory));
  for (const c of cats) { ids.push(...visibleItems(c).shown.map((i) => i.id), ...scrollIdsFor(c)); }
  return [...new Set(ids)];   // the extension finds the site id of any item the hub numbered itself
}
let scanning = false;
export async function scan(ids, what, extra = {}) {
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
    resetMarket(); clearCompare(); await refreshScanned(); await refresh();
    // the redraw replaces the message line: show the last result again, so "Scan N variants" never looks like it did nothing
    const m2 = $("#scan-msg"); if (m2) m2.textContent = LAST_SCAN;
  } catch (err) { LAST_SCAN = err.message; say(err.message); } finally { scanning = false; }
}
let LAST_SCAN = "";
async function refreshScanned() { try { set_ITEMMETA((await hub("/api/scanned-items?limit=5000", { ttl: 0 })).items.filter((i) => i.listing_count > 0)); set_ITEMSCANNED(new Set(ITEMMETA.map((i) => i.id))); set_HOT(null); } catch { /* optional */ } }

export const set_CAL = (v) => { CAL = v; };
