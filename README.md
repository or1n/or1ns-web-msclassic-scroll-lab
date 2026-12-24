# Scroll Lab

**Scrolling maths and resale value for MapleStory Classic gear**

![Node 26](https://img.shields.io/badge/Node_26-5FA04E?style=flat-square&logo=nodedotjs&logoColor=white) ![lit-html](https://img.shields.io/badge/lit--html-324FFF?style=flat-square&logo=lit&logoColor=white) ![no build step](https://img.shields.io/badge/no_build_step-555555?style=flat-square) [![Apache 2.0](https://img.shields.io/badge/licence-Apache_2.0-blue?style=flat-square)](LICENSE)

[What it does](#what-it-does) · [Features](#features) · [How it is built](#how-it-is-built) · [Run](#run) · [Security](#security) · [Credits](#credits-and-licence)

<img src="docs/screenshots/scroll-lab.png" width="900" alt="Scroll Lab">

## What it does

- Works out what a scroll route costs and how likely it is to land.
- Ranks which listings are worth buying, scrolling and selling.
- Shows only gear your own characters can wear.

Screenshots use a demo character; names are covered; dark theme.

<details>
<summary><b>More screenshots (2)</b></summary>
<br>

Wide screens: the same page at 2560 and 3840 wide.

<img src="docs/screenshots/scroll-lab-2560.png" width="900" alt="Scroll Lab">

<img src="docs/screenshots/scroll-lab-3840.png" width="900" alt="Scroll Lab">

</details>

## Features

| Feature | What you get |
| --- | --- |
| **Your characters** | Class, level, citizenship and crafting per character. Only gear the ticked characters can wear is shown, scanned and used. |
| **Market states and filters** | Filter by class, level and market state. |
| **Item and item group** | The gear you picked and every item of its group at that level. |
| **What the market sells** | Listings and recent sales for the item. |
| **Scrolls and rules** | Which scrolls fit the item and the rules that apply. |
| **Market states** | The price of every state the item can be in. |
| **The cheapest route** | The scroll route with the lowest expected cost, how likely it is to land, and what to do step by step. |
| **Compare the group** | Every item in the group side by side, cheapest first. |
| **Clean variants** | Buy a clean item and scroll it, or buy one already scrolled. |
| **Merching** | Buy, scroll and resell: the margin after fees. |
| **Every option at one state** | All routes ranked at one chosen state. |
| **History** | Price history of the item. |

<details>
<summary><b>Feature screenshots (12)</b></summary>
<br>

**Your characters**

<img src="docs/screenshots/f0-characters.png" width="900" alt="Your characters">

**Market states and filters**

<img src="docs/screenshots/f1-filters.png" width="900" alt="Market states and filters">

**Item and item group**

<img src="docs/screenshots/f2-item.png" width="900" alt="Item and item group">

**What the market sells**

<img src="docs/screenshots/f3-market.png" width="900" alt="What the market sells">

**Scrolls and rules**

<img src="docs/screenshots/f4-scrolls-rules.png" width="900" alt="Scrolls and rules">

**Market states**

<img src="docs/screenshots/f5-market-states.png" width="900" alt="Market states">

**The cheapest route**

<img src="docs/screenshots/f6-cheapest-route.png" width="900" alt="The cheapest route">

**Compare the group**

<img src="docs/screenshots/f7-compare.png" width="900" alt="Compare the group">

**Clean variants**

<img src="docs/screenshots/f8-clean-variants.png" width="900" alt="Clean variants">

**Merching**

<img src="docs/screenshots/f9-merching.png" width="900" alt="Merching">

**Every option at one state**

<img src="docs/screenshots/f10-every-option.png" width="900" alt="Every option at one state">

**History**

<img src="docs/screenshots/f11-history.png" width="900" alt="History">

</details>

## How it is built

<img src="docs/diagrams/how-it-works.svg" width="900" alt="How Scroll Lab works">

| Layer | How |
| --- | --- |
| **Front end** | Plain ES modules drawn with lit-html; Trusted Types and a strict Content-Security-Policy; styling from the shared library only; pixel theme |
| **Back end** | MSClassic hub on port 8770 (`node:http`), which owns the data and all maths; the page asks, then sorts and draws |
| **Data** | SQLite through `node:sqlite` on the hub (WAL mode, bound parameters, declared fields only, paged and capped) |
| **Speed** | Fingerprinted files cached for a year, ETag revalidation (304), gzip and brotli; heavy answers are memoised on the hub |
| **Safety** | Shared server guard: security headers, cross-site write check, rate limit with timed blocks; personal data stays in the user data folder |
| **Quality** | `node:test` files next to the code; type check, lint, raw-HTML and secret scan before every release |

<details>
<summary><b>Coding notes</b></summary>
<br>

- Scroll value, routes and outlier fences are pure formula modules on the hub (`formulas/scroll/`), with tests beside them.
- Sales land below the asked price and big orders walk up the ask book; every route also shows its profit under those worse prices.
- Edits keep the row you worked on in place (`keepPosition` in the shared library): no scroll jump, focus kept.

</details>

## Run

Needs **Node 26** and the [web apps checkout](https://github.com/or1n/or1ns-web-apps) with its submodules.

Start the hub, then open `http://127.0.0.1:8770/scroll-lab/`:

```powershell
node msclassic/apps/hub/server.mjs
```

## Security

Runs on your own PC and answers only there. No accounts, no secrets in code; your characters and prices are never committed.

Report a problem privately through this repository's GitHub security advisories.

## Related

**MSClassic suite:** [Hub](https://github.com/or1n/or1ns-web-msclassic-hub) · [Sin Builder](https://github.com/or1n/or1ns-web-msclassic-sin-builder) · [Market](https://github.com/or1n/or1ns-web-msclassic-market) · [NX Portfolio](https://github.com/or1n/or1ns-web-msclassic-nx-portfolio) · [Maple Watch](https://github.com/or1n/or1ns-web-msclassic-maple-watch) · [MWatch](https://github.com/or1n/or1ns-web-msclassic-mwatch) · [Chrome extension](https://github.com/or1n/or1ns-web-msclassic-market-chromium-extension) · [Tray](https://github.com/or1n/or1ns-web-msclassic-tray)

[All repositories](https://github.com/or1n/or1ns-web-apps) · [Shared UI library](https://github.com/or1n/or1ns-web-shared)

## Credits and licence

MapleStory and its art, sprites, icons and game data are by **Nexon** (originally Wizet). Used non-commercially, as a fan project not affiliated with or endorsed by Nexon.

Community data comes from [cozy.markets](https://cozy.markets/), [henesys.gg](https://henesys.gg/), [meowdb](https://meowdb.com/msclassic), [meso.watch](https://meso.watch/) and belongs to its makers. Thank you.

Code and design by or1n, under the [Apache License 2.0](LICENSE) ([NOTICE](NOTICE)). Third-party material is listed in [CREDITS.md](CREDITS.md) and keeps its own terms.

<!-- shared:begin -->
> [!NOTE]
> **How this is made.** I'm a software developer (or1n). I build and learn in the open and use AI coding assistants, mainly Claude (Anthropic), to draft, review and explain code. I design, test and decide every change myself.
<!-- shared:end -->
