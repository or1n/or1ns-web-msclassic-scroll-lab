// Scroll Lab maths: what an item is worth after each scroll, and the best way to buy, scroll and resell it.
// Pure functions (no DOM, no network). Prices come from listings the hub saved; scroll odds come from the knowledge file.
//
// Model (assumptions, each one a parameter you can change):
//  - an item has a state (s, g): s = upgrade slots left, g = the stat total (W.ATK ...) it has now.
//  - a scroll costs its price, always uses one slot, and adds `gain` to g with chance `success`.
//  - a failed scroll leaves the item (fewer slots, same stat) unless `destroy` > 0 (chance the item is lost, default 0).
//  - you can sell an item in state (s, g) for market(s, g): a low quantile of the listings with that state.
//  - fees and taxes of the market are `fee` (fraction of the sale price, default 0: not verified).

export function quantile(values, q) {
  const a = [...values].filter(Number.isFinite).sort((x, y) => x - y);
  if (!a.length) return null;
  const pos = (a.length - 1) * q, lo = Math.floor(pos), hi = Math.ceil(pos);
  return a[lo] + (a[hi] - a[lo]) * (pos - lo);
}

/**
 * A price table from listings. listings: [{ price, slots (left), stats: { watk: 34, ... }, stock }].
 * Returns cells and a lookup market.price(s, g) with a confidence label.
 */
export function buildMarket(listings, { stat = "watk", maxSlots = 7, sellQuantile = 0.25, minPrice = 1, npc = 0, fee = 0, minListings = 3 } = {}) {
  const cells = new Map();
  for (const l of listings) {
    const g = l.stats?.[stat];
    const s = l.slots ?? l.stats?.slots;
    if (!Number.isFinite(g) || !Number.isFinite(s) || !(l.price >= minPrice)) continue;
    const key = `${s}|${g}`;
    if (!cells.has(key)) cells.set(key, { s, g, prices: [] });
    for (let i = 0; i < Math.max(1, l.stock || 1); i++) cells.get(key).prices.push(l.price);
  }
  const list = [...cells.values()].map((c) => ({ s: c.s, g: c.g, n: c.prices.length, min: Math.min(...c.prices), sell: quantile(c.prices, sellQuantile), median: quantile(c.prices, 0.5) }));
  const bySlots = new Map();
  // only states with enough listings set a price: one stray listing must not decide what an item is worth
  for (const c of list.filter((x) => x.n >= minListings)) { if (!bySlots.has(c.s)) bySlots.set(c.s, []); bySlots.get(c.s).push(c); }
  for (const arr of bySlots.values()) arr.sort((a, b) => a.g - b.g);
  const after = (p) => (p == null ? null : p * (1 - fee));
  function price(s, g) {
    const exact = list.find((c) => c.s === s && c.g === g && c.n >= minListings);
    if (exact) return { value: after(exact.sell), conf: "listed", n: exact.n };
    const thin = list.find((c) => c.s === s && c.g === g);
    const row = bySlots.get(s);
    if (row?.length) {
      const lo = [...row].reverse().find((c) => c.g < g), hi = row.find((c) => c.g > g);
      const cap = (v) => (thin && thin.sell != null ? Math.min(v, thin.sell) : v);
      if (lo && hi) return { value: after(cap(lo.sell + (hi.sell - lo.sell) * ((g - lo.g) / (hi.g - lo.g)))), conf: "interpolated", n: thin?.n ?? 0 };
      // outside the well-supported range: never price above the nearest lower state, and below the lowest state price at that state
      const near = lo || hi;
      if (near) return { value: after(cap(lo ? lo.sell : hi.sell * 0.5)), conf: "nearest", n: thin?.n ?? 0 };
    }
    return npc ? { value: npc, conf: "npc", n: 0 } : { value: null, conf: "none", n: 0 };
  }
  return { cells: list, price, stat, maxSlots, sellQuantile, fee };
}

const key = (s, g, unit) => `${s}|${Math.round(g / unit)}`;

/**
 * Best value of an item in state (s, g) when you may sell it or apply scrolls (profit mode).
 * scrolls: [{ id, label, success, gain, price }]. Returns { value, action, scroll, sell }.
 */
export function solveValue({ s, g, scrolls, market, unit = 1, destroy = 0 }) {
  const memo = new Map();
  const rec = (s0, g0) => {
    const k = key(s0, g0, unit);
    if (memo.has(k)) return memo.get(k);
    const sellP = market.price(s0, g0).value;
    let best = { value: sellP ?? -Infinity, action: sellP == null ? "none" : "sell", sell: sellP, gross: sellP ?? 0, spend: 0 };
    if (s0 > 0) {
      for (const sc of scrolls) {
        if (!(sc.price >= 0) || sc.price == null) continue;
        const okR = rec(s0 - 1, g0 + sc.gain), badR = rec(s0 - 1, g0);
        const ok = okR.value, bad = badR.value;
        const d = sc.destroyOnFail ?? destroy;                 // chance the item is destroyed when this scroll FAILS
        const v = -sc.price + sc.success * ok + (1 - sc.success) * (1 - d) * bad;
        // the same plan split in what it sells for and what the scrolls cost on the way (expected values)
        const keep = (1 - sc.success) * (1 - d);
        const gross = sc.success * okR.gross + keep * badR.gross, spend = sc.price + sc.success * okR.spend + keep * badR.spend;
        if (v > best.value) best = { value: v, action: "scroll", scroll: sc, sell: sellP, gross, spend };
      }
    }
    memo.set(k, best);
    return best;
  };
  const top = rec(s, g);
  // the plan: follow the all-success line and say what to do after the first failure at each step
  const plan = [];
  let cs = s, cg = g;
  for (let i = 0; i < 12; i++) {
    const st = rec(cs, cg);
    if (st.action !== "scroll") { plan.push({ s: cs, g: cg, do: st.action === "sell" ? "sell" : "stop", sellFor: st.sell }); break; }
    const failState = rec(cs - 1, cg);
    plan.push({ s: cs, g: cg, do: "scroll", scroll: st.scroll, onFail: failState.action === "scroll" ? `scroll ${failState.scroll.label}` : failState.action === "sell" ? `sell for ${Math.round(failState.sell)}` : "stop" });
    cs -= 1; cg += st.scroll.gain;
  }
  return { ...top, plan };
}

/** Rank listings to buy: expected profit = value of the best plan − the price paid (and a plain flip for comparison). */
export function merchRank({ listings, scrolls, market, stat = "watk", unit = 1, destroy = 0, capital = Infinity, minProfit = 0 }) {
  const out = [];
  const memo = new Map();
  for (const l of listings) {
    const g = l.stats?.[stat], s = l.slots ?? l.stats?.slots;
    if (!Number.isFinite(g) || !Number.isFinite(s) || !(l.price > 0) || l.price > capital) continue;
    const k = key(s, g, unit);
    if (!memo.has(k)) memo.set(k, solveValue({ s, g, scrolls, market, unit, destroy }));
    const r = memo.get(k);
    if (!Number.isFinite(r.value)) continue;
    const flipValue = market.price(s, g).value;
    const profit = r.value - l.price;
    if (profit < minProfit) continue;
    out.push({ price: l.price, s, g, value: r.value, profit, roi: profit / l.price, action: r.action, firstScroll: r.scroll?.label || null, firstTier: r.scroll?.tier || null, plan: r.plan, flipProfit: flipValue == null ? null : flipValue - l.price, gross: r.gross, spend: r.spend, listed_at: l.listed_at ?? null, conf: market.price(s, g).conf });
  }
  return out.sort((a, b) => b.profit - a.profit);
}

/**
 * Cheapest expected net cost to END UP with an item of stat >= target, including selling failures and starting again.
 * starts: where you may begin: [{ s, g, price }] (clean items, partly scrolled ones). Fixed point: W = min over starts of price + F(s, g).
 * Returns { cost, start, restarts (expected extra attempts), scrollsExpected, policy } or null when it cannot be reached.
 */
export function buildCost({ starts, scrolls, market, target, unit = 1, destroy = 0, maxRetries = 8 }) {
  if (!starts.length) return null;
  const maxGain = Math.max(0, ...scrolls.map((x) => x.gain || 0));
  const minScroll = Math.min(...scrolls.map((x) => x.price ?? Infinity));
  // F is built per start: a failed try can be resold for at most what it cost you (start price + the cheapest scroll per slot used),
  // otherwise buying part-built items and reselling them would look like free money and hide the real cost of the route.
  const evaluate = (W, restricted = false) => {
    const mk = (st) => {
    const memo = new Map();
    const F = (s, g, noAbandon = false) => {
      if (g >= target - 1e-9) return { cost: 0, act: "done" };
      const k = key(s, g, unit) + (noAbandon ? "!" : "");
      if (memo.has(k)) return memo.get(k);
      const m = Math.min(market.price(s, g).value ?? 0, st.price + Math.max(0, st.s - s) * (Number.isFinite(minScroll) ? minScroll : 0));
      // abandon = sell this one and start again; not allowed right after buying (that would only be a free round trip)
      const mayAbandon = !restricted || s === 0 || g + s * maxGain < target - 1e-9;
      let best = noAbandon || !mayAbandon ? { cost: Infinity, act: "none" } : { cost: W - m, act: "abandon" };
      if (s > 0) {
        for (const sc of scrolls) {
          if (!(sc.price >= 0)) continue;
          const ok = F(s - 1, g + sc.gain).cost, bad = F(s - 1, g).cost;
          const d = sc.destroyOnFail ?? destroy;
          const c = sc.price + sc.success * ok + (1 - sc.success) * ((1 - d) * bad + d * W);
          if (c < best.cost) best = { cost: c, act: "scroll", scroll: sc };
        }
      }
      memo.set(k, best);
      return best;
    };
    return F;
    };
    let bestStart = null, bestF = null;
    for (const st of starts) {
      const F = mk(st);
      const c = st.price + F(st.s, st.g, true).cost;
      if (!bestStart || c < bestStart.cost) { bestStart = { ...st, cost: c }; bestF = F; }
    }
    return { F: bestF, mk, bestStart };
  };
  // Newton steps on W = g(W): g is piecewise linear and increasing, so this lands on the fixed point in a few rounds.
  // Start high: with a big W nobody abandons, so g(W) < W and the steps walk down to the true fixed point.
  const big = Math.max(...starts.map((x) => x.price)) * 1e4;
  let W = big, limited = false;
  let restrictedMode = false;
  const newton = () => {
    for (let i = 0; i < 80; i++) {
      const g0 = evaluate(W, restrictedMode).bestStart.cost, g1 = evaluate(W + 1, restrictedMode).bestStart.cost;
      if (!Number.isFinite(g0) || !Number.isFinite(g1)) return false;
      const slope = g1 - g0;
      if (slope >= 1 - 1e-12) return false;          // selling and rebuying earns more than finishing: no finite cost
      const next = (g0 - slope * W) / (1 - slope);
      if (!Number.isFinite(next)) return false;
      if (Math.abs(next - W) < 1e-7) { W = next; return true; }
      W = next;
    }
    return true;
  };
  if (!newton()) {
    // The market pays more for part-built items than they cost to build, so "sell early and rebuy" would loop forever.
    // Fall back to a plain plan: keep scrolling, and sell only when the slots are used up or the target is out of reach.
    limited = true; restrictedMode = true; W = big;
    if (!newton()) return null;
  }
  let ev;
  ev = evaluate(W, restrictedMode);
  const st = ev.bestStart;
  let cheapestNow = null;
  for (const x of starts) { const c = (x.min ?? x.price) + ev.mk(x)(x.s, x.g, true).cost; if (Number.isFinite(c) && (!cheapestNow || c < cheapestNow.cost)) cheapestNow = { s: x.s, g: x.g, price: x.min ?? x.price, cost: c }; }
  // walk the success line for the policy text
  const policy = [];
  let s = st.s, g = st.g;
  for (let i = 0; i < 12; i++) {
    const a = ev.F(s, g, i === 0);
    if (a.act !== "scroll") { policy.push({ s, g, do: a.act }); break; }
    policy.push({ s, g, do: "scroll", scroll: a.scroll, onFail: ev.F(s - 1, g).act === "scroll" ? `scroll ${ev.F(s - 1, g).scroll.label}` : ev.F(s - 1, g).act });
    s -= 1; g += a.scroll.gain;
  }
  return { cost: W, start: { s: st.s, g: st.g, price: st.price }, cheapestNow, policy, target, limited };
}

/** Cheapest listing already at or above the target (buying it finished). */
export function cheapestAtLeast(listings, { stat = "watk", target }) {
  let best = null;
  for (const l of listings) {
    const g = l.stats?.[stat];
    if (Number.isFinite(g) && g >= target && l.price > 0 && (!best || l.price < best.price)) best = l;
  }
  return best;
}

/**
 * Starting points from listings, one per (slots, stat) cell: price = a typical ask (quantile, used when you must buy again and again),
 * min = the cheapest ask (what you pay for the first one). Using the cheapest ask for every restart would assume endless lowball listings.
 */
export function startsFromListings(listings, { stat = "watk", quantileAsk = 0.25 } = {}) {
  const cells = new Map();
  for (const l of listings) {
    const g = l.stats?.[stat], s = l.slots ?? l.stats?.slots;
    if (!Number.isFinite(g) || !Number.isFinite(s) || !(l.price > 0)) continue;
    const k = `${s}|${g}`;
    if (!cells.has(k)) cells.set(k, { s, g, prices: [] });
    cells.get(k).prices.push(l.price);
  }
  return [...cells.values()].map((c) => ({ s: c.s, g: c.g, price: quantile(c.prices, quantileAsk), min: Math.min(...c.prices), n: c.prices.length }));
}

/** How a listing compares with the typical clean one: below / average / above, by percentile of clean listings' stat. */
export function conditionOf(listing, clean, { stat = "watk", maxSlots = 7 } = {}) {
  const g = listing.stats?.[stat], s = listing.slots ?? listing.stats?.slots;
  const vals = clean.map((c) => c.stats?.[stat]).filter(Number.isFinite).sort((a, b) => a - b);
  if (!Number.isFinite(g) || !Number.isFinite(s) || !vals.length) return { kind: "unknown" };
  const used = maxSlots - s;
  if (used > 0) return { kind: "pre-scrolled", used };
  const med = quantile(vals, 0.5), lo = quantile(vals, 0.33), hi = quantile(vals, 0.67);
  return { kind: g < lo ? "below average" : g > hi ? "above average" : "average", used: 0, median: med };
}

/**
 * Drop listings that cannot be real prices: far below or above what the same state normally sells for
 * (mistakes, lowball bait, listings already gone). Reference = the median of listings in the same state (interpolated
 * from neighbouring states when it has fewer than minListings). Returns { kept, removed }.
 */
export function cleanListings(listings, { stat = "watk", low = 0.3, high = 3, minListings = 3 } = {}) {
  const ref = buildMarket(listings, { stat, sellQuantile: 0.5, minListings });
  const kept = [], removed = [];
  for (const l of listings) {
    const g = l.stats?.[stat], s = l.slots ?? l.stats?.slots;
    if (!Number.isFinite(g) || !Number.isFinite(s)) { kept.push(l); continue; }
    const r = ref.price(s, g).value;
    if (r != null && r > 0 && (l.price < r * low || l.price > r * high)) removed.push({ ...l, reason: l.price < r * low ? "far below usual" : "far above usual", usual: r });
    else kept.push(l);
  }
  return { kept, removed };
}

/** Keep listings posted within the last `minutes` minutes (0 or null = no limit). Listings with no time are dropped when a limit is set. */
export function withinMinutes(listings, minutes, now = Date.now()) {
  if (!minutes) return listings;
  return listings.filter((l) => l.listed_at && now - Date.parse(l.listed_at) <= minutes * 60000);
}
