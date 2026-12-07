# MSClassic Scroll Lab

<!-- shared:begin -->
> **How this is made.** I'm a software developer (or1n). I build and learn in the open and use AI coding assistants, mainly Claude (Anthropic), to draft, review and explain code. I design, test and decide every change myself. This is stated openly.
<!-- shared:end -->

<!-- credits:begin -->
## Thanks and credits

Open source, and no credit is taken for any dataset. The apps only gather what players can already see, to help players and to learn. Data and art belong to their makers: [cozy.markets](https://cozy.markets/), meso.watch, [meowdb](https://meowdb.com/msclassic), msclassicfashion.com, [maplestory.io](https://maplestory.io/), kerning.gg, henesys.gg, [OSMLib](https://osmlib.com/), and MapleStory by Nexon. Thank you.
<!-- credits:end -->

> Buy, scroll and resell maths for gear: which listing to buy, which scrolls to use, and what it sells for, with the real market and NPC shop prices.

Part of [or1n's web hub](https://github.com/or1n/or1ns-web-hub) · repo `or1ns-web-hub-msclassic-scroll-lab` · app

## What it does

- Hot: the best ways to make meso, with the if/else tree of what to do after each scroll, in three views: **Outliers** (listings of the last hour that pay a high percentage), **Steady** (listings of the last 6 hours that pay on the 6 hour, 24 hour and all-listing price lists and win most of the time) and **All**.
- Built on what the data says (`apps/hub/formulas/market-model.mjs`, fitted by the hub at `/api/market-calibration`): sales pay about 0.74 to 0.84 of the asked price and happen at the bottom of the ask book, so every way also shows its profit if sales pay that little ("stress", counted in "trust"); a big order walks up the ask book, so scrolls are priced for a full set of slots; a listing is not gone after an hour (older listings last longer, bargains go faster), so each way shows the chance it is still there when you arrive (you set the minutes) and about how long it takes to sell.
- Risk on every way: how often it ends with a profit, the worst and best ending, a Sure / Steady / Gamble tag, the profit to trust (the worst of the price lists), how many to buy (half-Kelly) and a plan that spreads your capital over the best ways (`lib/risk.mjs`, tested in `tests/risk.test.mjs`).
- Merching: expected profit per listing from the last hour, using listed states only and a 3% market tax.
- Market report: `node tools/claw-report.mjs` (hub on) checks every claw of the levels you give (default 40 and 50) against every claw scroll on the 1h, 6h and 24h price lists: the finished-claw price ladder, what each finished state costs to make against what it sells for (chance a try finishes, mesos tied up, how many starts are for sale), plain flips, listings under their own state's typical price, and the Hot ways. `--levels`, `--asof now|scan`, `--out file.md`. Reports are written to `apps/hub/data/research/reports/` (not committed).
- The lab's "Every target the market shows" table now also shows what a finished state sells for, the margin if you make and sell it, the chance a try finishes, the mesos tied up per try and how many starts are for sale.
- Scroll rules and NPC shop prices (the cheaper of market and NPC), market states and filters.

## Run

Served by the hub: start the hub, open http://127.0.0.1:8770/scroll-lab/

## Built with

Vanilla JavaScript on the shared UI; engine in `lib/engine.mjs`.

## Related repos

| Repo | Relation |
| --- | --- |
| [or1ns-web-hub](https://github.com/or1n/or1ns-web-hub) | umbrella: links every repo as a submodule |
| [or1ns-web-hub-shared](https://github.com/or1n/or1ns-web-hub-shared) | used by this repo |
| [or1ns-web-hub-msclassic-wiki](https://github.com/or1n/or1ns-web-hub-msclassic-wiki) | used by this repo |

## Thanks and credits
Open source. This project takes no credit for any dataset: it only gathers what players can already see, to help players and to learn. Thanks to [cozy.markets](https://cozy.markets/), [meso.watch](https://meso.watch/), [meowdb](https://meowdb.com/msclassic), [msclassicfashion.com](https://msclassicfashion.com/), [maplestory.io](https://maplestory.io/), [kerning.gg](https://kerning.gg/), [henesys.gg](https://henesys.gg/) and [OSMLib](https://osmlib.com/), and to Nexon for MapleStory.

## Data and privacy

This repo holds methods (code, algorithms, parsers, tests). Personal data (saved profiles, holdings, databases, raw captures of other sites) stays on the PC and is never committed.

## Saving changes

From the umbrella repo: `node scripts/sync.mjs "what changed"` checks only the changed files, runs the tests (`node --test tests`), refuses private-looking files, commits and pushes.

## What changed (December 2026)
- Characters sit at the top of the item picker; "Only what my ticked characters can wear" hides gear none of them can use.
- Each category has an eye icon to hide it; hidden categories are listed and can be shown again.
- Every listing card shows its stats (slots, attack, magic attack, accuracy, crit).
- "Scan N" keeps its result after the page redraws, and progress also goes to the status bar.
- Listings place text drops "Free Market <n>".
