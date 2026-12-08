import { describe, expect, it } from "vitest";
import { cleanSocials, normalizeSocial } from "../src/socials";
import { checkSlug, slugify } from "../src/profiles";

describe("social links", () => {
  it("turns a handle into a full link like the old public pages did", () => {
    expect(normalizeSocial("x", "@koba")).toBe("https://x.com/koba");
    expect(normalizeSocial("tiktok", "koba")).toBe("https://tiktok.com/@koba");
    expect(normalizeSocial("youtube", "@kobagames")).toBe("https://youtube.com/@kobagames");
    expect(normalizeSocial("snapchat", "koba")).toBe("https://snapchat.com/add/koba");
    expect(normalizeSocial("discord", "abc123")).toBe("https://discord.gg/abc123");
  });
  it("keeps full links on the right site and makes them https", () => {
    expect(normalizeSocial("twitch", "http://www.twitch.tv/koba")).toBe("https://www.twitch.tv/koba");
    expect(normalizeSocial("kick", "kick.com/koba")).toBe("https://kick.com/koba");
    expect(() => normalizeSocial("twitch", "https://evil.example/twitch.tv")).toThrow(/twitch.tv/);
    expect(() => normalizeSocial("x", "https://x.com.evil.io/a")).toThrow();
    expect(() => normalizeSocial("instagram", "javascript:alert(1)")).toThrow();
  });
  it("accepts any real website but not local addresses", () => {
    expect(normalizeSocial("website", "koba.games")).toBe("https://koba.games/");
    expect(() => normalizeSocial("website", "http://127.0.0.1/x")).toThrow();
    expect(() => normalizeSocial("website", "localhost")).toThrow();
  });
  it("cleans a whole set and reports the first problem", () => {
    const r = cleanSocials({ x: "koba", kick: "", twitch: "https://bad.site/x" });
    expect(r.socials).toEqual({ x: "https://x.com/koba" });
    expect(r.error).toMatch(/Twitch/);
  });
});

describe("page addresses", () => {
  it("makes and checks addresses", () => {
    expect(slugify("KOBA  Main Server!")).toBe("koba-main-server");
    expect(slugify("A").length).toBeGreaterThanOrEqual(3);
    expect(checkSlug("My-Clan")).toBe("my-clan");
    expect(() => checkSlug("-bad")).toThrow();
    expect(() => checkSlug("admin")).toThrow(/taken/);
  });
});

describe("link buttons", async () => {
  const { cleanLinks } = await import("../src/socials");
  it("keeps named https links in order and drops empty rows", () => {
    const r = cleanLinks([{ label: "Shop", url: "koba.games/shop" }, { label: "", url: "" }, { label: "Discord", url: "https://discord.gg/koba" }]);
    expect(r.error).toBeNull();
    expect(r.links.map((l) => l.label)).toEqual(["Shop", "Discord"]);
    expect(r.links[0]!.url).toBe("https://koba.games/shop");
  });
  it("refuses a button without a name or with a local address", () => {
    expect(cleanLinks([{ label: "", url: "https://koba.games" }]).error).toMatch(/name/);
    expect(cleanLinks([{ label: "Bad", url: "http://127.0.0.1" }]).error).toMatch(/Bad/);
  });
});
