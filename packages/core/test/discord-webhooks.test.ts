import { describe, expect, it } from "vitest";
import { discordBody, isDiscordWebhook } from "../src/developer";

describe("Discord webhooks", () => {
  it("knows a Discord channel webhook link", () => {
    expect(isDiscordWebhook("https://discord.com/api/webhooks/123456/abc_DEF-1")).toBe(true);
    expect(isDiscordWebhook("https://ptb.discord.com/api/v10/webhooks/1/x")).toBe(true);
    expect(isDiscordWebhook("https://discordapp.com/api/webhooks/1/x")).toBe(true);
    expect(isDiscordWebhook("https://discord.com.evil.io/api/webhooks/1/x")).toBe(false);
    expect(isDiscordWebhook("https://discord.com/channels/1/2")).toBe(false);
    expect(isDiscordWebhook("http://discord.com/api/webhooks/1/x")).toBe(false);
  });

  it("turns events into a Discord message that can't ping anyone", () => {
    const p = { id: "evt_1", type: "kill", guildId: "1", createdAt: "2026-12-08T18:00:00.000Z", data: { killer: "@everyone", victim: "b", nested: { x: 1 } } };
    const b = discordBody("kill", p, "https://koba.games");
    expect(b.allowed_mentions).toEqual({ parse: [] });
    expect(b.avatar_url).toBe("https://koba.games/flame.png");
    expect(b.embeds[0]!.fields).toEqual([{ name: "killer", value: "@everyone", inline: true }, { name: "victim", value: "b", inline: true }]);
    const ping = discordBody("ping", { ...p, type: "ping", data: {} });
    expect(ping.embeds[0]!.title).toBe("KOBA test message");
    const wipe = discordBody("server.wipe", { ...p, type: "server.wipe", data: { serverName: "X", seed: null, monuments: [], mapImageUrl: "javascript:alert(1)" } });
    expect(wipe.embeds[0]!.image).toBeUndefined();
    expect(wipe.embeds[0]!.fields).toEqual([{ name: "Seed", value: "unknown", inline: true }, { name: "Size", value: "unknown", inline: true }]);
  });
});
