import { describe, expect, it } from "vitest";
import { cleanDmMedia, cleanDmText, pairOf } from "../src/dms";
import { isKlipyUrl, parseKlipyItem } from "../src/klipy";

describe("dm text", () => {
  it("keeps line breaks, drops control and direction characters, trims blank runs", () => {
    expect(cleanDmText("  hi\r\n\r\n\r\n\r\nthere‮\u0007 ")).toBe("hi\n\nthere");
  });
  it("orders a pair the same way from both sides", () => {
    expect(pairOf("2", "1")).toEqual(pairOf("1", "2"));
  });
});

describe("dm pictures", () => {
  it("accepts only https KLIPY links", () => {
    expect(isKlipyUrl("https://static.klipy.com/a.webp")).toBe(true);
    expect(isKlipyUrl("http://static.klipy.com/a.webp")).toBe(false);
    expect(isKlipyUrl("https://klipy.com.evil.io/a.gif")).toBe(false);
    expect(isKlipyUrl("javascript:alert(1)")).toBe(false);
    expect(() => cleanDmMedia({ kind: "gif", slug: "x", url: "https://evil.io/a.gif" })).toThrow();
    expect(cleanDmMedia({ kind: "sticker", slug: "s", url: "https://static.klipy.com/s.webp", width: 99999, height: "x" })).toMatchObject({ width: 2000, height: 200 });
  });

  it("reads KLIPY's sized files and skips ads", () => {
    const item = parseKlipyItem("gif", {
      slug: "gg-123",
      title: "gg",
      file: {
        hd: { gif: { url: "https://static.klipy.com/hd.gif", width: 498, height: 280 } },
        md: { webp: { url: "https://static.klipy.com/md.webp", width: 320, height: 180 } },
        sm: { webp: { url: "https://static.klipy.com/sm.webp", width: 160, height: 90 } },
      },
    });
    expect(item).toMatchObject({ slug: "gg-123", url: "https://static.klipy.com/md.webp", preview: "https://static.klipy.com/sm.webp", width: 320, height: 180 });
    expect(parseKlipyItem("gif", { type: "ad", slug: "ad" })).toBeNull();
    expect(parseKlipyItem("gif", { slug: "x", file: { md: { gif: { url: "https://evil.io/x.gif" } } } })).toBeNull();
    expect(parseKlipyItem("sticker", { slug: "y", files: { gif: { url: "https://static.klipy.com/y.gif", width: 100, height: 100 } } })).toMatchObject({ kind: "sticker", url: "https://static.klipy.com/y.gif" });
  });
});
