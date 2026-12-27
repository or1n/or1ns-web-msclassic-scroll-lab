// Scroll plans as an if / else tree (drawn by the shared decision-tree component): at every point what the item is, what to do,
// where a pass leads, where a fail leads, how often you get there and what a sale brings. Used by Hot, the merching "Steps"
// and the cheapest-route result. This file only holds the scroll wording; the look comes from shared/js/decision-tree.mjs.
import { meso, pct } from "/shared/js/bento.mjs";
import { html, nothing } from "/shared/js/view.mjs";
import { decisionTree, outcomeList, stepHead, kpiBlock } from "/shared/js/decision-tree.mjs";

const pc = (p) => (p >= 0.995 ? "100%" : p < 0.0005 ? "<0.1%" : pct(p, p < 0.1 ? 1 : 0));
const MAX_CARDS = 140;   // a plan that branches into more cards than this shows repeats as "same as card N"

/** table: { rows } from policyTable / routeTable. state(s, g) names an item state, e.g. "4 slots left, +3 Jump". */
export function stepsView(table, { state }) {
  const rows = table.rows, seen = new Set();
  const sellNote = (r) => (r.conf === "npc" ? "NPC shop price: nobody lists this state" : r.conf === "interpolated" ? "estimated between two listed states" : `${r.listed ?? "?"} listed in this exact state`);
  const dead = { n: "✖", tone: "bad", head: "Item destroyed", body: html`<small>You lose the item and what you paid for it.</small>` };
  const nodeOf = (i) => {
    const r = rows[i];
    if (seen.has(i) || seen.size >= MAX_CARDS) return { ref: r.n, head: state(r.s, r.g) };
    seen.add(i);
    const base = { n: r.n, prob: r.p, head: state(r.s, r.g) };
    if (r.kind === "scroll") {
      const sc = r.scroll, fail = 1 - sc.success, d = r.destroy || 0;
      const node = { ...base, tone: "action", body: html`<span>Use a <b>${sc.label.replace(/ 100%$/, "")}</b> scroll</span><small class="muted">about ${meso(sc.price)} each</small>${d > 0 && r.bad != null ? html`<small class="neg">${pct(d, 0)} of failures destroy the item</small>` : nothing}`, ok: { label: sc.success < 1 ? pc(sc.success) : "", node: nodeOf(r.ok) } };
      if (r.bad != null) node.bad = { label: pc(fail), node: nodeOf(r.bad) };
      else if (sc.success < 1) node.bad = { label: pc(fail), node: dead };
      return node;
    }
    if (r.kind === "done") return { ...base, tone: "good", head: "✔ Finished", body: html`<span>${state(r.s, r.g)}</span><small>This is the item you wanted. Stop scrolling.</small>` };
    if (r.kind === "abandon") return { ...base, tone: "bad", head: "✘ Give up on this one", body: html`<span>Sell it for about <b>${meso(r.sellFor)}</b></span><small>then buy another and start again at card 1</small>` };
    if (r.kind === "sell") return { ...base, tone: "sell", head: "Sell it", body: html`<span>for about <b>${meso(r.sellFor)}</b></span><small>${sellNote(r)}</small>` };
    return { ...base, tone: "sell", head: "Sell what you can", body: html`<small>No scroll helps and nobody lists this state.</small>` };
  };
  return decisionTree(nodeOf(0));
}

/** The money, as numbers and as every way it can end (merching: buy, scroll, sell). */
export function merchSummary(t, { price, stat, salesSeen = null }) {
  const sells = t.rows.filter((r) => r.kind === "sell" || r.kind === "stuck").sort((a, b) => b.p - a.p);
  const ends = sells.slice(0, 6).map((r) => ({ p: r.p, tone: "sell", title: stat(r.s, r.g), note: r.conf === "npc" ? "NPC shop price" : r.conf === "interpolated" ? "estimated between listed states" : `${r.listed ?? "?"} listed`, value: "sells ~" + meso(r.sellFor ?? 0) }));
  if (t.destroyed > 0.0005) ends.push({ p: t.destroyed, tone: "bad", title: "Item destroyed", note: "you get nothing back", value: "0" });
  return html`${kpiBlock([{ value: meso(price), label: "you pay for the item" }, { value: "~" + meso(t.spend), label: "scrolls, on average" }, { value: "~" + meso(price + t.spend), label: "invested in total" }, { value: "~" + meso(t.gross), label: salesSeen === false ? "what others ask for it, after tax (no sales seen yet)" : "sells for on average, after tax" }, { value: (t.value >= 0 ? "+" : "") + meso(t.value), label: "profit per item, on average", tone: t.value >= 0 ? "good" : "bad" }])}
    ${salesSeen === false ? html`<p class="small neg">No sales of this item are recorded yet: the sell price is what other sellers ask, not what buyers paid. Asks often sell lower or not at all. Run the price-history scan to check.</p>` : nothing}
    <p class="small muted">An average over many items, never what one try gives. Every way it can end (a failed scroll is only resold at a price someone really lists, or the NPC price):</p>${outcomeList(ends)}`;
}

/** The route: cost per finished item, tries, and how it works out for a batch you buy at once. */
export function routeSummary(t, { start, cost, batch = 5 }) {
  const p = t.done, k = Math.max(1, Math.round(batch));
  const anyOf = 1 - Math.pow(1 - p, k), failsLeft = k * Math.max(0, 1 - p - t.destroyed), perItem = start + t.spend - t.resale;
  const ends = t.rows.filter((r) => r.kind === "done" || r.kind === "abandon" || r.kind === "stuck").sort((a, b) => b.p - a.p).slice(0, 6).map((r) => r.kind === "done"
    ? { p: r.p, tone: "good", title: "Finished: " + (`${r.s} slot${r.s === 1 ? "" : "s"} left, +${r.g}`), note: "the item you wanted", value: "keep it" }
    : { p: r.p, tone: "sell", title: "Give up: " + (`${r.s} slot${r.s === 1 ? "" : "s"} left, +${r.g}`), note: "resell it and try again", value: "sells ~" + meso(r.sellFor ?? 0) });
  if (t.destroyed > 0.0005) ends.push({ p: t.destroyed, tone: "bad", title: "Item destroyed", note: "nothing back", value: "0" });
  return html`${kpiBlock([{ value: meso(cost), label: "net cost of one finished item" }, { value: pc(p), label: "of tries reach the target" }, { value: Number.isFinite(t.attempts) ? t.attempts.toFixed(1) : "∞", label: "tries needed, on average" }, { value: "~" + meso(perItem), label: "net cost of one try" }])}
    <p class="small muted">Every way one try can end:</p>${outcomeList(ends)}
    <div class="batch"><b>Buying ${k} at a time</b><p class="small">The chance that at least one of ${k} reaches the target is <b>${pc(anyOf)}</b>. You will have about <b>${failsLeft.toFixed(1)}</b> failed items to resell per batch${t.destroyed > 0.0005 ? ` (and lose about ${(k * t.destroyed).toFixed(1)} destroyed)` : ""}, and a batch costs about <b>${meso(k * perItem)}</b> net (before the finished one is counted).${anyOf > 0 && anyOf < 1 ? html` Expect about <b>${(1 / anyOf).toFixed(1)}</b> batches.` : nothing}</p></div>`;
}

/** The numbered parts of a plan. */
export const planView = ({ buy = null, summary, tree, buyTitle = "What to buy" }) =>
  html`${buy ? html`${stepHead(1, buyTitle)}${buy}` : nothing}${stepHead(buy ? 2 : 1, "How the money works")}${summary}${stepHead(buy ? 3 : 2, "What to do, step by step", "Start at card 1. After every scroll follow the green line if it passed, the red line if it failed.")}${tree}`;
