// "Hot": the best ways to make mesos by scrolling, from every item that has listings. Pure: the page loads the data.
// One way = buy this listing, follow its scroll plan (or just resell it), sell the result.
// Honest maths: an item is only ever "sold" in a state the market really lists (3+ listings), never at a guessed price, so a
// failed scroll is resold only where someone really sells that state.
//
// Three ways to look at the market (mode):
//   outliers  listings from the last hour (older ones are sold or sniped) that pay a HIGH percentage: the deals nobody has taken yet.
//             Priced against every listing of the item. Can lose: check the odds on the card.
//   steady    listings from the last 6 hours that pay in EVERY valuation (6h, 24h and all-listing prices) and win most of the time:
//             the way to make mesos week after week. The profit shown is the WORST of the valuations.
//   all       the old list: the last hour, best average profit.
import { cleanListings, withStat, buildMarket, merchRank, policyTable, strictMarket, withinMinutes } from "./engine.mjs";
import { freshOnly } from "./fresh.mjs";
import { outcomes, riskStats, tierOf, robustProfit, riskAdjusted, kellyUnits } from "./risk.mjs";

export const HOT_MODES = {
  outliers: { label: "Outliers (1 hour)", minutes: 60, hint: "Listings from the last hour that pay a high percentage. They can lose: look at the odds." },
  steady: { label: "Steady (6 hours)", minutes: 360, hint: "Listings from the last 6 hours that pay on every price list (6h, 24h, all) and win most of the time." },
  all: { label: "All (1 hour)", minutes: 60, hint: "Everything that pays on average, best average profit first." },
};

/**
 * sets: [{ item: {id,name,category,icon_url}, listings, maxSlots, base: {stat: value}, scrollsByStat: { stat: [usable scrolls] } }]
 * Returns the best `top` ways, best first, at most `perCombo` per item + stat. Every way carries its risk: stats, outs, tier, robust.
 */
export function hotWays(sets, { fee = 0, sellQ = 0.25, low = 0.5, high = 3, capital = Infinity, top = 20, minProfit = 1, perCombo = 3, freshMinutes = null, mode = "all", minP = 0.7, minRoi = 0.25, sure = 0.97, lambda = 0.5, kelly = 0.5, now = Date.now() } = {}) {
  const out = [];
  const m = HOT_MODES[mode] || HOT_MODES.all;
  const buyMinutes = freshMinutes ?? m.minutes;
  for (const set of sets) {
    for (const [stat, scrolls] of Object.entries(set.scrollsByStat)) {
      const w = withStat(set.listings, stat, Number(set.base?.[stat]) || 0);
      if (w.filled) continue;                                    // the stat is not shown for this item: no honest resale price
      const kept = cleanListings(w.rows, { stat, low, high }).kept;
      const mk = (rows) => strictMarket(buildMarket(rows, { stat, maxSlots: set.maxSlots, sellQuantile: sellQ, fee }), { npc: Number(set.base?.npc_price) || 0 });
      const markets = { all: mk(kept), h6: mk(withinMinutes(kept, 360, now)), h24: mk(withinMinutes(kept, 1440, now)) };
      const primary = mode === "steady" ? (markets.h24.cells.some((c) => c.n >= 3) ? markets.h24 : markets.all) : markets.all;
      const fresh = buyMinutes >= 1e8 ? kept : freshOnly(kept, buyMinutes, now);
      if (!fresh.length) continue;
      const ranked = merchRank({ listings: fresh, scrolls, market: primary, stat, unit: 1, capital, minProfit });
      const seen = new Set();
      for (const r of ranked) {
        if (r.conf !== "listed") continue;                              // the listing's own state needs a price reference from real listings
        const cell = primary.cells.find((c) => c.s === r.s && c.g === r.g);
        if (cell?.median && r.price < cell.median * 0.3) continue;      // far below what the same state sells for: a mistake, bait or already gone
        const kind = r.action === "scroll" ? "scroll" : "flip";
        if (kind === "scroll" && !scrolls.length) continue;
        const table = policyTable({ s: r.s, g: r.g, scrolls, market: primary, unit: 1, price: r.price });
        if (!(table.value > 0)) continue;
        // robust: the same way valued on each price list; the worst of them is what you can count on
        const values = Object.values(markets).map((mm) => { const v = policyTable({ s: r.s, g: r.g, scrolls, market: mm, unit: 1, price: r.price }).value; return Number.isFinite(v) && mm.price(r.s, r.g).value != null ? v : null; });
        const robust = robustProfit(values);
        const outs = outcomes(table, r.price);
        const stats = riskStats(outs);
        const tier = tierOf(stats, { sure, steady: minP });
        const invested = r.price + table.spend;
        const roi = table.value / invested;
        if (mode === "steady" && !((tier === "sure" || tier === "steady") && robust > 0)) continue;
        if (mode === "outliers" && !(roi >= minRoi)) continue;
        const k = set.item.id + "|" + stat + "|" + kind + "|" + (r.firstScroll || "sell");
        if (seen.has(k)) continue;
        seen.add(k);
        const listing = fresh.find((l) => l.price === r.price && (l.slots ?? l.stats?.slots) === r.s && l.stats?.[stat] === r.g && (l.listed_at ?? null) === (r.listed_at ?? null)) || {};
        const sells = table.rows.filter((x) => x.kind === "sell");
        const bestEnd = sells.reduce((b, x) => (!b || x.g > b.g ? x : b), null);
        const maxLoss = Math.max(0, -stats.worst);
        out.push({
          item: set.item, stat, ...r, kind, listing, table, bestEnd, profit: table.value, invested, roi, spend: table.spend, gross: table.gross,
          stats, outs, tier, robust, robustValues: { all: values[0], h6: values[1], h24: values[2] },
          units: Number.isFinite(capital) ? kellyUnits(outs, Math.max(invested, maxLoss, 1), capital, { fraction: kelly, max: listing.stock || 1 }) : null,
          score: riskAdjusted(stats, lambda) / invested,
        });
        if (seen.size >= perCombo) break;
      }
    }
  }
  const order = mode === "outliers" ? (a, b) => b.roi - a.roi : mode === "steady" ? (a, b) => (b.robust ?? 0) * b.stats.pProfit - (a.robust ?? 0) * a.stats.pProfit : (a, b) => b.profit - a.profit;
  return out.sort(order).slice(0, top);
}
