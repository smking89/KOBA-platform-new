/**
 * The KOBA wiki: every feature, in plain words. Add an article here when a feature ships, and flip
 * `soon` off when it goes live. Bodies use a tiny markdown: paragraphs, "- " lists, "## " headings,
 * `code`, **bold** and [links](/path). `{dev}` in a link becomes the developer portal's address.
 */
import type { IconName } from "@/components/Icon";

export interface WikiArticle {
  slug: string;
  title: string;
  summary: string;
  /** Planned but not built yet. */
  soon?: boolean;
  keywords?: string;
  body: string;
}

export interface WikiSection {
  id: string;
  title: string;
  icon: IconName;
  articles: WikiArticle[];
}

export const WIKI: WikiSection[] = [
  {
    id: "start",
    title: "Getting started",
    icon: "home",
    articles: [
      {
        slug: "what-is-koba",
        title: "What KOBA is",
        summary: "A Discord bot, a dashboard and free tools for Rust Console Edition servers.",
        keywords: "kobabot intro overview rce console",
        body: `KOBA is built for **Rust Console Edition** (RCE) servers. It has three parts:

- **KOBAbot**, the Discord bot: shops, currencies, games, killfeed, rankings and panels with buttons.
- **The dashboard** at koba.games: set everything up from your phone or computer.
- **Free public tools**: the [kit builder](/kits), the [marketplace](/market), [KOBA Maps](/maps) and the [tools](/tools).

KOBA is an unofficial fan project, not affiliated with or endorsed by Facepunch Studios.`,
      },
      {
        slug: "server-setup",
        title: "Set up your server",
        summary: "Invite the bot, connect your game server, then make a currency and a shop.",
        keywords: "install invite rcon connect setup wizard",
        body: `## 1. Invite KOBAbot
Sign in at koba.games with Discord and pick your server. You need **Manage Server** in that Discord.

## 2. Connect your game server
On **Servers**, add your server's IP, RCON port and RCON password (from your host's panel, such as G-Portal or Nitrado). The password is encrypted before it is saved and never shown again. Use **Test** to check the connection.

## 3. Money and a shop
Make a currency on **Money**, then a shop on **Shops**, and add items by picture: no shortnames to type.

## 4. Panels in Discord
In Discord run \`/panel player\` and \`/panel shop\` in the channels you want. Players use the buttons; slash commands are there as a backup.`,
      },
      {
        slug: "link-gamertag",
        title: "Link your gamertag",
        summary: "Players link their console gamertag so purchases and rewards reach them in game.",
        keywords: "link gamertag xbox psn player",
        body: `Players press **Link gamertag** on the player panel, or run \`/link\`. Shop items, kill rewards and kits are delivered to the linked gamertag over RCON.

A gamertag can be linked to one Discord member per server. Staff can fix a wrong link from the staff panel.`,
      },
      {
        slug: "public-pages",
        title: "Public pages",
        summary: "Pages for players, servers and clans with your own avatar, banner and social links.",
        keywords: "profile page avatar banner gif socials links twitch kick youtube tiktok",
        body: `Every player, server and clan can have a Linktree-style public page: banner, round avatar, name, about text, social logos and big link buttons you order yourself. Under the header sit cards built from real data: score and ranking, progression, combat or server stats, badges, leaderboards, history, achievements, clans and servers. Server pages add a live-map button for each game server and a card to copy each server's name for the in-game server list.

## Where to edit
- Players: [My public page](/me/profile). Your page is at koba.games/p/your-name.
- Servers: dashboard, **Public page**. Your page is at koba.games/s/your-server and shows your game servers with their live maps.
- Clans: the leader, or a rank allowed to edit the clan, from My clan > Edit clan page.

## Pictures
- Avatars: JPEG, PNG or GIF, at least 128 x 128 pixels, at most 4096 x 4096 and 4 MB. Shown square.
- Banners: JPEG, PNG or GIF, at least 960 x 240 pixels, at most 6000 x 6000 and 8 MB. Shown 3:1, so wide pictures fit best.
- Animated GIFs stay animated (up to 200 frames). WebP works too.
- Every picture is virus-scanned and redrawn by KOBA before it shows.

## Social links
X, Kick, Twitch, TikTok, YouTube, Instagram, Snapchat, Facebook, Discord and a website. Paste a full link or just your name. Each one shows its real logo on your page.`,
      },
    ],
  },
  {
    id: "bot",
    title: "Bot features",
    icon: "games",
    articles: [
      {
        slug: "currencies",
        title: "Currencies",
        summary: "As many virtual currencies as you like, each with its own rules.",
        keywords: "money coins balance wallet daily pay economy",
        body: `Each server can have several currencies: an everyday one, an event one, a VIP one. Each has its own name, icon, starting balance, daily reward and optional cap.

Players check with \`/balance\`, claim \`/daily\` and send coins with \`/pay\`. Staff use \`/economy give\` and \`/economy take\`; every change is logged.

All KOBA currencies are virtual. They can't be bought or cashed out for real money.`,
      },
      {
        slug: "shops",
        title: "Shops and delivery",
        summary: "Several shops per server, items picked by picture, delivered in game.",
        keywords: "shop buy items kits stock delivery bag",
        body: `Make as many shops as you need, each with its own categories, prices and currencies. Add Rust items from the built-in console list by picture, or custom items that run commands.

When a player buys, KOBA sends the items in game over RCON. If auto-delivery is off or the player is offline, items wait in their **bag** (\`/bag\`) until they claim them.`,
      },
      {
        slug: "games",
        title: "Games",
        summary: "23 games with virtual coins: casino classics, crash, mines, loot boxes, item spin, and group games like jackpot and trivia.",
        keywords: "casino coinflip duel dice slots blackjack wheel roulette peg drop plinko crash mines scratch tower minefield defuse range loot box item spin lucky ticket last card jackpot raffle heist trivia bet",
        body: `Players play with the server's virtual currency only. Owners turn each game on or off and set bets, limits and channels on **Games**.

**Solo games** (only the player sees them): coin flip, dice, slots, blackjack, wheel, roulette, Peg Drop, crash, mines, scratch card, tower, minefield, defuse, range, loot box, lucky ticket and Last Card (KOBA's own card game against the dealer).

**Item spin** costs the game's min bet and always wins a real Rust item. It goes to the player's bag (\`/bag\`) to claim on a server. Explosives and tier 3 guns only drop if the owner turns them on.

**Group games** are posted in the channel for everyone: duel (one on one), jackpot (bigger share, better odds), raffle (buy tickets, one wins), heist (bigger crews have better odds) and trivia (first right answer wins). A round with fewer than two players gives everyone their coins back.

- Open the Games panel, or use \`/play game\` and pick one.
- Odds are checked for every game: each one gives back about 97% to 98% of what is bet over time, before your house edge, so coins don't flood the economy.
- Games with moves (mines, tower, crash...) finish on their own if left: cash-out games pay what you had, so no bet is ever stuck.
- Owners can upload their own game art. Every upload is virus-scanned.`,
      },
      {
        slug: "killfeed",
        title: "Killfeed and placeholders",
        summary: "Kills posted in Discord and in game, with your own templates.",
        keywords: "killfeed kills pvp pve placeholders template streak steal",
        body: `KOBA reads kills from your server's log and posts them in a Discord channel and, if you like, in game chat.

Write your own message with placeholders like \`{KillerPlayerName}\`, \`{VictimPlayerName}\`, \`{Weapon}\`, \`{Distance}\` and \`{KillerCurrentStreak}\`, and conditions like \`{if:Weapon} … {/if}\`. The **Killfeed** page lists every placeholder with a live preview.

Options: reward the killer, let them steal a share of the victim's coins, and show or hide NPC kills.`,
      },
      {
        slug: "rankings",
        title: "KOBA Score and rankings",
        summary: "One score per gamertag across every KOBA server, with tiers and seasons.",
        keywords: "rank score elo tier season leaderboard top",
        body: `Ranked PvP kills move a player's **KOBA Score**. Beating a stronger player earns more; kill farming the same player earns less and is flagged for review.

Scores have tiers (Bronze up to KOBA Elite), levels from XP, and seasons with a soft reset. \`/top\` shows the leaderboard. Owners can mark creative or boosted servers as unranked.`,
      },
      {
        slug: "zorp-orp",
        title: "ZORP and ORP",
        summary: "Raid protection: server-wide zones, or players turning it on for themselves.",
        keywords: "zorp orp offline raid protection zones",
        body: `**ZORP** is server-wide: zones where building damage is off during the hours you choose.

**ORP** (offline raid protection) is per player: each player turns it on from the player panel or their dashboard. Owners set the rules on **ZORP and ORP**.`,
      },
      {
        slug: "messages",
        title: "Messages and broadcasts",
        summary: "Every message KOBA sends can be turned off or rewritten, in game and in Discord.",
        keywords: "messages templates broadcast announcement in-game chat embed",
        body: `Each event has two messages: an **in-game** one (styled text, no emojis, since game chat can't show them) and a **Discord** one (embed with colour, title and fields). Change or turn off any of them on **Messages**.

**Broadcasts** repeat a message in game every so many minutes, on one server or all of them.`,
      },
      {
        slug: "templates",
        title: "Server templates and modules",
        summary: "Build your Discord's channels and roles from modules, then add or remove one at a time.",
        keywords: "templates modules roles channels categories wizard",
        body: `Pick a set (Starter, Full RCE Server, PvP and clans, PvE and chill, Network, Partner Hub, Streamer) or choose modules yourself: Core, Support, Economy, Games, PvP, Community, Progress, Partners, Creator and Staff.

The wizard shows a preview before anything changes, and you can add or remove one module later.`,
      },
      {
        slug: "backup",
        title: "Backup and restore",
        summary: "Download your whole setup as one file and restore it any time.",
        keywords: "backup restore export import",
        body: `**Backup** downloads your server layout and bot settings: currencies, shops, kits (with item shortnames), messages and their pictures. Restoring checks the file first and shows what will change.`,
      },
      { slug: "lfg", title: "LFG", summary: "Find teammates for raids and wipes.", soon: true, keywords: "looking for group team squad", body: "Coming soon: post what you're looking for and get matched with players on your server." },
      {
        slug: "clans",
        title: "Clans",
        summary: "Make or join a clan, ranks with badges and permissions, and the clan's public page.",
        keywords: "clan tag rank badges join code invite request leader officer roster",
        body: `Open My clan (koba.games/me/clan) to make a clan (name, 2 to 5 letter tag, region, size up to 50) or join one. A player is in one clan at a time.

## Joining
- With the clan's 4-digit code. The leader can make a new code at any time.
- By invite: officers invite by gamertag or page address, and the invite shows on the player's My clan page.
- By asking: press Ask to join on the clan's public page, and a rank allowed to answer requests accepts or turns it down.

## Ranks
Clans start with Leader, Officer, Member and Recruit. The leader renames, adds (up to 10) or deletes ranks, picks each rank's badge and sets what it can do: invite, answer requests, remove members, promote and demote, make a new code, edit the clan and its page. Members can only manage ranks below their own.

## Clan score and page
The clan score is the sum of members' KOBA Scores, and the clan leaderboard ranks clans by it, worldwide and by region. The clan's public page shows the score, progression, performance, badges, roster, achievements, recruitment, servers and rankings.`,
      },
      { slug: "battle-pass", title: "Battle pass", summary: "A free track and a VIP track with badges.", soon: true, keywords: "battlepass season tiers vip", body: "Coming soon: seasonal tiers with a free track and an optional VIP track. VIP perks are cosmetic or quality of life only." },
      { slug: "giveaways", title: "Giveaways", summary: "Run giveaways with entries and fair draws.", soon: true, keywords: "giveaway raffle prize", body: "Coming soon." },
      { slug: "tickets", title: "Tickets", summary: "Private support threads for players and staff.", soon: true, keywords: "support ticket help", body: "Coming soon." },
      {
        slug: "streaming",
        title: "Streaming",
        summary: "Twitch, Kick and YouTube go-live alerts and watch rewards.",
        soon: true,
        keywords: "twitch kick youtube stream live alerts rewards",
        body: "Coming soon: streamers link their channel with one button; KOBA posts when they go live and can reward viewers for watching.",
      },
      { slug: "partnerships", title: "Partnerships", summary: "Team up with other servers and share an event currency.", soon: true, keywords: "partner network shared currency referral", body: "Coming soon: a partner feed, shared currencies both servers agree on, and cross-server events." },
    ],
  },
  {
    id: "market",
    title: "Marketplace and kit builder",
    icon: "market",
    articles: [
      {
        slug: "kit-builder",
        title: "Kit builder",
        summary: "Build a kit by picture and copy the console kit commands. No login needed.",
        keywords: "kit builder kits commands skins gear belt inventory",
        body: `Open the [kit builder](/kits), tap a slot and pick items by picture: gear, inventory and belt, like the in-game layout. Set amounts and skins, then copy the commands for the console kit manager.

Owners can connect their server with RCON to pull all their kits and publish them on the marketplace.`,
      },
      {
        slug: "marketplace",
        title: "Marketplace",
        summary: "Kits from every RCE server in one place. Swipe right to save, left to skip.",
        keywords: "marketplace buy sell kits stripe cart",
        body: `The [marketplace](/market) lists kits from every server. Swipe through them or switch to the grid, add kits to your cart, and pay by card.

Sellers get paid through their own Stripe account after the kit is delivered. If a kit can't be delivered, that part of the order is refunded. Listings can have up to 4 hashtags and can tag players, shops and clans.`,
      },
    ],
  },
  {
    id: "maps",
    title: "Maps",
    icon: "map",
    articles: [
      {
        slug: "maps",
        title: "Maps: seeds, sizes and world generation",
        summary: "Seed and size, the grid, boot commands, noise settings, sea level and monuments.",
        keywords: "map seed size grid boot commands terrain noise ocean monuments world generation",
        body: "",
      },
      {
        slug: "live-map",
        title: "Live server map: monuments and events",
        summary: "Real monument spots and live events on your server's own map picture.",
        keywords: "monuments events cargo heli helicopter chinook airdrop oil rig bradley crate custom event live map timer",
        body: `Upload your map picture on **Servers** and line up the grid once. KOBA then shows your server's real map with:

- **Monuments**, read from your server with \`world.monuments\` every day (your RCON login needs Owner level). Use **Read monuments now** after a wipe.
- **Live events**: Cargo Ship, Patrol Helicopter, Chinook, airdrops, Small and Large Oil Rig crates, Bradley and heli kills, and Halloween, Christmas and Easter.
- **Your own KOBA events**: tap the map to place a marker, set a start time and how long it lasts. KOBA counts down and announces it in Discord and in game with your **Event starts** message.

Players see it on the server's page under [KOBA Maps servers](/maps/servers) while ranking is on. Seed previews drawn by KOBA Maps are approximate, so real pins only go on your uploaded map.`,
      },
      {
        slug: "wipe-sync",
        title: "Wipe sync and wipe posts",
        summary: "KOBA spots each wipe, reads the new seed and monuments, and posts the map to Discord.",
        keywords: "wipe sync save seed world size monuments spawned discord post synced",
        body: `KOBA reads \`serverinfo\` every 5 minutes. When the save time changes, the server has wiped. KOBA then reads \`server.seed\`, \`server.worldsize\` and \`zones.listmonumentkillzones\` (the monuments that spawned this wipe).

- **Wipe post**: turn it on under **Messages > Wipes > New wipe** and pick a channel. It posts the seed, size, the monuments that spawned and KOBA's drawing of the map with them marked. It goes out once the monuments are read, or after 30 minutes with what KOBA has.
- **This wipe** on your public server page shows when it wiped, the seed and size, the monument list and a **Synced 2m ago** badge (the last time KOBA read your console).

The first save KOBA sees is only a starting point, so nothing is posted until the next wipe. KOBA's map is its own drawing from the seed, so it is approximate.

Want wipes from other servers too, or on your website? KOBA's [Wipe Alerts]({dev}/official/wipe-alerts) app follows any KOBA server and posts its wipes in any Discord channel, or sends them to your site.`,
      },
      {
        slug: "map-builder",
        title: "Map builder",
        summary: "Describe a map in a few words and get the world generation boot commands.",
        keywords: "map builder custom map prompt snowy desert mountains rivers roads boot commands generate",
        body: `Open the [map builder](/maps/builder) and describe what you want, like "big snowy island with lots of rivers and mountains". KOBA turns it into the official world generation boot commands and draws an approximate preview.

- It understands biomes (snowy, desert, green, tundra, even biomes), mountains, hills or flat, rivers, lakes, roads, small or big islands, many islands, a flooded coast and rocky coasts, plus sizes like "4k".
- Pick your host (G-Portal or Nitrado), then paste the commands into its custom boot commands box with the seed and size, and restart.
- Pick the monuments you want. Keep only those selected in your host's Land Monuments and Offshore Monuments lists (G-Portal: Map settings; Nitrado: server settings): they get a higher chance to spawn, but it isn't guaranteed, and fewer selections improve the chance. If a monument doesn't show in game, press **Refresh map** in the map builder for a new seed with the same settings, and put that seed in your panel.`,
      },
      {
        slug: "koba-maps-tools",
        title: "KOBA Maps tools",
        summary: "Single map, presets, shape finder, discover, saved maps and server maps.",
        keywords: "maps discover shape presets watermark",
        body: `[KOBA Maps](/maps) draws seeds with KOBA's own generator. It shows the style of a seed and what each setting does, but **it won't match the game's map exactly**, so previews are labelled approximate.

- **Presets**: ready-made terrain settings.
- **Shape**: draw a shape and find seeds that look like it.
- **Discover**: a new random map every minute.
- **Your maps**: maps you saved on this device.

Every map carries the faded KOBA flame in the bottom right. Pro and Max servers can use their own mark and set its size, see-through level and position under **Map watermark**.`,
      },
    ],
  },
  {
    id: "rivals",
    title: "Rivals",
    icon: "users",
    articles: [
      {
        slug: "rivals",
        title: "KOBA Rivals",
        summary: "Find teammates and rivals for Rust Console, at rivals.koba.games.",
        keywords: "rivals teammates squads app pwa",
        body: `KOBA Rivals is a web app for Rust Console players at rivals.koba.games: swipe through players and squads, match, and chat. Your KOBA Score and gamertag show on your card. Phone apps come later.`,
      },
    ],
  },
  {
    id: "plans",
    title: "Plans and billing",
    icon: "dollar",
    articles: [
      {
        slug: "plans",
        title: "Basic, Pro and Max",
        summary: "What each plan includes, and how loyalty badges work.",
        keywords: "plans pricing pro max basic billing subscription lifetime founder loyalty badges",
        body: `- **Basic** is free.
- **Pro** and **Max** add higher limits and extras such as your own map watermark and higher developer API limits. Pay monthly, every 3 or 6 months, yearly, or once for a Founder lifetime plan.
- **Extra game server** add-on for networks.

Owners with an active paid Pro or Max plan earn loyalty badges. Basic and trials don't. Paid perks are cosmetic or quality of life: they never sell in-game advantages.

Billing in the dashboard is being finished; until then every server is on Basic.`,
      },
    ],
  },
  {
    id: "rce",
    title: "RCE commands and world-gen",
    icon: "terminal",
    articles: [
      {
        slug: "rce-commands",
        title: "RCE console commands",
        summary: "Where to find the official list of Rust Console Edition server commands.",
        keywords: "commands rcon console say kit inventory give",
        body: `The source of truth is the official [RCE community server guide](https://rust-console-edition.gitbook.io/community-servers). KOBA sends commands for you (deliveries, kits, announcements), so most owners never type one.

KOBA's free [log parser generator](/tools/parser) and [terrain editor](/tools/terrain) help with the rest.`,
      },
      {
        slug: "developers",
        title: "For developers",
        summary: "APIs, webhooks, Login with KOBA and SDKs live on KOBA Developers.",
        keywords: "api developer sdk webhook oauth official apps widget embed iframe live map wipe alerts rankings leaderboard",
        body: `Building a bot or website? Everything is on [KOBA Developers]({dev}/): free API keys, the [API reference]({dev}/reference) with Try it, [webhooks]({dev}/webhooks), [Login with KOBA]({dev}/oauth) and [JavaScript and Python SDKs]({dev}/sdks).

No coding needed for KOBA's [official apps]({dev}/official): the **Live Map** widget (your map, this wipe's monuments and live events on any site), **Wipe Alerts** (wipes posted to any Discord channel) and the **Rankings** widget (top players, clans or servers). Pick your options, copy one line and paste it on your site.`,
      },
    ],
  },
];

export function allArticles() {
  return WIKI.flatMap((s) => s.articles.map((a) => ({ ...a, section: s })));
}

export function findArticle(slug: string) {
  return allArticles().find((a) => a.slug === slug);
}

/** What the search box searches, kept small for a fast page. */
export function searchIndex() {
  return allArticles().map((a) => ({
    slug: a.slug,
    title: a.title,
    section: a.section.title,
    summary: a.summary,
    soon: !!a.soon,
    text: `${a.title} ${a.summary} ${a.keywords ?? ""} ${a.body.replace(/[`*#[\]()]/g, " ")}`.toLowerCase().replace(/\s+/g, " "),
  }));
}
