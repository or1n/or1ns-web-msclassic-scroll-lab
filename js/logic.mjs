// Page rules with no DOM and no imports, so they can be tested in node (tests/logic.test.mjs).

/** Run counter: next() starts a run; isCurrent(n) is false once a newer one started. */
export function makeSeq() {
  let n = 0;
  return { next: () => ++n, isCurrent: (m) => m === n };
}

/** Another item is opened: what was chosen for the old one (route target, "count them as") is dropped. */
export function pickItem(S, id) {
  if (Number(id) !== Number(S.itemId)) S.target = null;
  S.itemId = Number(id);
  S.unread = null;
  return S;
}

/** Upgrade slots of a clean copy: the game client's number, else the hub's, else 7 (never the previous item's). */
export const slotsFor = (game, hubSlots) => (Number(game) > 0 ? Number(game) : Number(hubSlots) > 0 ? Number(hubSlots) : 7);

/** The "Market states and filters" controls: element id -> saved setting. */
export const FILTERS = { "f-basis": "sellBasis", "f-q": "sellQ", "f-risk": "riskTol", "f-cap": "capital", "f-low": "low", "f-high": "high" };

/** Stores a filter control's value. false: the element is not one of the filters. */
export function applyFilter(S, id, value) {
  if (!Object.hasOwn(FILTERS, id)) return false;
  S[FILTERS[id]] = id === "f-basis" ? value : Number(value) || 0;
  return true;
}

/** Everything a comparison of variants depends on: the newest scan and the scroll prices included. */
export const compareKey = ({ ids, settings, target, scrolls, scannedAt }) => JSON.stringify([ids, settings, target, (scrolls || []).map((s) => [s.tier, s.price, s.gain, s.success]), scannedAt ?? null]);

/** Cached read that never remembers a failure: the next call asks again. */
export async function cachedRead(store, key, read, fallback) {
  if (store[key]) return store[key];
  try { return (store[key] = await read()); } catch { return fallback; }
}

/** One built thing per name, rebuilt only when its key changes. */
export function keepNode(store, name, key, make) {
  const hit = store.get(name);
  if (hit && hit.key === key) return { node: hit.node, isNew: false };
  const node = make();
  store.set(name, { key, node });
  return { node, isNew: true };
}

const statKey = (n) => String(n || "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();   // the hub's item-stats key
/** The item-stats answer for many names, by the name asked for ({} when the hub has none). */
export const statsByName = (names, stats = {}) => Object.fromEntries(names.map((n) => [n, stats[statKey(n)] || stats[n] || {}]));
