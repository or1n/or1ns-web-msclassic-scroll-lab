// Scroll Lab page rules (no DOM) plus two wiring checks for faults that only show in the page.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { FILTERS, applyFilter, cachedRead, compareKey, keepNode, makeSeq, pickItem, slotsFor, statsByName } from "../js/logic.mjs";

const src = (f) => readFileSync(new URL("../js/" + f, import.meta.url), "utf8");

test("filter controls change the saved settings", () => {
  const S = {};
  assert.equal(applyFilter(S, "f-q", "40"), true);
  assert.equal(applyFilter(S, "f-basis", "asks"), true);
  assert.equal(applyFilter(S, "f-cap", ""), true);
  assert.deepEqual(S, { sellQ: 40, sellBasis: "asks", capital: 0 });
  assert.equal(applyFilter(S, "p-q", "x"), false);
});

test("the filters are bound once on the document, so a moved or replaced block still works", () => {
  const s = src("sl-item.mjs");
  assert.match(s, /document\.addEventListener\("change"[\s\S]{0,200}FILTERS/);
  for (const id of Object.keys(FILTERS)) assert.ok(!s.includes(`$("#${id}")`), id);
});

test("the scroll table sort is bound once", () => {
  assert.match(src("sl-item.mjs"), /if \(!\$\("#sc-table"\)\.dataset\.sortBound\) bindSort/);
});

test("another item drops the old target and count-as value; the same item keeps the target", () => {
  const S = { itemId: 1, target: 9, unread: 3 };
  assert.equal(pickItem(S, "1").target, 9);
  assert.deepEqual(pickItem(S, "2"), { itemId: 2, target: null, unread: null });
  assert.equal(slotsFor(undefined, undefined), 7);
  assert.equal(slotsFor(10, 7), 10);
});

test("an older item read is stale", () => {
  const s = makeSeq(), a = s.next();
  s.next();
  assert.equal(s.isCurrent(a), false);
});

test("the comparison key follows the scan and the scroll prices", () => {
  const base = { ids: [1], settings: {}, target: 5, scrolls: [{ price: 10 }], scannedAt: "a" };
  assert.notEqual(compareKey(base), compareKey({ ...base, scannedAt: "b" }));
  assert.notEqual(compareKey(base), compareKey({ ...base, scrolls: [{ price: 11 }] }));
});

test("a failed category read is not remembered", async () => {
  const store = {};
  assert.deepEqual(await cachedRead(store, "Claw", async () => { throw new Error("off"); }, []), []);
  assert.deepEqual(await cachedRead(store, "Claw", async () => [1], []), [1]);
});

test("a kept node is built again only when its key changes", () => {
  const store = new Map();
  let n = 0;
  const make = () => ++n;
  assert.equal(keepNode(store, "h", "a", make).isNew, true);
  assert.equal(keepNode(store, "h", "a", make).node, 1);
  assert.equal(keepNode(store, "h", "b", make).node, 2);
});

test("item stats of one batch are matched back to the names asked", () => {
  assert.deepEqual(statsByName(["Red-Hat", "None"], { "red hat": { luk: 1 } }), { "Red-Hat": { luk: 1 }, None: {} });
});
