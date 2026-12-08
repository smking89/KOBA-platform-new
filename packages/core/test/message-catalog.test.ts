import { describe, expect, it } from "vitest";
import { MESSAGE_EVENTS, MESSAGE_FEATURES, checkMessage, hasEmoji, messageEvent, parseEmbed, renderEmbed, renderInGameText, sampleValues, stripEmoji } from "../src/message-catalog";

describe("message catalogue", () => {
  it("has unique keys, known features and valid defaults", () => {
    const keys = new Set<string>();
    for (const e of MESSAGE_EVENTS) {
      expect(keys.has(e.key)).toBe(false);
      keys.add(e.key);
      expect(MESSAGE_FEATURES.some((f) => f.id === e.feature)).toBe(true);
      expect(checkMessage(e, e.ingame, e.embed)).toBeNull();
    }
  });

  it("removes emojis for the game but keeps them for Discord", () => {
    expect(hasEmoji("GG 🔥")).toBe(true);
    expect(hasEmoji("<#FF0000>GG</#FF0000>")).toBe(false);
    expect(stripEmoji("GG 🔥 👍🏽 🇬🇧 <:koba:123456789012> win")).toBe("GG win");
    expect(stripEmoji("1️⃣ first")).toBe("1 first");
    const e = messageEvent("player.join")!;
    expect(renderInGameText("Hi {PlayerName} 🔥", { PlayerName: "Bob🎉<b>" })).toBe("Hi Bob");
    const embed = renderEmbed({ ...e.embed, description: "🔥 {PlayerName}" }, { PlayerName: "@everyone *x*" });
    expect(embed.description).toBe("🔥 @​everyone \\*x\\*");
    expect(embed.footer).toBe("© 2026 KOBA. All rights reserved.");
  });

  it("checks placeholders, emojis, links and length", () => {
    const e = messageEvent("shop.purchase")!;
    expect(checkMessage(e, "{Nope}", e.embed)).toMatch(/isn't a placeholder/);
    expect(checkMessage(e, "Bought 🔥", e.embed)).toMatch(/emojis/);
    expect(checkMessage(e, "x".repeat(600), e.embed)).toMatch(/too long/);
    expect(checkMessage(e, "ok", { ...e.embed, thumbnail: "http://x.com/a.png" })).toMatch(/https/);
    expect(checkMessage(e, "ok", { ...e.embed, title: "", description: "" })).toMatch(/title or a description/);
    expect(renderInGameText(e.ingame, sampleValues(e))).toContain("Assault Rifle");
  });

  it("reads form input defensively", () => {
    const e = messageEvent("zorp.on")!;
    const p = parseEmbed({ title: 5, fields: [{ name: "a", value: "b" }, null], color: "#00FF00" }, e.embed);
    expect(p.title).toBe(e.embed.title);
    expect(p.fields).toEqual([{ name: "a", value: "b", inline: true }, { name: "", value: "", inline: true }]);
  });
});
