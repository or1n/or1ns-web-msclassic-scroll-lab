// "Hot": the best ways to make mesos by scrolling, from every item that has listings. Pure: the page loads the data.
// One way = buy this listing (listed in the last hour: older ones are gone or sniped), follow its scroll plan, sell the result.
// Honest maths: an item is only ever "sold" in a state the market really lists (3+ listings), never at a guessed price, so a
// failed scroll is resold only where someone really sells that state. Prices come from ALL listings; buying only from fresh ones.
import { cleanListings, withStat, buildMarket, merchRank, policyTable, strictMarket } from "./engine.mjs";
import { freshOnly } from "./fresh.mjs";

/**
 * sets: [{ item: {id,name,category,icon_url}, listings, maxSlots, base: {stat: value}, scrollsByStat: { stat: [usable scrolls] } }]
 * Returns the best `top` ways, best first, at most `perCombo` per item + stat.
 */
export function hotWays(sets, { fee = 0, sellQ = 0.25, low = 0.5, high = 3, capital = Infinity, top = 20, minProfit = 1, perCombo = 2, freshMinutes = 60, now = Date.now() } = {}) {
  const out = [];
  for (const set of sets) {
    for (const [stat, scrolls] of Object.entries(set.scrollsByStat)) {
      if (!scrolls.length) continue;
      const w = withStat(set.listings, stat, Number(set.base?.[stat]) || 0);
      if (w.filled) continue;                                    // the stat is not shown for this item: no honest resale price
      const kept = cleanListings(w.rows, { stat, low, high }).kept;
      const market = strictMarket(buildMarket(kept, { stat, maxSlots: set.maxSlots, sellQuantile: sellQ, fee }), { npc: Number(set.base?.npc_price) || 0 });
      const fresh = freshOnly(kept, freshMinutes, now);
      if (!fresh.length) continue;
      const ranked = merchRank({ listings: fresh, scrolls, market, stat, unit: 1, capital, minProfit });
      const seen = new Set();
      for (const r of ranked) {
        if (r.action !== "scroll" || r.conf !== "listed") continue;   // a way must scroll, and the listing's own state needs a price reference
        const cell = market.cells.find((c) => c.s === r.s && c.g === r.g);
        if (cell?.median && r.price < cell.median * 0.3) continue;      // far below what the same state sells for: a mistake, bait or already gone
        const table = policyTable({ s: r.s, g: r.g, scrolls, market, unit: 1, price: r.price });
        if (!(table.value > 0)) continue;
        const k = set.item.id + "|" + stat + "|" + (r.firstScroll || "sell");
        if (seen.has(k)) continue;
        seen.add(k);
        const listing = fresh.find((l) => l.price === r.price && (l.slots ?? l.stats?.slots) === r.s && l.stats?.[stat] === r.g && (l.listed_at ?? null) === (r.listed_at ?? null)) || {};
        const sells = table.rows.filter((x) => x.kind === "sell");
        const bestEnd = sells.reduce((b, x) => (!b || x.g > b.g ? x : b), null);
        out.push({ item: set.item, stat, ...r, listing, table, bestEnd, profit: table.value, invested: r.price + table.spend, roi: table.value / (r.price + table.spend), spend: table.spend, gross: table.gross });
        if (seen.size >= perCombo) break;
      }
    }
  }
  return out.sort((a, b) => b.profit - a.profit).slice(0, top);
}
