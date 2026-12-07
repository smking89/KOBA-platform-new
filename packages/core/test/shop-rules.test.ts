import { describe, expect, it } from "vitest";
import { canUseShop, checkPurchaseRules } from "../src/shop";
import { rollDaily } from "../src/economy";

const item = { enabled: true, requiredRoleId: null, stock: null, perPlayerLimit: null, cooldownMinutes: 0, name: "AK" };
const buyer = { discordId: "1", roleIds: ["member"] };
const now = new Date("2026-12-07T12:00:00Z");

describe("checkPurchaseRules", () => {
  it("allows a normal purchase", () => {
    expect(() => checkPurchaseRules(item, buyer, { count: 0, lastAt: null }, now)).not.toThrow();
  });
  it("enforces required role", () => {
    expect(() => checkPurchaseRules({ ...item, requiredRoleId: "vip" }, buyer, { count: 0, lastAt: null }, now)).toThrow(
      /role/,
    );
  });
  it("enforces stock, limit and cooldown", () => {
    expect(() => checkPurchaseRules({ ...item, stock: 0 }, buyer, { count: 0, lastAt: null }, now)).toThrow(/sold out/);
    expect(() => checkPurchaseRules({ ...item, perPlayerLimit: 2 }, buyer, { count: 2, lastAt: null }, now)).toThrow(
      /limit/,
    );
    const lastAt = new Date(now.getTime() - 10 * 60_000);
    expect(() => checkPurchaseRules({ ...item, cooldownMinutes: 30 }, buyer, { count: 1, lastAt }, now)).toThrow(
      /20 minutes/,
    );
  });
});

describe("canUseShop", () => {
  it("respects allowed roles", () => {
    expect(canUseShop({ allowedRoleIds: [], enabled: true }, [])).toBe(true);
    expect(canUseShop({ allowedRoleIds: ["vip"], enabled: true }, ["member"])).toBe(false);
    expect(canUseShop({ allowedRoleIds: ["vip"], enabled: true }, ["vip"])).toBe(true);
    expect(canUseShop({ allowedRoleIds: [], enabled: false }, [])).toBe(false);
  });
});

describe("rollDaily", () => {
  it("stays within range", () => {
    expect(rollDaily(10, 20, () => 0)).toBe(10);
    expect(rollDaily(10, 20, () => 0.9999)).toBe(20);
  });
});
