// Market report for claws and their scrolls, from the hub's saved cozy.markets listings. Run with the hub on:
//   node tools/claw-report.mjs                      level 40 and 50 claws, prices as of each scan
//   node tools/claw-report.mjs --levels 30,35 --asof now --out report.md
// For every claw: the finished-claw price ladder, what it costs to MAKE each finished state (buildCost: scroll, resell failures,
// start again), the margin against what that state sells for, plain flips (cheapest ask against the typical ask), and the ways
// Scroll Lab's Hot list finds in its three views. Then the scroll prices on every price list and what a point of W.ATK costs.
import { writeFileSync } from "node:fs";
import { suiteOrigin } from "../../../../shared/node/suites.mjs";
import { buildMarket, strictMarket, cleanListings, withStat, withinMinutes, buildCost, routeTable, startsFromListings, quantile } from "../../hub/formulas/scroll/engine.mjs";
import { hotWays } from "../../hub/formulas/scroll/hot.mjs";
import * as MODEL from "../../hub/formulas/market-model.mjs";

const arg = (k, d) => { const i = process.argv.indexOf("--" + k); return i > 0 ? process.argv[i + 1] : d; };
const HUB = arg("hub", suiteOrigin("msclassic")), LEVELS = arg("levels", "40,50").split(",").map(Number), ASOF = arg("asof", "scan"), OUT = arg("out", null), FEE = Number(arg("fee", 3)) / 100;
const j = async (p) => (await fetch(HUB + p)).json();
const m = (n) => (n == null || !Number.isFinite(n) ? "-" : (n < 0 ? "-" : "") + (Math.abs(n) >= 1e6 ? (Math.abs(n) / 1e6).toFixed(2) + "M" : Math.abs(n) >= 1e3 ? Math.round(Math.abs(n) / 1e3) + "K" : String(Math.round(Math.abs(n)))));
const pc = (x) => (x == null || !Number.isFinite(x) ? "-" : Math.round(x * 100) + "%");
const lines = [];
const out = (s = "") => { lines.push(s); };

const scanned = (await j("/api/scanned-items?limit=5000")).items;
const CAL = await j("/api/market-calibration").catch(() => null);
const claws = scanned.filter((i) => /^claw$/i.test(i.site_sub || "") && LEVELS.includes(i.level) && i.listing_count > 0);
const scrollItems = (await j("/api/items?category=Scrolls&limit=500&fields=id,name,usual")).items.filter((i) => /^Claw Attack Scroll/.test(i.name));
const facts = (await (await fetch(HUB + "/data/knowledge/scrolls.json")).json()).scrolls.filter((s) => /^Claw Attack Scroll/.test(s.name));
const npc = (await j("/api/npc-shops")).shops || [];
const npcPrice = (name) => { let best = null; for (const s of npc) for (const it of s.items || []) if (it.name === name && it.price > 0 && (best == null || it.price < best)) best = it.price; return best; };
const TIER = { Lesser: "lesser", Intermediate: "intermediate", Greater: "greater", Chaos: "chaos" };

// ---- scrolls: price on every list ----
out("# Claw market report");
out(`Levels ${LEVELS.join(" and ")}. Prices ${ASOF === "scan" ? "as of each scan (the hub's data is as old as its last scan)" : "now"}. Market fee ${FEE * 100}%.`);
out();
out("## Claw scrolls");
const scrolls = [];
const windows = [["1h", 60], ["6h", 360], ["24h", 1440]];
out("| Scroll | Chance | Gain | Destroys | NPC | 1h min / p20 (n) | 6h min / p20 (n) | 24h min / p20 (n) | Price used | Meso per expected +1 W.ATK |");
out("| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |");
for (const it of scrollItems) {
  const f = facts.find((x) => x.name === it.name); if (!f) continue;
  const d = await j(`/api/listings?item_id=${it.id}`);
  const ref = ASOF === "scan" && d.scan ? Date.parse(d.scan.captured_at) : Date.now();
  const rows = (d.listings || []).filter((l) => l.price > 0);
  const stat = (mins) => {
    const r = rows.filter((l) => l.listed_at && (ref - Date.parse(l.listed_at)) / 60000 <= mins && (ref - Date.parse(l.listed_at)) >= -6e4);
    const p = r.flatMap((l) => Array(Math.max(1, l.stock || 1)).fill(l.price));
    return { n: r.length, stock: p.length, min: p.length ? Math.min(...p) : null, p20: p.length >= 3 ? quantile(p, 0.2) : p.length ? Math.min(...p) : null };
  };
  const w = windows.map(([, mins]) => stat(mins));
  const marketPrice = (w[1].n >= 3 ? w[1].p20 : w[2].p20) ?? null;
  const np = npcPrice(it.name);
  const price = np != null && (marketPrice == null || np < marketPrice) ? np : marketPrice;
  const tier = TIER[it.name.split(": ")[1]];
  scrolls.push({ id: String(it.id), label: `${tier[0].toUpperCase() + tier.slice(1)} ${Math.round(f.success * 100)}%`, tier, success: f.success, gain: f.gain, price, destroyOnFail: f.destroyOnFail || 0, name: it.name });
  const cell = (x) => (x.n ? `${m(x.min)} / ${m(x.p20)} (${x.n})` : "none");
  out(`| ${it.name.replace("Claw Attack Scroll: ", "")} | ${pc(f.success)} | +${f.gain} | ${pc(f.destroyOnFail || 0)} | ${np != null ? m(np) : "-"} | ${cell(w[0])} | ${cell(w[1])} | ${cell(w[2])} | ${m(price)} | ${price != null ? m(price / (f.success * f.gain)) : "-"} |`);
}
out();
out("A failed scroll still costs its price and burns a slot, so the real cost of a point is higher than the last column when slots are scarce; the engine below counts that exactly.");
const usable = scrolls.filter((s) => s.price != null);

// ---- claws ----
for (const c of claws) {
  const d = await j(`/api/listings?item_id=${c.id}`);
  const ref = ASOF === "scan" && d.scan ? Date.parse(d.scan.captured_at) : Date.now();
  const all = d.listings || [];
  out();
  out(`## ${c.name} (level ${c.level})`);
  const w = withStat(all, "watk", 0);
  if (w.filled) { out("Stats were not read for these listings: no honest prices."); continue; }
  const kept = cleanListings(w.rows, { stat: "watk", low: 0.5, high: 3 }).kept;
  const read = kept.filter((l) => Number.isFinite(l.stats?.watk) && Number.isFinite(l.slots ?? l.stats?.slots));
  const mk = (rows) => strictMarket(buildMarket(rows, { stat: "watk", maxSlots: 7, sellQuantile: 0.25, fee: FEE }));
  const mAll = mk(read);
  out(`${all.length} listings, ${read.length} with stats read, ${withinMinutes(read, 360, ref).length} in the last 6 hours before the scan, ${withinMinutes(read, 60, ref).length} in the last hour.`);
  // finished ladder
  const fin = mAll.cells.filter((x) => x.s === 0 && x.n >= 2).sort((a, b) => a.g - b.g);
  if (fin.length) {
    out();
    out("### Finished claws (0 slots left): what the market pays");
    out("| W.ATK | Listings | Cheapest | Typical (p25) | Median | Step from the one below | Spread: cheapest vs p25 |");
    out("| --- | --- | --- | --- | --- | --- | --- |");
    let prev = null;
    for (const x of fin) { out(`| ${x.g} | ${x.n} | ${m(x.min)} | ${m(x.sell / (1 - FEE))} | ${m(x.median)} | ${prev ? m(x.sell / (1 - FEE) - prev) : ""} | ${pc(1 - x.min / (x.sell / (1 - FEE)))} |`); prev = x.sell / (1 - FEE); }
  }
  // production cost of finished states: once from starts with 3+ listings (you can buy them again and again), once with every start (thin ones are one-offs)
  const allStarts = startsFromListings(read.filter((l) => l.price > 0));
  const produce = (starts, title, note) => {
    if (!usable.length || !starts.length || !fin.length) return;
    out();
    out(title);
    out(note);
    out("| Target W.ATK | Sells for (after fee) | Cost to make | Margin | Margin % | Start from (listings) | First scroll | Chance a try finishes | Scroll spend per try | Capital per try | Competing listings |");
    out("| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |");
    for (const x of fin) {
      let b = null;
      try { b = buildCost({ starts, scrolls: usable, market: mAll, target: x.g, destroy: 0 }); } catch { b = null; }
      if (!b) { out(`| ${x.g} | ${m(x.sell)} | not reachable | | | | | | | | ${x.n} |`); continue; }
      const sell = mAll.price(0, x.g).value;
      const first = b.policy.find((p) => p.do === "scroll");
      let rt = null; try { rt = routeTable(b); } catch { rt = null; }
      const st = starts.find((q) => q.s === b.start.s && q.g === b.start.g);
      out(`| ${x.g} | ${m(sell)} | ${m(b.cost)} | ${m(sell - b.cost)} | ${pc((sell - b.cost) / b.cost)} | ${b.start.s} slots, +${b.start.g} @ ${m(b.start.price)} (${st?.n ?? "?"}) | ${first?.scroll?.label || "none: resell"} | ${rt ? pc(rt.done) : "-"} | ${rt ? m(rt.spend) : "-"} | ${rt ? m(b.start.price + rt.spend) : m(b.start.price)} | ${x.n} |`);
    }
  };
  produce(allStarts.filter((q) => q.n >= 3), "### Making a finished claw yourself, from starts you can buy again and again (3+ listings)", "Cheapest expected way to END UP with at least that W.ATK: buy, scroll, sell failures, start again (all scrolls, prices above). Margin counts the market fee.");
  produce(allStarts, "### The same with every start, including one-off listings (1 or 2 of that state)", "Cheaper starts exist, but only 1 or 2 are for sale: you can do it once, not every day.");
  // ways: the three views
  const own = CAL?.items?.[c.id];
  const cal = CAL ? { ...(own || {}), homogeneous: false, stress: own?.factor ?? CAL.priors?.Scrolls ?? 0.76 } : null;
  const set = [{ item: { id: c.id, name: c.name, category: "Claw" }, listings: all, maxSlots: 7, base: { watk: 0 }, scrollsByStat: { watk: usable }, cal }];
  for (const mode of ["steady", "outliers", "all"]) {
    const ways = hotWays(set, { mode, now: ref, top: 8, sellQ: 0.25, fee: FEE, model: MODEL, survival: CAL?.survival });
    out();
    out(`### Ways to buy and resell, ${mode} view: ${ways.length}`);
    if (!ways.length) { out("None right now."); continue; }
    out("| Buy | Slots | W.ATK now | Plan | Average profit | If sales pay less (stress) | Return | Wins | Worst | Best | Trust | Still there | Tier | Listed | Where |");
    out("| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |");
    for (const x of ways) out(`| ${m(x.price)} | ${x.s} | +${x.g} | ${x.kind === "flip" ? "resell as is" : x.firstScroll} | ${m(x.profit)} | ${m(x.robustValues?.stress)} | ${pc(x.roi)} | ${pc(x.stats.pProfit)} | ${m(x.stats.worst)} | ${m(x.stats.best)} | ${m(x.robust)} | ${pc(x.pAvail)} | ${x.tier} | ${x.listing?.listed_at ? Math.round((ref - Date.parse(x.listing.listed_at)) / 60000) + " min before scan" : ""} | ${[x.listing?.channel != null ? "Ch " + x.listing.channel : null, x.listing?.room != null ? "Room " + x.listing.room : null].filter(Boolean).join(" ")} |`);
  }
  // undervalued: any listed state well under its own typical price (not only the cheapest)
  const under = [];
  const cellOf = (s, g) => mAll.cells.find((x) => x.s === s && x.g === g && x.n >= 3);
  for (const l of withinMinutes(read, 360, ref)) {
    const cell = cellOf(l.slots ?? l.stats.slots, l.stats.watk); if (!cell) continue;
    const typical = cell.sell / (1 - FEE);
    const gap = 1 - l.price / typical;
    if (gap >= 0.15 && l.price >= typical * 0.3) under.push({ l, typical, gap, cell });
  }
  under.sort((a, b) => b.typical - b.l.price - (a.typical - a.l.price));
  out();
  out(`### Listings under their own state's typical price (last 6 hours, 15% or more under, not bait): ${under.length}`);
  if (under.length) {
    out("| Price | State | Typical | Gap | Gain after fee | Listings of this state | Seen |");
    out("| --- | --- | --- | --- | --- | --- | --- |");
    for (const u of under.slice(0, 10)) out(`| ${m(u.l.price)} | ${u.cell.s} slots, +${u.cell.g} | ${m(u.typical)} | ${pc(u.gap)} | ${m(u.typical * (1 - FEE) - u.l.price)} | ${u.cell.n} | ${Math.round((ref - Date.parse(u.l.listed_at)) / 60000)} min before scan, ${u.l.channel != null ? "Ch " + u.l.channel : ""} ${u.l.room != null ? "Room " + u.l.room : ""} |`);
  }
}
const text = lines.join("\n");
if (OUT) writeFileSync(OUT, text); else console.log(text);
