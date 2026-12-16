import { describe, expect, it } from "vitest";
import { checkKit, decodeKit, encodeKit, isKitCommand, kitCommands, parseKitInfo, parseKitList, type Kit } from "../src/kits";
import { getItem } from "../src/items";

const kit: Kit = {
  name: "Raider",
  items: [
    { shortname: "rifle.ak", amount: 1, condition: 1, container: "Belt", slot: 0, skinId: 102428 },
    { shortname: "metal.facemask", amount: 1, condition: 0.75, container: "Wear", slot: 0 },
    { shortname: "ammo.rifle", amount: 128, condition: 1, container: "Main", slot: 3 },
  ],
};

describe("kit builder", () => {
  it("makes console commands in gear, inventory, belt order", () => {
    expect(kitCommands(kit)).toEqual([
      'kit delete "Raider"',
      'kit add "Raider" "metal.facemask" "1" "0.75" "Wear"',
      'kit add "Raider" "ammo.rifle" "128" "1" "Main"',
      'kit add "Raider" "rifle.ak" "1" "1" "Belt"',
    ]);
    expect(kitCommands(kit, { withSkins: true, replace: false }).at(-1)).toBe('kit add "Raider" "rifle.ak" "1" "1" "Belt" "102428"');
    for (const c of kitCommands(kit, { withSkins: true })) expect(isKitCommand(c)).toBe(true);
    expect(isKitCommand('kit add "x" "rifle.ak" 1; global.say hi')).toBe(false);
    expect(isKitCommand("global.say hi")).toBe(false);
  });

  it("checks names, slots and items", () => {
    expect(checkKit(kit, (s) => !!getItem(s))).toBeNull();
    expect(checkKit({ ...kit, name: 'Bad"name' })).toMatch(/quotes/);
    expect(checkKit({ ...kit, items: [...kit.items, { ...kit.items[0]!, shortname: "rifle.lr300" }] })).toMatch(/same slot/);
    expect(checkKit({ ...kit, items: [{ ...kit.items[0]!, slot: 6 }] })).toMatch(/slot/);
    expect(checkKit({ ...kit, items: [{ ...kit.items[0]!, shortname: "made.up" }] }, (s) => !!getItem(s))).toMatch(/item list/);
  });

  it("round-trips share links", () => {
    const code = encodeKit({ ...kit, name: "Ründer ⚡" });
    expect(decodeKit(code)).toEqual({ name: "Ründer ⚡", items: kit.items.map((i) => ({ ...i, skinId: i.skinId ?? null })) });
    expect(decodeKit("not base64 !!")).toBeNull();
  });

  it("reads kit list and kit info in the usual console shapes", () => {
    expect(parseKitList('Kits:\n1. Starter\n2. "VIP Raider" (12 items)\n- Builder\nThere are 3 kits')).toEqual(["Starter", "VIP Raider", "Builder"]);
    expect(parseKitList("Kits: Starter, PvP, Farm")).toEqual(["Starter", "PvP", "Farm"]);
    const info = parseKitInfo("Kit: Raider\n[0] rifle.ak x1 condition 0.8 Belt\n[1] ammo.rifle 128 Main\n[2] made.up 1 Main\nmetal.facemask Wear", (s) => !!getItem(s));
    expect(info.items).toEqual([
      { shortname: "rifle.ak", amount: 1, condition: 0.8, container: "Belt", slot: 0 },
      { shortname: "ammo.rifle", amount: 128, condition: 1, container: "Main", slot: 0 },
      { shortname: "metal.facemask", amount: 1, condition: 1, container: "Wear", slot: 0 },
    ]);
    expect(info.unknown).toEqual(["made.up"]);
  });

  it("only lets wearable items into Wear", () => {
    const base = { name: "Gear", items: [] as Kit["items"] };
    expect(checkKit({ ...base, items: [{ shortname: "largebackpack", amount: 1, condition: 1, container: "Wear", slot: 0 }] }, (s) => !!getItem(s))).toBeNull();
    expect(checkKit({ ...base, items: [{ shortname: "rifle.ak", amount: 1, condition: 1, container: "Wear", slot: 0 }] }, (s) => !!getItem(s))).toMatch(/can't be worn/);
    // A server that lists a gun under Wear gets it put in Main instead.
    const info = parseKitInfo("rifle.ak 1 Wear\nhoodie 1 Wear", (s) => !!getItem(s));
    expect(info.items.map((i) => i.container)).toEqual(["Main", "Wear"]);
  });

  it("accepts shortnames with one space, quoted", () => {
    const kit: Kit = { name: "Burn", items: [{ shortname: "military flamethrower", amount: 1, condition: 1, container: "Belt", slot: 0 }] };
    expect(checkKit(kit, (s) => !!getItem(s))).toBeNull();
    const cmds = kitCommands(kit);
    expect(cmds[1]).toBe('kit add "Burn" "military flamethrower" "1" "1" "Belt"');
    expect(isKitCommand(cmds[1])).toBe(true);
    expect(isKitCommand('kit add "Burn" military flamethrower "1"')).toBe(false);
  });
});
