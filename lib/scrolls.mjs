// Which scrolls exist for which slot and stat, their odds and what they cost. Pure functions.
// Odds per tier are the same for every scroll family (Lesser 100%, Intermediate 60%, Greater 10%); a Chaos scroll is
// 10% and, on failure, destroys the item with the chance henesys.gg's item pages state (50%). Gains differ per family: known ones come from the
// knowledge file (workbook); unknown ones stay empty until you enter them, they are never guessed.

export const TIERS = [
  { tier: "lesser", label: "Lesser", success: 1, destroyOnFail: 0 },
  { tier: "intermediate", label: "Intermediate", success: 0.6, destroyOnFail: 0 },
  { tier: "greater", label: "Greater", success: 0.1, destroyOnFail: 0 },
  { tier: "chaos", label: "Chaos", success: 0.1, destroyOnFail: 0.5 },
];

// The hub's scroll item name before ": <Tier>", per slot and stat.
export const FAMILY = {
  claw: { watk: "Claw Attack" },
  gloves: { watk: "Gloves Attack", acc: "Gloves Accuracy", critRate: "Gloves Crit. Rate" },
  cape: { dex: "Cape DEX", luk: "Cape LUK", str: "Cape STR", int: "Cape INT", acc: "Cape Accuracy", wdef: "Cape Weapon Def.", mdef: "Cape Magic Def." },
  earring: { dex: "Earring DEX", luk: "Earring LUK", str: "Earring STR", int: "Earring INT", critDmg: "Earring Crit. Damage", avoid: "Earring Evasion" },
  hat: { acc: "Hat Accuracy", hp: "Hat HP", mp: "Hat MP" },
  top: { wdef: "Topwear DEF", hp: "Topwear HP", mp: "Topwear MP" },
  bottom: { wdef: "Bottomwear DEF", hp: "Bottomwear HP", mp: "Bottomwear MP" },
  overall: { wdef: "Overall Armor DEF", dex: "Overall Armor DEX", int: "Overall Armor INT", luk: "Overall Armor LUK", str: "Overall Armor STR" },
  shoes: { avoid: "Shoes Evasion", jump: "Shoes Jump", speed: "Shoes Speed" },
  pet: { jump: "Pet Equip Jump", speed: "Pet Equip Speed" },
};
export const STAT_LABEL = { watk: "W.ATK", luk: "LUK", dex: "DEX", str: "STR", int: "INT", critRate: "Crit rate", critDmg: "Crit damage", acc: "Accuracy", avoid: "Avoid", wdef: "W.DEF", mdef: "M.DEF", hp: "HP", mp: "MP", jump: "Jump", speed: "Speed" };
export const statsFor = (slot) => Object.keys(FAMILY[slot] || {});

export const norm = (s) => String(s).replace(/ price$/i, "").trim().toLowerCase();

/**
 * The scroll set for a slot and stat. hubScrolls = items of the hub's Scrolls category ([{ id, name, usual }]),
 * kbRows = knowledge-file scroll rows, custom = { "<slot>.<stat>.<tier>": { price, gain, success } } from the user.
 */
export function scrollSet({ slot, stat, hubScrolls = [], kbRows = [], custom = {}, facts = {} }) {
  const family = FAMILY[slot]?.[stat];
  const out = [];
  for (const t of TIERS) {
    const id = `${slot}.${stat}.${t.tier}`;
    const kb = kbRows.find((r) => r.slot === slot && r.stat === stat && r.tier === t.tier);
    const hubItem = family ? hubScrolls.find((h) => norm(h.name) === norm(`${family} Scroll: ${t.label}`)) : null;
    const c = custom[id] || {};
    const fact = family ? facts[norm(`${family} Scroll: ${t.label}`)] : null;   // henesys.gg item page: success rate, gain, destroy chance
    const price = c.price != null ? c.price : hubItem?.usual ?? kb?.price ?? null;
    const gain = c.gain != null ? c.gain : fact?.gain ?? kb?.gain ?? null;
    const success = c.success != null ? c.success : fact?.success ?? kb?.success ?? t.success;
    out.push({
      id, tier: t.tier, label: `${t.label} ${Math.round(success * 100)}%`, success, gain, price, destroyOnFail: c.destroyOnFail ?? fact?.destroyOnFail ?? t.destroyOnFail,
      hubId: hubItem?.id ?? null, hubPrice: hubItem?.usual ?? null, kbPrice: kb?.price ?? null,
      source: c.price != null || c.gain != null ? "your value" : fact ? "henesys.gg item page" + (hubItem?.usual != null ? " + cozy.markets price" : "") : hubItem?.usual != null ? "hub (cozy.markets usual price)" : kb ? kb.source : "no data yet",
      status: c.price != null || c.gain != null ? "assumption" : fact ? "site data" : hubItem?.usual != null && kb ? "site data" : kb ? kb.status : "unverified",
    });
  }
  return out;
}
/** Only scrolls the maths can use: price and gain known. */
export const usable = (set) => set.filter((s) => s.price != null && s.gain != null && s.gain > 0);
