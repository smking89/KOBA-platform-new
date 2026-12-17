import { describe, expect, it } from "vitest";
import {
  DEFAULT_QR_DESIGN,
  QR_FRAMES,
  QR_PATTERNS,
  cleanQrContent,
  cleanQrDesign,
  contrastRatio,
  discordInviteUrl,
  isQrSlug,
  newQrSlug,
  normaliseUrl,
  qrDesignWarnings,
  qrModules,
  qrStaticPayload,
  qrTarget,
  renderQrSvg,
} from "../src/qr-design";

describe("QR content", () => {
  it("normalises links and refuses other schemes", () => {
    expect(normaliseUrl("koba.games/store")).toBe("https://koba.games/store");
    expect(() => normaliseUrl("javascript:alert(1)")).toThrow();
    expect(() => normaliseUrl("not a link")).toThrow();
  });

  it("turns any Discord invite form into discord.gg", () => {
    for (const v of ["discord.gg/koba", "https://discord.com/invite/koba", "koba"]) expect(discordInviteUrl(v)).toBe("https://discord.gg/koba");
    expect(() => discordInviteUrl("https://evil.com/koba x")).toThrow();
  });

  it("needs required fields", () => {
    expect(() => cleanQrContent("coupon", { code: "WIPE20" })).toThrow(/What it gets/);
    expect(cleanQrContent("coupon", { code: " WIPE20 ", headline: "20% off" })).toEqual({ code: "WIPE20", headline: "20% off" });
  });

  it("builds plain payloads", () => {
    expect(qrStaticPayload("wifi", { ssid: "My;Net", password: "p:w" })).toBe("WIFI:T:WPA;S:My\\;Net;P:p\\:w;;");
    expect(qrStaticPayload("wifi", { ssid: "Open" })).toBe("WIFI:T:nopass;S:Open;;");
    expect(qrStaticPayload("email", { to: "a@b.co", subject: "Hi there" })).toBe("mailto:a@b.co?subject=Hi%20there");
    expect(qrStaticPayload("sms", { phone: "+1 (555) 123-4567", body: "hey" })).toBe("SMSTO:+15551234567:hey");
    expect(() => qrStaticPayload("email", { to: "nope" })).toThrow();
  });

  it("gives tracked targets; a coupon without a link has none", () => {
    expect(qrTarget("promo", { url: "koba.games/vip" })).toBe("https://koba.games/vip");
    expect(qrTarget("coupon", { code: "X", headline: "Y" })).toBeNull();
  });

  it("makes readable 6-letter slugs", () => {
    for (let i = 0; i < 50; i++) expect(isQrSlug(newQrSlug())).toBe(true);
    expect(isQrSlug("abc10l")).toBe(false);
  });
});

describe("QR design", () => {
  it("falls back to defaults for anything unknown and strips markup from labels", () => {
    const d = cleanQrDesign({ fg: "red", pattern: "stars", frameText: '<script>"SCAN"</script>', logoText: "Koba" });
    expect(d.fg).toBe(DEFAULT_QR_DESIGN.fg);
    expect(d.pattern).toBe("square");
    expect(d.frameText).not.toMatch(/[<>"]/);
    expect(d.logoText).toBe("Koba");
  });

  it("warns on low contrast and on light-on-dark", () => {
    expect(contrastRatio("#000000", "#FFFFFF")).toBeCloseTo(21, 0);
    expect(qrDesignWarnings({ ...DEFAULT_QR_DESIGN, fg: "#DDDDDD" })[0]).toMatch(/too close/);
    expect(qrDesignWarnings({ ...DEFAULT_QR_DESIGN, fg: "#FFFFFF", bg: "#000000", eyeFrameColor: "#FFFFFF", eyeDotColor: "#FFFFFF" })[0]).toMatch(/Light dots/);
    expect(qrDesignWarnings(DEFAULT_QR_DESIGN)).toEqual([]);
  });

  it("uses error correction H when a logo covers the middle", () => {
    const plain = qrModules("https://beta.koba.games/q/abc234", false).length;
    expect(qrModules("https://beta.koba.games/q/abc234", true).length).toBeGreaterThan(plain);
  });

  it("draws every pattern and frame as one SVG with escaped text", () => {
    for (const pattern of QR_PATTERNS)
      for (const frame of QR_FRAMES) {
        const svg = renderQrSvg("https://beta.koba.games/q/abc234", { ...DEFAULT_QR_DESIGN, pattern, frame, logo: "text", logoText: "Koba" });
        expect(svg.startsWith("<svg")).toBe(true);
        expect(svg.endsWith("</svg>")).toBe(true);
        if (frame !== "none") expect(svg).toContain("SCAN ME");
      }
  });

  it("skips an image logo when there is no picture", () => {
    expect(renderQrSvg("hi", { ...DEFAULT_QR_DESIGN, logo: "image" })).not.toContain("<image");
    expect(renderQrSvg("hi", { ...DEFAULT_QR_DESIGN, logo: "koba" }, { logoHref: "data:image/png;base64,AA==" })).toContain("<image");
  });
});
