import { describe, expect, it } from "vitest";
import { formatPrice, payLink } from "../src/vip-store";

describe("vip store", () => {
  it("formats prices", () => {
    expect(formatPrice(999)).toBe("$9.99");
    expect(formatPrice(1000, "£")).toBe("£10");
  });
  it("fills the amount into the owner's https link only", () => {
    expect(payLink({ payUrl: "https://cash.app/$koba/{amount}" }, 999)).toBe("https://cash.app/$koba/9.99");
    expect(payLink({ payUrl: "http://example.com" }, 100)).toBeNull();
    expect(payLink({ payUrl: null }, 100)).toBeNull();
  });
});
