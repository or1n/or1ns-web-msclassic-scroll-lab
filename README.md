# MSClassic Scroll Lab

> Buy, scroll and resell maths for gear: which listing to buy, which scrolls to use, and what it sells for, with the real market and NPC shop prices.

Part of [or1n's web hub](https://github.com/or1n/or1ns-web-hub) · repo `or1ns-web-hub-msclassic-scroll-lab` · app

## What it does

- Hot: the best ways to make meso, with the if/else tree of what to do after each scroll.
- Merching: expected profit per listing from the last hour, using listed states only and a 3% market tax.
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
