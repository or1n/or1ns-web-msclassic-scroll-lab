# MSClassic Scroll Lab (or1ns-web-msclassic-scroll-lab)

**Scrolling maths and resale value for MapleStory Classic items**

<!-- shared:begin -->
> **How this is made.** I'm a software developer (or1n). I build and learn in the open and use AI coding assistants, mainly Claude (Anthropic), to draft, review and explain code. I design, test and decide every change myself. This is stated openly.
<!-- shared:end -->

<!-- showcase:begin -->

[![Open repo](https://img.shields.io/badge/Open%20repo-or1ns--web--msclassic--scroll--lab-2ea043?style=for-the-badge&logo=github)](https://github.com/or1n/or1ns-web-msclassic-scroll-lab)

**MSClassic:** [Hub (Wiki)](https://github.com/or1n/or1ns-web-msclassic-hub) · [Sin Builder](https://github.com/or1n/or1ns-web-msclassic-sin-builder) · [Scroll Lab](https://github.com/or1n/or1ns-web-msclassic-scroll-lab) · [Market](https://github.com/or1n/or1ns-web-msclassic-market) · [NX Portfolio](https://github.com/or1n/or1ns-web-msclassic-nx-portfolio) · [Chrome extension](https://github.com/or1n/or1ns-web-msclassic-market-chromium-extension) · [Tray](https://github.com/or1n/or1ns-web-msclassic-tray)  
**Personal:** [Planner](https://github.com/or1n/or1ns-web-personal-planner) · [Resume Builder](https://github.com/or1n/or1ns-web-personal-resume) · [Invoices](https://github.com/or1n/or1ns-web-personal-invoices) · [Expense Splitter](https://github.com/or1n/or1ns-web-personal-splitter) · [App Inventory](https://github.com/or1n/or1ns-web-personal-app-inventory) · [Tray](https://github.com/or1n/or1ns-web-personal-tray)  
**Monoframe:** [Monoframe site](https://github.com/or1n/or1ns-web-monoframe)  
**Shared base:** [Shared UI/UX library](https://github.com/or1n/or1ns-web-shared)

**Theme.** The pixel-art MapleStory style, used only by the MapleStory Classic web apps, MWatch and the Chrome extension. It has a pixel loading bar with percent and time left.

### How Scroll Lab works

![How Scroll Lab works](docs/diagrams/how-it-works.svg)

![MSClassic Scroll Lab](docs/screenshots/00-app.png)

**Stack.** Front end: plain ES modules drawn with lit-html (Trusted Types and a strict CSP). Back end: the MSClassic hub (Node 26, `node:http`, `node:sqlite`) on port 8770, which owns the data and the maths; the page only sorts, filters and draws.

<!-- showcase:end -->

<!-- credits:begin -->

## Thanks and credits

MapleStory and all its art, sprites, icons and game data are by Nexon (originally Wizet). The game art and data used here were extracted from the MapleStory Classic client at `C:/Nexon/Library/maplestorycw` (client version 779, extracted 13 Dec 2026), with our own extractor, `msclassic/apps/hub/tools/wz` (a PKG1 `.wz` reader and an encrypted `.ms` pack reader; `ms-file.mjs` is ported from [WzComparerR2](https://github.com/Kagamia/WzComparerR2), MIT), by or1n. Used non-commercially; all rights belong to Nexon.

Open source, and no credit is taken for any dataset. What the game client does not hold comes from players' sites, which belong to their makers. Scroll prices come from [cozy.markets](https://cozy.markets/), and the scrolling formulas follow a guide on [henesys.gg](https://henesys.gg/). Thank you.
<!-- credits:end -->

Buy, scroll and resell maths for MapleStory Classic gear: what a scroll route costs, how likely it is to land, and which listings are worth buying.

## Features

### Your characters
Class, level, citizenship and crafting per character. Only gear the ticked characters can wear is shown, scanned and used.

<img src="docs/screenshots/f0-characters.png" width="900" alt="Your characters">

### Market states and filters
Filter by class, level and market state.

<img src="docs/screenshots/f1-filters.png" width="900" alt="Market states and filters">

### Item and item group
The gear you picked and every item of its group at that level.

<img src="docs/screenshots/f2-item.png" width="900" alt="Item and item group">

### What the market sells
Listings and recent sales for the item.

<img src="docs/screenshots/f3-market.png" width="900" alt="What the market sells">

### Scrolls and rules
Which scrolls fit the item and the rules that apply.

<img src="docs/screenshots/f4-scrolls-rules.png" width="900" alt="Scrolls and rules">

### Market states
The price of every state the item can be in.

<img src="docs/screenshots/f5-market-states.png" width="900" alt="Market states">

### The cheapest route
The scroll route with the lowest expected cost, how likely it is to land, and what to do step by step.

<img src="docs/screenshots/f6-cheapest-route.png" width="900" alt="The cheapest route">

### Compare the group
Every item in the group side by side, cheapest first.

<img src="docs/screenshots/f7-compare.png" width="900" alt="Compare the group">

### Clean variants
Buy a clean item and scroll it, or buy one already scrolled.

<img src="docs/screenshots/f8-clean-variants.png" width="900" alt="Clean variants">

### Merching
Buy, scroll and resell: the margin after fees.

<img src="docs/screenshots/f9-merching.png" width="900" alt="Merching">

### Every option at one state
All routes ranked at one chosen state.

<img src="docs/screenshots/f10-every-option.png" width="900" alt="Every option at one state">

### History
Price history of the item.

<img src="docs/screenshots/f11-history.png" width="900" alt="History">

## How it is built

- **Stack**: vanilla JavaScript drawn with lit-html, the shared design system, and the MSClassic hub (Node 26, built-ins only, `node:sqlite`) for data and maths.
- **Data flow**: the extension and the game extract feed the hub; the app only asks and draws.

```mermaid
flowchart LR
  X[Chrome extension] -->|captures| H[(Hub: node:sqlite)]
  G[Game extract] --> H
  H -->|memoised JSON, ETag| A[Scroll Lab]
  A -->|lit-html + shared design| U[You]
```

- **Security**: answers only on this PC and to its own pages; the shared guard adds rate limits and blocking, a strict Content-Security-Policy with Trusted Types (pages draw only through lit-html), and no secrets in code. Personal data stays in the user's data folder and is never committed.
- **Caching and speed**: app files are fingerprinted (`?v=`) and cached for a year, pages revalidate with ETag and answer 304; responses are gzip/brotli compressed; the hub memoises heavy endpoints.
- **Testing**: unit tests sit next to the code; `node scripts/check.mjs` runs tests, types, lint, raw-HTML, secret and docs checks.
- **Performance (measured)**: ready in about 100 ms (measured).

## How it works with the rest

- **Hub** (`msclassic/apps/hub`, port 8770): owns the database, the API and all game maths. Scroll Lab only asks for field groups, paged and capped, and draws the answers.
- **Chrome extension** (`msclassic-market`): reads market pages in the user's own browser and posts what it saw to the hub; the apps then show the fresh data.
- **Shared** (`shared/`): one design system (tokens, tables, charts, steppers, loader, menu), the lit-html view helper and the server guard, imported by path so every app changes together.

> Buy, scroll and resell maths for gear: which listing to buy, which scrolls to use, and what it sells for, with the real market and NPC shop prices.

Part of [or1n's web apps](https://github.com/or1n/or1ns-web-apps) · repo `or1ns-web-msclassic-scroll-lab` · app

## What it does

- Hot: the best ways to make meso, with the if/else tree of what to do after each scroll, in three views: **Outliers** (listings of the last hour that pay a high percentage), **Steady** (listings of the last 6 hours that pay on the 6 hour, 24 hour and all-listing price lists and win most of the time) and **All**.
- Built on what the data says (`apps/hub/formulas/market-model.mjs`, fitted by the hub at `/api/market-calibration`): sales pay about 0.74 to 0.84 of the asked price and happen at the bottom of the ask book, so every way also shows its profit if sales pay that little ("stress", counted in "trust"); a big order walks up the ask book, so scrolls are priced for a full set of slots; a listing is not gone after an hour (older listings last longer, bargains go faster), so each way shows the chance it is still there when you arrive (you set the minutes) and about how long it takes to sell.
- Risk on every way: how often it ends with a profit, the worst and best ending, a Sure / Steady / Gamble tag, the profit to trust (the worst of the price lists), how many to buy (half-Kelly) and a plan that spreads your capital over the best ways (`apps/hub/formulas/scroll/risk.mjs`, tested next to it).
- Merching: expected profit per listing from the last hour, using listed states only and a 3% market tax.
- Market report: `node tools/claw-report.mjs` (hub on) checks every claw of the levels you give (default 40 and 50) against every claw scroll on the 1h, 6h and 24h price lists: the finished-claw price ladder, what each finished state costs to make against what it sells for (chance a try finishes, mesos tied up, how many starts are for sale), plain flips, listings under their own state's typical price, and the Hot ways. `--levels`, `--asof now|scan`, `--out file.md`. Reports are written to `apps/hub/data/research/reports/` (not committed).
- The lab's "Every target the market shows" table now also shows what a finished state sells for, the margin if you make and sell it, the chance a try finishes, the mesos tied up per try and how many starts are for sale.
- Scroll rules and NPC shop prices (the cheaper of market and NPC), market states and filters.

## Run

Served by the hub: start the hub, open http://127.0.0.1:8770/scroll-lab/

## Built with

Vanilla JavaScript drawn with lit-html (`js/main.mjs`, `js/steps.mjs`). No server and no maths in the app: the engine, hot ways and risk code live in the hub (`apps/hub/formulas/scroll/`: `engine`, `hot`, `risk`, `prices`, `variants`) and are imported from `/formulas/`, so the apps and the hub tools use one implementation. Reads `/api/scanned-items` (paged), `/api/item-stats`, `/api/listing-flags`, `/api/npc-shops` and `/api/market-calibration`; saves only your prefs through `/api/prefs`. Tests sit next to the maths (`apps/hub/formulas/scroll/*.test.mjs`); the report tool is `tools/claw-report.mjs`. Edits run inside `keepPosition`.

## Related repos

| Repo | Relation |
| --- | --- |
| [or1ns-web-apps](https://github.com/or1n/or1ns-web-apps) | umbrella: links every repo as a submodule |
| [or1ns-web-shared](https://github.com/or1n/or1ns-web-shared) | used by this repo |
| [or1ns-web-msclassic-hub](https://github.com/or1n/or1ns-web-msclassic-hub) | used by this repo |

## Data and privacy

This repo holds methods (code, algorithms, parsers, tests). Personal data (saved profiles, holdings, databases, downloaded copies of other sites) stays on the PC and is never committed.

## Saving changes

From the umbrella repo: `node scripts/sync.mjs "what changed"` checks only the changed files, runs the tests (`node scripts/check.mjs`), refuses private-looking files, commits and pushes.

## What changed (December 2026)
- Characters sit at the top of the item picker; "Only what my ticked characters can wear" hides gear none of them can use.
- Each category has an eye icon to hide it; hidden categories are listed and can be shown again.
- Every listing card shows its stats (slots, attack, magic attack, accuracy, crit).
- "Scan N" keeps its result after the page redraws, and progress also goes to the status bar.
- Listings place text drops "Free Market <n>".

## Staying in place

Edits (add, change, remove, reload) are wrapped in `keepPosition` from `shared/js/keep-position.mjs`, so the row or box you worked on stays at the same spot in the window: no scroll jump, focus and caret kept. See `shared/UI-DATABASE.md`.

## Security and licence

- Your data stays on your computer: the data folder, databases, logs, tokens and exports are git-ignored and never committed. Report a problem privately through GitHub security advisories.
- Code is (c) or1n under the Attribution License in [LICENSE](LICENSE). MapleStory names and artwork belong to Nexon and Wizet; they appear here only as screenshots and credit.
