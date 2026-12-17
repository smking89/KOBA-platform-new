/**
 * What the public KOBA API offers: scopes, webhook events, rate limits and every endpoint.
 * Browser-safe: the developer portal's docs and "Try it" panels read this, and so do the route checks.
 */

export const API_VERSION = "v1";

export type ApiScope =
  | "maps:read"
  | "catalog:read"
  | "rankings:read"
  | "market:read"
  | "servers:read"
  | "servers:write"
  | "events";

export const API_SCOPES: { id: ApiScope; label: string; hint: string; needsOwner: boolean; ownerHint?: string }[] = [
  { id: "maps:read", label: "Maps", hint: "Render seed maps and read map info.", needsOwner: false },
  { id: "catalog:read", label: "Item and skin catalog", hint: "Console items, skins and killfeed placeholders.", needsOwner: false },
  { id: "rankings:read", label: "Rankings", hint: "KOBA Score leaderboards and player rank cards.", needsOwner: false },
  { id: "market:read", label: "Marketplace", hint: "Live kit listings and hashtags.", needsOwner: false },
  { id: "servers:read", label: "Servers", hint: "Public server info for servers running KOBAbot.", needsOwner: false },
  { id: "servers:write", label: "Change a server", hint: "Post in-game announcements. The server owner must approve your app first.", needsOwner: true, ownerHint: "Add in-game announcements to your servers." },
  { id: "events", label: "Server events", hint: "Webhooks for a server's kills, purchases and more. The server owner must approve your app first.", needsOwner: true, ownerHint: "Get your server's kills and shop purchases as they happen." },
];

export const OWNER_SCOPES: ApiScope[] = API_SCOPES.filter((s) => s.needsOwner).map((s) => s.id);

/** "Login with KOBA" scopes. */
export const OAUTH_SCOPES = [
  { id: "identify", hint: "Your Discord name and picture." },
  { id: "rank", hint: "Your linked gamertag and KOBA Score." },
  { id: "messages", hint: "Read and send your KOBA direct messages, and manage who can message you." },
  { id: "identity", hint: "See and verify your linked Xbox and PlayStation names." },
  { id: "astro", hint: "Your KOBA Astro: daily check-ins, free spins and the card looks you wear." },
] as const;

export type WebhookEvent = "kill" | "purchase" | "market.order" | "rank.change" | "stream.live" | "server.wipe" | "giveaway.end" | "ping";

export const WEBHOOK_EVENTS: { id: WebhookEvent; label: string; live: boolean; sample: Record<string, unknown> }[] = [
  { id: "kill", label: "A player killed another player or an NPC", live: true, sample: { serverId: "srv_1", killer: "Kova_US", victim: "Bandit", weapon: "Assault Rifle", distance: 87, pvp: true } },
  { id: "purchase", label: "Someone bought from a shop", live: true, sample: { purchaseId: "pur_1", gamertag: "Kova_US", item: "Starter kit", price: 500, currency: "Scrap Coins" } },
  { id: "market.order", label: "One of your marketplace kits was paid for (goes to the seller's own apps)", live: true, sample: { orderId: "ord_1", listingId: "lst_1", gamertag: "Kova_US", amountCents: 499, currency: "usd" } },
  { id: "rank.change", label: "A player's KOBA Score changed", live: false, sample: { gamertag: "Kova_US", points: 18, score: 1218, tier: "Gold II" } },
  { id: "stream.live", label: "A linked streamer went live", live: false, sample: { platform: "twitch", channel: "kova_tv", title: "Wipe day!" } },
  { id: "server.wipe", label: "A server wiped", live: false, sample: { serverId: "srv_1", seed: 1203214132, size: 4000 } },
  { id: "giveaway.end", label: "A giveaway ended", live: false, sample: { giveawayId: "gw_1", winners: ["Kova_US"] } },
  { id: "ping", label: "Test event from the portal", live: true, sample: { hello: "from KOBA" } },
];

export const RATE_LIMITS = {
  /** Requests a minute per app. */
  free: 60,
  pro: 300,
  max: 1200,
  /** Calls without a key (the site's own pages) per address. */
  anonymous: 20,
} as const;

export type ApiParam = { name: string; in: "path" | "query" | "body"; type: "string" | "number" | "boolean"; required?: boolean; hint: string; example?: string };

export interface ApiEndpoint {
  id: string;
  group: "Maps" | "Catalog" | "Rankings" | "Marketplace" | "Servers" | "Account" | "Messages" | "Identity" | "Astro";
  method: "GET" | "POST";
  path: string;
  scope: ApiScope | "oauth";
  summary: string;
  params: ApiParam[];
  /** image/png for map renders. */
  returns?: "json" | "png";
}

export const API_ENDPOINTS: ApiEndpoint[] = [
  {
    id: "maps-render", group: "Maps", method: "GET", path: "/v1/maps/render", scope: "maps:read", returns: "png",
    summary: "A PNG of a seed drawn by KOBA's own generator. An approximate preview, not the game's exact map.",
    params: [
      { name: "seed", in: "query", type: "number", required: true, hint: "1 to 2147483647", example: "1203214132" },
      { name: "size", in: "query", type: "number", hint: "1000 to 4500, in steps of 500", example: "4000" },
      { name: "px", in: "query", type: "number", hint: "256 or 512", example: "512" },
      { name: "style", in: "query", type: "string", hint: "ingame, height, biomes or topo", example: "ingame" },
      { name: "preset", in: "query", type: "string", hint: "A terrain preset id", example: "default" },
      { name: "grid", in: "query", type: "boolean", hint: "0 hides the grid", example: "1" },
    ],
  },
  {
    id: "maps-info", group: "Maps", method: "GET", path: "/v1/maps/info", scope: "maps:read",
    summary: "Land share, biome mix and example monument spots for a seed.",
    params: [
      { name: "seed", in: "query", type: "number", required: true, hint: "1 to 2147483647", example: "1203214132" },
      { name: "size", in: "query", type: "number", hint: "1000 to 4500", example: "4000" },
    ],
  },
  {
    id: "items", group: "Catalog", method: "GET", path: "/v1/items", scope: "catalog:read",
    summary: "Console items with shortnames, categories and picture URLs.",
    params: [
      { name: "q", in: "query", type: "string", hint: "Search by name or shortname", example: "rifle" },
      { name: "category", in: "query", type: "string", hint: "weapons, ammo, tools…", example: "" },
      { name: "limit", in: "query", type: "number", hint: "1 to 500", example: "20" },
    ],
  },
  {
    id: "skins", group: "Catalog", method: "GET", path: "/v1/skins", scope: "catalog:read",
    summary: "Console store skins by item.",
    params: [
      { name: "shortname", in: "query", type: "string", hint: "Only skins for this item", example: "rifle.ak" },
      { name: "limit", in: "query", type: "number", hint: "1 to 500", example: "20" },
    ],
  },
  {
    id: "killfeed-placeholders", group: "Catalog", method: "GET", path: "/v1/killfeed/placeholders", scope: "catalog:read",
    summary: "Every killfeed placeholder and condition with a sample value.",
    params: [],
  },
  {
    id: "rankings", group: "Rankings", method: "GET", path: "/v1/rankings", scope: "rankings:read",
    summary: "The global KOBA Score leaderboard.",
    params: [{ name: "limit", in: "query", type: "number", hint: "1 to 100", example: "10" }],
  },
  {
    id: "ranking-player", group: "Rankings", method: "GET", path: "/v1/rankings/{gamertag}", scope: "rankings:read",
    summary: "One player's rank card: score, tier, level and fights.",
    params: [{ name: "gamertag", in: "path", type: "string", required: true, hint: "Console gamertag", example: "Kova_US" }],
  },
  {
    id: "market", group: "Marketplace", method: "GET", path: "/v1/market/listings", scope: "market:read",
    summary: "Live marketplace kits, newest or most sold first.",
    params: [
      { name: "q", in: "query", type: "string", hint: "Search text", example: "" },
      { name: "hashtag", in: "query", type: "string", hint: "Without the #", example: "pvp" },
      { name: "sort", in: "query", type: "string", hint: "new, top or price", example: "new" },
      { name: "limit", in: "query", type: "number", hint: "1 to 50", example: "10" },
    ],
  },
  {
    id: "servers", group: "Servers", method: "GET", path: "/v1/servers/{guildId}", scope: "servers:read",
    summary: "Public info for a Discord server running KOBAbot and its game servers.",
    params: [{ name: "guildId", in: "path", type: "string", required: true, hint: "Discord server id", example: "999" }],
  },
  {
    id: "servers-list", group: "Servers", method: "GET", path: "/v1/servers", scope: "servers:read",
    summary: "Server cards for every game server running KOBAbot that its owner shows in the KOBA app: name, community, map picture, players online, last wipe.",
    params: [{ name: "limit", in: "query", type: "number", hint: "1 to 100", example: "50" }],
  },
  {
    id: "servers-announce", group: "Servers", method: "POST", path: "/v1/servers/{guildId}/announcements", scope: "servers:write",
    summary: "Add a repeating in-game announcement. The owner must have approved your app.",
    params: [
      { name: "guildId", in: "path", type: "string", required: true, hint: "Discord server id", example: "999" },
      { name: "message", in: "body", type: "string", required: true, hint: "Up to 200 characters, no emojis", example: "Wipe tonight at 7 PM!" },
      { name: "everyMinutes", in: "body", type: "number", hint: "10 to 1440", example: "60" },
    ],
  },
  {
    id: "me", group: "Account", method: "GET", path: "/v1/me", scope: "oauth",
    summary: "The signed-in user, with a \"Login with KOBA\" access token. account_type is player or business (picked on first sign-in).",
    params: [],
  },
  {
    id: "id-get", group: "Identity", method: "GET", path: "/v1/me/identity", scope: "oauth",
    summary: "The player's verified Xbox and PlayStation names (the central KOBA identity), their newest in-game challenge, and the servers they can verify on. Needs the identity scope.",
    params: [],
  },
  {
    id: "id-start", group: "Identity", method: "POST", path: "/v1/me/identity", scope: "oauth",
    summary: "Start KOBA's in-game check: KOBA picks 3 random Quick Chat messages the player sends on that server within 10 minutes. Poll GET until status is verified. Needs the identity scope.",
    params: [
      { name: "platform", in: "body", type: "string", required: true, hint: "xbox or psn", example: "psn" },
      { name: "name", in: "body", type: "string", required: true, hint: "Gamertag or PSN name", example: "RustWolf" },
      { name: "server_id", in: "body", type: "string", required: true, hint: "From servers in GET /v1/me/identity" },
      { name: "source", in: "body", type: "string", hint: "app, rivals or web", example: "app" },
    ],
  },
  {
    id: "id-action", group: "Identity", method: "POST", path: "/v1/me/identity/{action}", scope: "oauth",
    summary: "cancel the running challenge, or unlink a platform (body: platform). Needs the identity scope.",
    params: [
      { name: "action", in: "path", type: "string", required: true, hint: "cancel or unlink", example: "cancel" },
      { name: "platform", in: "body", type: "string", hint: "For unlink: xbox or psn" },
    ],
  },
  {
    id: "astro-get", group: "Astro", method: "GET", path: "/v1/me/astro", scope: "oauth",
    summary: "The player's KOBA Astro: check-in streak, KOBA Points, free spins, boosts, shields, owned and worn card looks, the look catalogue and the wheel's odds. Needs the astro scope.",
    params: [{ name: "tz", in: "query", type: "string", hint: "The phone's time zone, so days count on the player's own clock", example: "America/Chicago" }],
  },
  {
    id: "astro-action", group: "Astro", method: "POST", path: "/v1/me/astro/{action}", scope: "oauth",
    summary: "checkin (once a day), spin (uses a free spin), equip (body: kind, id; id null takes it off) or boost. Answers with the new Astro state. Needs the astro scope.",
    params: [
      { name: "action", in: "path", type: "string", required: true, hint: "checkin, spin, equip or boost", example: "checkin" },
      { name: "tz", in: "body", type: "string", hint: "For checkin: the phone's time zone", example: "America/Chicago" },
      { name: "kind", in: "body", type: "string", hint: "For equip: frame, name, ring or background" },
      { name: "id", in: "body", type: "string", hint: "For equip: a look id from looks" },
    ],
  },
  {
    id: "dm-list", group: "Messages", method: "GET", path: "/v1/me/messages", scope: "oauth",
    summary: "The signed-in player's chats, newest first, with unread flags. Needs the messages scope. Players are KOBA @handles.",
    params: [],
  },
  {
    id: "dm-open", group: "Messages", method: "POST", path: "/v1/me/messages", scope: "oauth",
    summary: "Open (or find) the chat with a player by their KOBA @handle. Needs the messages scope.",
    params: [{ name: "to", in: "body", type: "string", required: true, hint: "Their KOBA @handle", example: "rustwolf" }],
  },
  {
    id: "dm-read", group: "Messages", method: "GET", path: "/v1/me/messages/{chatId}", scope: "oauth",
    summary: "One chat's messages, oldest first (50 at a time). Reading the newest page marks the chat read everywhere. Needs the messages scope.",
    params: [
      { name: "chatId", in: "path", type: "string", required: true, hint: "From the chat list" },
      { name: "before", in: "query", type: "string", hint: "ISO time: older messages than this" },
    ],
  },
  {
    id: "dm-send", group: "Messages", method: "POST", path: "/v1/me/messages/{chatId}", scope: "oauth",
    summary: "Send text (up to 1,000 characters) and/or one GIF or sticker from /v1/gifs. Needs the messages scope.",
    params: [
      { name: "chatId", in: "path", type: "string", required: true, hint: "From the chat list" },
      { name: "text", in: "body", type: "string", hint: "The message" },
      { name: "gif", in: "body", type: "string", hint: "A whole item from /v1/gifs (object)" },
    ],
  },
  {
    id: "dm-action", group: "Messages", method: "POST", path: "/v1/me/messages/{chatId}/{action}", scope: "oauth",
    summary: "unsend or report a message (body: messageId, reason), or block / unblock the other player. Needs the messages scope.",
    params: [
      { name: "chatId", in: "path", type: "string", required: true, hint: "From the chat list" },
      { name: "action", in: "path", type: "string", required: true, hint: "unsend, report, block or unblock", example: "block" },
      { name: "messageId", in: "body", type: "string", hint: "For unsend and report" },
      { name: "reason", in: "body", type: "string", hint: "For report" },
    ],
  },
  {
    id: "dm-unread", group: "Messages", method: "GET", path: "/v1/me/messages/unread", scope: "oauth",
    summary: "How many chats have unread messages, for app badges. Needs the messages scope.",
    params: [],
  },
  {
    id: "dm-settings", group: "Messages", method: "POST", path: "/v1/me/messages/settings", scope: "oauth",
    summary: "Who can start a chat with the player: everyone or nobody. GET returns the current setting. Needs the messages scope.",
    params: [{ name: "allow", in: "body", type: "string", hint: "everyone or nobody", example: "everyone" }],
  },
  {
    id: "gifs", group: "Messages", method: "GET", path: "/v1/gifs", scope: "oauth",
    summary: "GIF and sticker search powered by KLIPY (trending when q is empty). Show \"Powered by KLIPY\" in your picker. Needs the messages scope.",
    params: [
      { name: "kind", in: "query", type: "string", hint: "gif or sticker", example: "gif" },
      { name: "q", in: "query", type: "string", hint: "Search words", example: "gg" },
      { name: "page", in: "query", type: "number", hint: "1 to 20", example: "1" },
    ],
  },
];

export function endpointPath(e: ApiEndpoint, values: Record<string, string>) {
  return e.path.replace(/\{(\w+)\}/g, (_, k: string) => encodeURIComponent(values[k] ?? ""));
}
