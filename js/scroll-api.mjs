// The page's only way to the Scroll Lab maths (ROADMAP B9): POST /api/scroll/<op> on the hub. One request per change: a newer request for the same
// key aborts the one in flight (its answer is never drawn), and a short delay lets a burst of edits become one request.
import { hubUrl } from "/shared/js/hub.mjs";

/** Returned when a newer request replaced this one: draw nothing. */
export const STALE = Symbol("stale");
/** @type {Map<string, { ctl: AbortController, seq: number }>} */ const flights = new Map();
let seq = 0;

/**
 * @param {string} op lab | policy | options | compare | hot
 * @param {unknown} body
 * @param {{ key?: string, delay?: number, timeout?: number }} [o]
 * @returns {Promise<any>}
 */
export async function scrollCalc(op, body, { key = op, delay = 0, timeout = 50_000 } = {}) {
  flights.get(key)?.ctl.abort();
  const mine = { ctl: new AbortController(), seq: ++seq };
  flights.set(key, mine);
  const timer = setTimeout(() => mine.ctl.abort(), timeout);
  try {
    if (delay) { await new Promise((r) => setTimeout(r, delay)); if (flights.get(key) !== mine) return STALE; }
    const resp = await fetch(hubUrl("/api/scroll/" + op), { method: "POST", signal: mine.ctl.signal, cache: "no-store", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    let j = null; try { j = await resp.json(); } catch { /* no body */ }
    if (!resp.ok) throw new Error(`the hub answered HTTP ${resp.status}${j?.error ? ": " + j.error : ""}`);
    return flights.get(key) === mine ? j : STALE;
  } catch (e) {
    if (/** @type {any} */ (e)?.name === "AbortError") { if (flights.get(key) !== mine) return STALE; throw new Error("the hub did not answer in time"); }
    throw e;
  } finally { clearTimeout(timer); if (flights.get(key) === mine) flights.delete(key); }
}
