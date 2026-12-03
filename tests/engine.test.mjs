import assert from "node:assert/strict";
import { quantile, buildMarket, solveValue, merchRank, buildCost, cheapestAtLeast, startsFromListings, conditionOf } from "../lib/engine.mjs";
const close = (a, b, m) => assert.ok(Math.abs(a - b) < 1e-6, `${m}: ${a} != ${b}`);

assert.equal(quantile([1, 2, 3, 4, 5], 0.5), 3);
assert.equal(quantile([], 0.5), null);

// A tiny market: 1 slot left. g=4 sells for 50, g=5 with 0 slots sells for 100.
const L = (price, s, g, stock = 1) => ({ price, slots: s, stats: { watk: g }, stock });
const market = buildMarket([L(50, 1, 4), L(100, 0, 5), L(40, 0, 4)], { sellQuantile: 0, minListings: 1 });
assert.equal(market.price(1, 4).value, 50);
assert.equal(market.price(0, 5).conf, "listed");
const strict = buildMarket([L(50, 1, 4), L(60, 1, 4), L(70, 1, 4), L(500, 1, 6)], { sellQuantile: 0 });
assert.equal(strict.price(1, 6).conf, "nearest");   // one listing does not set a price
const lesser = { label: "lesser", success: 1, gain: 1, price: 10 };
// Sell as is = 50; scroll for 10 then sell 100 = 90.
let r = solveValue({ s: 1, g: 4, scrolls: [lesser], market });
close(r.value, 90, "scroll then sell"); assert.equal(r.action, "scroll");
// At a price of 60 the scroll is not worth it.
r = solveValue({ s: 1, g: 4, scrolls: [{ ...lesser, price: 60 }], market });
close(r.value, 50, "keep selling"); assert.equal(r.action, "sell");

// A 10% scroll that fails leaves (0, 4) worth 40: EV = -10 + 0.1*100 + 0.9*40 = 36 < 50, so do not scroll.
r = solveValue({ s: 1, g: 4, scrolls: [{ label: "greater", success: 0.1, gain: 1, price: 10 }], market });
assert.equal(r.action, "sell");

// Ranking: a listing at 30 for the (1, 4) item makes 60 with the scroll plan.
const ranked = merchRank({ listings: [L(30, 1, 4)], scrolls: [lesser], market });
close(ranked[0].profit, 60, "profit"); assert.equal(ranked[0].firstScroll, "lesser");

// Build cost, one slot, 10% scroll, failed item resells for m: W = (C + s - 0.9 m) / 0.1.
const m2 = buildMarket([L(40, 0, 4), L(100, 0, 5), L(60, 1, 4)], { sellQuantile: 0, minListings: 1 });
const C = 60, sPrice = 10, m = 40;
const built = buildCost({ starts: [{ s: 1, g: 4, price: C }], scrolls: [{ label: "greater", success: 0.1, gain: 1, price: sPrice }], market: m2, target: 5 });
close(built.cost, (C + sPrice - 0.9 * m) / 0.1, "retry fixed point");
// With a 100% scroll the cost is just item + scroll.
const sure = buildCost({ starts: [{ s: 1, g: 4, price: C }], scrolls: [lesser], market: m2, target: 5 });
close(sure.cost, 70, "100% route");
// Unreachable target.
assert.equal(buildCost({ starts: [{ s: 0, g: 4, price: C }], scrolls: [lesser], market: m2, target: 9 }), null);

assert.equal(cheapestAtLeast([L(100, 0, 5), L(90, 0, 6)], { target: 5 }).price, 90);
const st0 = startsFromListings([L(50, 1, 4), L(45, 1, 4)])[0]; assert.equal(st0.min, 45); close(st0.price, 46.25, "typical ask");

// Condition vs the clean listings.
const clean = [L(1, 7, 31), L(1, 7, 34), L(1, 7, 37)];
assert.equal(conditionOf(L(1, 7, 31), clean).kind, "below average");
assert.equal(conditionOf(L(1, 7, 37), clean).kind, "above average");
assert.equal(conditionOf(L(1, 7, 34), clean).kind, "average");
assert.equal(conditionOf(L(1, 3, 38), clean).kind, "pre-scrolled");
console.log("scroll-lab engine tests passed");

// Outliers and age
import { cleanListings, withinMinutes } from "../lib/engine.mjs";
const base = [L(1000, 7, 34), L(1100, 7, 34), L(1200, 7, 34), L(1300, 7, 34), L(100, 7, 34), L(9000, 7, 34)];
const cl = cleanListings(base);
assert.deepEqual(cl.removed.map((x) => x.price).sort((a, b) => a - b), [100, 9000]);
assert.equal(cl.kept.length, 4);
const now = Date.now();
const aged = [{ price: 1, listed_at: new Date(now - 10 * 60000).toISOString() }, { price: 2, listed_at: new Date(now - 90 * 60000).toISOString() }, { price: 3 }];
assert.deepEqual(withinMinutes(aged, 59, now).map((x) => x.price), [1]);
assert.equal(withinMinutes(aged, 0, now).length, 3);
console.log("clean/age tests passed");

// Chaos: 10%, destroys the item on failure: value = -price + 0.1 * (sale after success) + 0.9 * 0.
const mc = buildMarket([L(50, 1, 4), L(1000, 0, 8), L(40, 0, 4)], { sellQuantile: 0, minListings: 1 });
const chaos = { label: "chaos", success: 0.1, gain: 4, price: 10, destroyOnFail: 1 };
const rc = solveValue({ s: 1, g: 4, scrolls: [chaos], market: mc });
close(rc.value, -10 + 0.1 * 1000, "chaos EV"); assert.equal(rc.action, "scroll");
console.log("chaos tests passed");
