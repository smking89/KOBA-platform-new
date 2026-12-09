import type { IconName } from "@/components/Icon";

/**
 * KOBA's own apps, listed on developer.koba.games under Official apps. The first three are built only on the public
 * API and webhooks, and each listing has a short "how it's built" guide so developers can copy the approach.
 */

export type GuideStep = { title: string; text: string; code?: { label: string; body: string } };

export interface OfficialApp {
  slug: string;
  name: string;
  tagline: string;
  icon: IconName;
  /** Widget = an iframe for any site; Webhook = events sent to Discord or a site; Product = a KOBA app; API = for developers. */
  kind: "Widget" | "Webhook" | "Product" | "API";
  /** New ones carry a NEW pill. */
  isNew?: boolean;
  about: string[];
  features: string[];
  /** Endpoints and events it uses, shown as chips. */
  uses: string[];
  /** Where to open it, for apps that live elsewhere (main site paths start with /). */
  open?: { label: string; href: string };
  guide: (u: { api: string; web: string }) => GuideStep[];
}

export const OFFICIAL_APPS: OfficialApp[] = [
  {
    slug: "live-map",
    name: "KOBA Live Map",
    tagline: "Your server's map on any website, with this wipe's monuments and live events.",
    icon: "map",
    kind: "Widget",
    isNew: true,
    about: [
      "Drop one line of code on your website and your players see your server's map, which monuments spawned this wipe, and events like cargo, heli and oil rig as they happen.",
      "If the owner uploaded the server's real map picture, it shows real monument positions and live event markers. If not, it shows KOBA's drawing of the seed with this wipe's monuments marked.",
    ],
    features: ["Updates on its own every 30 seconds", "\"Synced 2m ago\" badge so players know it's live", "Seed, size and when it wiped", "Works on phones, fits any width"],
    uses: ["GET /v1/maps/servers/{serverId}", "GET /v1/maps/render"],
    guide: ({ api, web }) => [
      { title: "Get the server's map data", text: "One call returns the map picture, its calibration, real monument positions, live events and the current wipe.", code: { label: "Request", body: `curl ${api}/v1/maps/servers/SERVER_ID \\\n  -H "Authorization: Bearer kb_live_..."` } },
      {
        title: "Turn world positions into map positions",
        text: "Monuments and events come in game metres (x east, z north, 0,0 in the middle). The picture may have an empty border, so scale inside it.",
        code: { label: "JavaScript", body: `const inner = 1 - 2 * map.border;\nconst toMap = (x, z) => ({\n  left: (map.border + ((x + map.worldSize / 2) / map.worldSize) * inner) * 100 + "%",\n  top:  (map.border + ((map.worldSize / 2 - z) / map.worldSize) * inner) * 100 + "%",\n});` },
      },
      { title: "Draw pins over the picture", text: "Put the picture in a box with position: relative, then place each monument and event with the percentages above. Ask again every 30 seconds for new events." },
      { title: "Show how fresh it is", text: "wipe.synced says when KOBA last read the server (\"2m ago\"). Show it so players trust the map." },
      { title: "Or skip all that", text: "KOBA's ready-made widget does all of this. Paste it anywhere:", code: { label: "HTML", body: `<iframe src="${web}/embed/map/SERVER_ID"\n  width="100%" height="720" style="border:0;border-radius:16px"\n  loading="lazy" title="Live map"></iframe>` } },
    ],
  },
  {
    slug: "wipe-alerts",
    name: "Wipe Alerts",
    tagline: "A message in any Discord channel, or a signed webhook to your site, the moment a server wipes.",
    icon: "broadcast",
    kind: "Webhook",
    isNew: true,
    about: [
      "Follow any KOBA server and get its wipes where you want them: a Discord channel (paste a channel webhook link) or your own website (a signed webhook).",
      "Each alert has the seed, the map size, the monuments that spawned and KOBA's map picture. It uses KOBA's wipe sync, which reads the server's save time, so nobody has to post it by hand.",
    ],
    features: ["Discord: ready-made message with the map picture", "Websites: signed JSON, retried for 12 hours", "Follow up to 25 servers per alert", "No approval needed: wipes are public"],
    uses: ["server.wipe webhook", "GET /v1/servers/{guildId}/wipes"],
    guide: ({ api, web }) => [
      { title: "Listen for server.wipe", text: "Make a webhook on your app with the server.wipe event and the Discord server ids you want to follow. Wipes are public, so no owner approval is needed." },
      {
        title: "What arrives",
        text: "KOBA posts JSON like this, signed with your webhook's secret. Check KOBA-Signature the same way as every other KOBA webhook.",
        code: { label: "server.wipe", body: JSON.stringify({ id: "evt_…", type: "server.wipe", guildId: "123456789012345678", createdAt: "2026-12-08T18:02:00.000Z", data: { serverId: "srv_1", serverName: "KOBA EU 2x", seed: 1203214132, size: 4000, wipedAt: "2026-12-08T18:00:00.000Z", monuments: ["Launch Site", "Oil Rig"], mapImageUrl: `${web}/api/maps/wipe/…`, mapLink: `${web}/maps?seed=1203214132&size=4000` } }, null, 2) },
      },
      { title: "Discord links get a Discord message", text: "If the webhook URL is a Discord channel webhook (discord.com/api/webhooks/…), KOBA sends a finished Discord message with the map picture instead of raw JSON. Mentions are switched off, so it can never ping @everyone." },
      { title: "Show the current wipe on your site", text: "For a page that always shows the latest wipe, read it when the page loads:", code: { label: "Request", body: `curl ${api}/v1/servers/GUILD_ID/wipes \\\n  -H "Authorization: Bearer kb_live_..."` } },
      { title: "Or use the wipe card", text: "A ready-made card that shows the current wipe and updates on its own:", code: { label: "HTML", body: `<iframe src="${web}/embed/wipe/SERVER_ID"\n  width="100%" height="260" style="border:0;border-radius:16px"\n  loading="lazy" title="Wipe info"></iframe>` } },
    ],
  },
  {
    slug: "rankings",
    name: "Rankings Widget",
    tagline: "Top players, clans or servers by KOBA Score, on your site or stream.",
    icon: "jackpot",
    kind: "Widget",
    isNew: true,
    about: [
      "Show KOBA's leaderboards anywhere: the top players by KOBA Score, the top clans (their members' scores added up) or the top-rated servers.",
      "Pick how many rows and, for clans, a region. It refreshes every minute, and names link to public KOBA pages when they have one.",
    ],
    features: ["Players, clans or servers", "Top 5 to top 25", "Clans by region (NA, EU, OCE, Asia / SA)", "Transparent option for stream overlays"],
    uses: ["GET /v1/rankings", "GET /v1/rankings?type=clans", "GET /v1/rankings?type=servers"],
    guide: ({ api, web }) => [
      { title: "Read the leaderboard", text: "type is players (the default), clans or servers. limit is 1 to 100. Answers are cached for a minute, so asking more often doesn't help.", code: { label: "Request", body: `curl "${api}/v1/rankings?type=clans&region=eu&limit=10" \\\n  -H "Authorization: Bearer kb_live_..."` } },
      { title: "Draw the rows", text: "Each row has place, name, sub (tier, clan tag or server count), score and href (a KOBA page, or null). Put the KOBA site address in front of href to link it." },
      { title: "Keep your key on your server", text: "Call the API from your own server and send the rows to your page. Never put a kb_live_ key in browser code." },
      { title: "Or embed KOBA's", text: "The ready-made widget needs no key:", code: { label: "HTML", body: `<iframe src="${web}/embed/rankings?type=players&limit=10"\n  width="100%" height="560" style="border:0;border-radius:16px"\n  loading="lazy" title="KOBA rankings"></iframe>` } },
    ],
  },
  {
    slug: "kobabot",
    name: "KOBAbot",
    tagline: "The Discord bot for Rust Console servers: shops, currencies, killfeed, games and more.",
    icon: "plug",
    kind: "Product",
    about: ["KOBAbot connects your Rust Console Edition server to Discord: many shops and currencies, kits, killfeed, rankings, ZORP and ORP, 23 games, staff tools and timed messages, all set up from the dashboard.", "It sends the server events (kills, purchases, wipes) that apps on this portal can listen to."],
    features: ["Shops, kits and currencies", "Killfeed and KOBA Score", "Wipe sync and live events", "Phone-friendly dashboard"],
    uses: ["kill", "purchase", "server.wipe"],
    open: { label: "Open the dashboard", href: "/dashboard" },
    guide: () => [{ title: "Built by KOBA", text: "KOBAbot is KOBA's own app. It reads the server console, keeps the data the public API serves, and sends the webhook events your apps receive." }],
  },
  {
    slug: "website",
    name: "KOBA website",
    tagline: "koba.games: public player, clan and server pages, the marketplace and free tools.",
    icon: "home",
    kind: "Product",
    about: ["Public pages for players, clans and servers, the kit marketplace, KOBA Maps and free tools like the kit builder and text styler.", "Every public page reads the same data the API gives you."],
    features: ["Player, clan and server pages", "Kit marketplace", "KOBA Maps and map builder", "Kit builder and text styler"],
    uses: ["GET /v1/market/listings", "GET /v1/rankings"],
    open: { label: "Open koba.games", href: "/" },
    guide: () => [{ title: "Built by KOBA", text: "The website is KOBA's own app, on the same data as the public API." }],
  },
  {
    slug: "rivals",
    name: "KOBA Rivals",
    tagline: "Find teammates and rivals for Rust Console.",
    icon: "duel",
    kind: "Product",
    about: ["A web app for Rust Console players at rivals.koba.games: swipe through players and squads, match, and chat. Your KOBA Score and gamertag show on your card. Phone apps come later."],
    features: ["Player and squad cards", "KOBA Score on every card", "Chat with matches"],
    uses: ["Login with KOBA", "GET /v1/rankings/{gamertag}"],
    open: { label: "Open Rivals", href: "https://rivals.koba.games" },
    guide: () => [{ title: "Built by KOBA", text: "Rivals uses Login with KOBA so players sign in with one account, and reads rank cards from the rankings API." }],
  },
  {
    slug: "maps-api",
    name: "KOBA Maps API",
    tagline: "Draw any seed as a map picture, with land share, biomes and monument spots.",
    icon: "seed",
    kind: "API",
    about: ["The same map generator that powers KOBA Maps, as an API: send a seed and size, get a PNG back in four styles, or the map's facts as JSON.", "Pictures are KOBA's own drawing, an approximate preview, not the game's exact map."],
    features: ["4 styles: in game, height, biomes, topo", "256 or 512 pixel pictures", "Terrain presets", "Grid on or off"],
    uses: ["GET /v1/maps/render", "GET /v1/maps/info"],
    open: { label: "See the endpoints", href: "/reference#maps" },
    guide: ({ api }) => [{ title: "Your first map", text: "Ask for a seed and save the PNG:", code: { label: "Request", body: `curl "${api}/v1/maps/render?seed=1203214132&size=4000&px=512" \\\n  -H "Authorization: Bearer kb_live_..." -o map.png` } }],
  },
];

export const officialApp = (slug: string) => OFFICIAL_APPS.find((a) => a.slug === slug) ?? null;
