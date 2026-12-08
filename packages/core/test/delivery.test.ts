import { describe, expect, it } from "vitest";
import { buildDeliveryCommands, giveItemCommand, giveKitCommand, renderTemplate } from "../src/delivery";

describe("delivery commands", () => {
  it("writes inventory.giveto with a quoted gamertag", () => {
    expect(giveItemCommand("Big Boss 99", "rifle.ak", 1)).toBe('inventory.giveto "Big Boss 99" rifle.ak 1');
  });
  it("strips quotes from gamertags so commands can't be broken", () => {
    expect(giveItemCommand('bad"; say hi', "rifle.ak", 1)).toBe('inventory.giveto "bad; say hi" rifle.ak 1');
  });
  it("rejects bad shortnames and quantities", () => {
    expect(() => giveItemCommand("x", "rifle ak; ban", 1)).toThrow();
    expect(() => giveItemCommand("x", "rifle.ak", 0)).toThrow();
  });
  it("writes kit commands", () => {
    expect(giveKitCommand("Koba", "vip")).toBe('kit givetoplayer "vip" "Koba"');
  });
  it("fills templates", () => {
    expect(renderTemplate('VIPID "{player}" {days}', { gamertag: "Koba", vars: { days: 7 } })).toBe('VIPID "Koba" 7');
    expect(renderTemplate("say {unknown}", { gamertag: "Koba" })).toBe("say {unknown}");
  });
  it("builds items then templates", () => {
    expect(
      buildDeliveryCommands([{ shortname: "ammo.rifle", quantity: 128 }], ['say "{player} bought ammo"'], {
        gamertag: "Koba",
      }),
    ).toEqual(['inventory.giveto "Koba" ammo.rifle 128', 'say "Koba bought ammo"']);
  });
});
