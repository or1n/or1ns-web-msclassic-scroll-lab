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

- **Start-up and loading.** Every wait shows what is read, the percent and the time left. Static game data (knowledge files, scroll facts) is kept in the shared cache with a version and refreshed in the background; prices, listings and your own data are never cached. A failed start shows an error banner with Retry. The market history of an item loads in its own box with a progress line.

![How Scroll Lab works](docs/diagrams/how-it-works.svg)

![MSClassic Scroll Lab](docs/screenshots/00-app.png)

**Stack.** Front end: plain ES modules drawn with lit-html (Trusted Types and a strict CSP). Back end: the MSClassic hub (Node 26, `node:http`, `node:sqlite`) on port 8770, which owns the data and the maths; the page only sorts, filters and draws.

**Coding methods.** Scroll value, routes and outlier fences are pure formula modules with tests on the hub; the page asks for results, remembers answers per request and shows one suite loader with real counts.

<!-- showcase:end -->

<!-- credits:begin -->

## Thanks and credits

MapleStory and all its art, sprites, icons and game data are by Nexon (originally Wizet). The game art and data used here were extracted from the MapleStory Classic client at `C:/Nexon/Library/maplestorycw` (client version 779, extracted 13 Dec 2026), with our own extractor, `msclassic/apps/hub/tools/wz` (a PKG1 `.wz` reader and an encrypted `.ms` pack reader; `ms-file.mjs` is ported from [WzComparerR2](https://github.com/Kagamia/WzComparerR2), MIT), by or1n. Used non-commercially; all rights belong to Nexon.

Open source, and no credit is taken for any dataset. What the game client does not hold comes from players' sites, which belong to their makers. Scroll prices come from [cozy.markets](https://cozy.markets/), and the scrolling formulas follow a guide on [henesys.gg](https://henesys.gg/). Thank you.
<!-- credits:end -->

Buy, scroll and resell maths for MapleStory Classic gear: what a scroll route costs, how likely it is to land, and which listings are worth buying.

## Screenshots

Dark theme, menu on the left, 1440 x 900. Personal data is covered with black boxes.

Scroll Lab: your characters and the market filters. Character names are covered.

<img src="docs/screenshots/scroll-lab.png" width="900" alt="Scroll Lab">

Wide screens: the same page at 2560 and 3840 wide.

<img src="docs/screenshots/scroll-lab-2560.png" width="900" alt="Scroll Lab at 2560 wide">

<img src="docs/screenshots/scroll-lab-3840.png" width="900" alt="Scroll Lab at 3840 wide">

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

- **Stack**: vanilla JavaScript drawn with lit-html (`js/main.mjs`, `js/steps.mjs`) on the shared design system. No server and no maths in the app: the engine, hot ways and risk code live in the hub (`apps/hub/formulas/scroll/`) and are imported from `/formulas/`, so the app and the hub tools use one implementation.
- **Data flow**: the Chrome extension and the game extract feed the hub; the app only asks for paged, capped field groups (`/api/scanned-items`, `/api/item-stats`, `/api/npc-shops`, `/api/market-calibration`) and saves only your prefs through `/api/prefs`.

```mermaid
flowchart LR
  X[Chrome extension] -->|captures| H[(Hub: node:sqlite)]
  G[Game extract] --> H
  H -->|memoised JSON, ETag| A[Scroll Lab]
  A -->|lit-html + shared design| U[You]
```

- **Maths you can trust**: sales pay about 0.74 to 0.84 of the asked price, a big order walks up the ask book, and older listings last longer. The hub fits this at `/api/market-calibration`, and every way shows its profit under those worse prices ("stress"). Risk (chance of profit, worst and best ending, half-Kelly size) is tested next to the code in `formulas/scroll/*.test.mjs`.
- **Security**: local only, with the shared guard (rate limits, blocking), a strict Content-Security-Policy with Trusted Types (pages draw only through lit-html) and no secrets in code. Personal data stays in the user's data folder and is never committed.
- **Speed**: fingerprinted assets cached for a year, ETag revalidation (304), gzip/brotli, memoised heavy endpoints; ready in about 100 ms.
- **UI details**: edits run inside `keepPosition` (`shared/js/keep-position.mjs`), so the row you worked on stays put: no scroll jump, focus and caret kept.
- **Quality**: `node scripts/check.mjs` runs tests, types, lint, raw-HTML and secret checks before every release.

## Run

Served by the hub: start the hub, then open `/scroll-lab/` on port 8770. Market report: `node tools/claw-report.mjs` (hub on; `--levels`, `--asof now|scan`, `--out file.md`).

## Related repos

| Repo | Relation |
| --- | --- |
| [or1ns-web-apps](https://github.com/or1n/or1ns-web-apps) | umbrella: links every repo |
| [or1ns-web-shared](https://github.com/or1n/or1ns-web-shared) | design system and server guard |
| [or1ns-web-msclassic-hub](https://github.com/or1n/or1ns-web-msclassic-hub) | database, API and maths |

## Security and licence

Your data stays on your computer: data folders, databases, logs and exports are git-ignored. Report a problem privately through GitHub security advisories. Code is (c) or1n under the Attribution License in [LICENSE](LICENSE). MapleStory names and artwork belong to Nexon and Wizet and appear only as screenshots and credit.

## Rules for changes
Sections, front end, back end, database and safety follow [`shared/UI-RULES.md`](../../../shared/UI-RULES.md); this app's own rules are in its `AGENTS.md`.
