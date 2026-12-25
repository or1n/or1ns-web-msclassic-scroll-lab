// Scroll Lab page: data tab, refresh and start (split from main.mjs).
import "./sl-item.mjs";
import { keepPlace } from "/shared/js/keep-place.mjs";
import { initShell, loading } from "/shared/js/shell.mjs";
import { startLoad } from "/shared/js/loader.mjs";
import { loadNpcPrices } from "/shared/js/citizen.mjs";
import { mountSourceBar } from "/shared/js/source-bar.mjs";
import { hub, hubGameScrolls, GAME_SOURCE } from "/shared/js/hub.mjs";
import { cached } from "/shared/js/data-cache.mjs";
import { draw } from "/shared/js/view.mjs";
import { errorBanner } from "/shared/js/data-states.mjs";
import { addMathPanel, mathPanelView } from "/shared/js/math-logic.mjs";
import { norm, gameScrollFacts } from "/shared/js/scrolls-catalog.mjs";
import { $, DATA, FACTS, ITEMMETA, MISSING_SCROLLS, S, listings, loadItem, prefs, resetMarket, set_FACTS, set_HOT, set_ITEMMETA, set_ITEMSCANNED, set_KB, set_NPCSCROLL, set_USED, status } from "./sl-state.mjs";
import { allShownIds, bindPicker, renderChars, renderPicker } from "./sl-hot.mjs";
import { clearCompare, renderLab, renderScrollRules } from "./sl-item.mjs";

// ---------- data tab ----------
export function renderData() { /* where the data comes from is in the footer */ }

export async function refresh() { return keepPlace(refreshNow); }
export async function refreshNow() {
  clearCompare();
  if (!(await loadItem())) return;
  renderChars(); await renderPicker(); renderLab(); renderData(); mountBar();
  status(`${DATA?.item?.name || "Item"}: ${listings().length} listings kept.`);
}
let BAR = null;
/** Mounted once (a running scan keeps its busy state); later calls only redraw it for the open item. */
export function mountBar() {
  if (BAR) { BAR.refresh(); return; }
  // "Get new listings": every page of every listing of every item you have not hidden (hidden items and categories are left out), and
  // every scroll for those items, over the window picked above the items (default 24 h)
  BAR = mountSourceBar($("#source-bar"), { label: "Listings", source: { name: "cozy.markets", get url() { return `https://cozy.markets/items/${S.itemId}`; } }, job: async () => ({ kind: "items-scan", params: { ids: await allShownIds(), names: [...MISSING_SCROLLS], window_seconds: (Number(S.scanHours) || 24) * 3600 } }),
    load: async () => { const d = await hub(`/api/listings?item_id=${S.itemId}`, { ttl: 0 }); return { capturedAt: d.scan?.captured_at, count: d.listings?.length, unit: "listings", window: d.scan?.window_label ? "listings of the last " + d.scan.window_label : "" }; }, getLabel: "Get new listings", onUpdated: () => { resetMarket(); return refresh(); } });
}
function switchView(v) {
  document.querySelectorAll(".tab").forEach((t) => { const on = /** @type {any} */ (t).dataset.view === v; t.classList.toggle("is-active", on); t.setAttribute("aria-selected", String(on)); });
  document.querySelectorAll(".view").forEach((s) => s.classList.toggle("is-active", s.id === "view-" + v));
  try { history.replaceState(null, "", "#" + v); } catch { /* ignore */ }
}

export async function main() {
  /** @type {any} */ (window).__appLoading = true;
  // the page order changed (settings first, then rules, item, routes): start once from the new order instead of an old saved one
  try { if (localStorage.getItem("scroll-lab.order") !== "2") { localStorage.removeItem("bento.scroll-lab.lab"); localStorage.setItem("scroll-lab.order", "2"); } } catch { /* private mode */ }
  await initShell({ appId: "scroll-lab", arrange: [{ at: "#view-lab", flatten: ["#chars-top", "#lab-settings", "#picker", "#lab"], block: ".tile-surface, #compare-box, #history-box" }],   /* one grid: every section of the page moves on its own */ liveInputs: true, defaultNav: "left", defaultShape: "soft", footer: { about: "Expected profit of buying, scrolling and reselling gear. Your data stays on your computer.", sources: [{ name: "cozy.markets", url: "https://cozy.markets/", used: "Listings and scroll prices", ageFrom: "cozy" }, { name: "Workbook", url: "#", used: "Scroll gains" }, { ...GAME_SOURCE, used: "Scroll success, destroy chance and stats; equip upgrade slots. " + GAME_SOURCE.used }] } });
  // first screen needs: knowledge, saved state, scroll facts, NPC shops and the scanned-item list; "seen used" counts load after it
  const load = startLoad({ label: "Starting Scroll Lab" });
  const jobs = [];
  const track = (what, p) => { const j = p.then((v) => { load.step("Read " + what + " (" + (++got) + " of " + jobs.length + " requests)", got, jobs.length); return v; }); jobs.push(j); return j; };
  let got = 0;
  // static files (the game does not change between patches): read through the shared stale-while-revalidate cache, a new version string drops the old copy; saved settings and prices are never cached
  const staticJson = (path) => cached("scroll-lab:" + path, () => fetch(path, { cache: "no-store" }).then((r) => { if (!r.ok) throw new Error(path + " " + r.status); return r.json(); }), { version: "static-1", ttl: 6 * 3600e3 }).catch(() => null);
  const pKb = track("knowledge", staticJson("/data/knowledge/sin.json"));
  const pPrefs = track("saved settings", prefs.reconcile().catch(() => ({ source: "offline" })));
  const pFacts = track("scroll facts", staticJson("/data/knowledge/scrolls.json"));
  const pGame = track("game scrolls", hubGameScrolls().catch(() => null));
  const pShops = track("NPC shop prices", loadNpcPrices().catch(() => null));
  const pScanned = track("scanned items", hub("/api/scanned-items?limit=5000", { ttl: 0 }).then((r) => ({ ok: r })).catch((e) => ({ err: e })));
  const pUsed = fetch("/api/scroll-usage").then((r) => r.json()).catch(() => null);
  load.step("Asking the hub (0 of " + jobs.length + " requests)", 0, jobs.length);
  const [kb, savedPrefs, facts, game, shops, scanned] = await Promise.all([pKb, pPrefs, pFacts, pGame, pShops, pScanned]);
  if (kb) set_KB(kb);
  if (savedPrefs?.source === "hub" && savedPrefs.doc) Object.assign(S, savedPrefs.doc);   // the hub's copy was newer than this browser's
  if (facts?.scrolls) set_FACTS(Object.fromEntries(facts.scrolls.map((x) => [norm(x.name), x])));
  try { if (game) set_FACTS(gameScrollFacts(game, FACTS)); } catch { /* hub without game data */ }
  loading.step("Reading scanned items", 0.5);
  if (shops) set_NPCSCROLL(shops);
  if (scanned.err) { load.fail(scanned.err); status("The hub is off: " + scanned.err.message); draw(errorBanner({ message: "The hub is off", error: scanned.err, onRetry: () => location.reload() }), $("#lab")); return; }
  set_ITEMMETA(scanned.ok.items.filter((i) => i.listing_count > 0)); set_ITEMSCANNED(new Set(ITEMMETA.map((i) => i.id))); set_HOT(null);
  const q = new URLSearchParams(location.search);
  if (q.get("item")) S.itemId = Number(q.get("item"));
  if (q.get("stat")) S.stat = q.get("stat");
  $("#tabs")?.addEventListener("click", (e) => { const b = /** @type {any} */ (e.target).closest(".tab"); if (b) switchView(b.dataset.view); });
  bindPicker();
  loading.step("Working out the routes", 0.8);
  await refresh();
  const hash = (location.hash || "").slice(1);
  if (["lab", "data"].includes(hash)) switchView(hash);
  addMathPanel({ render: () => mathPanelView("lab") });
  setTimeout(() => loading.done(), 80);
  load.done();
  pUsed.then((u) => { if (!u?.scrolls) return; set_USED(Object.fromEntries(u.scrolls.map((x) => [norm(x.scroll.trim()), x.used]))); try { renderScrollRules(); } catch { /* not drawn yet */ } });
}
main().catch((e) => { loading.done(); console.error(e); status("Error: " + e.message); });
