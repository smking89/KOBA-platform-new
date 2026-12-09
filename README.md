# KOBAbot

Discord bot and web dashboard for **Rust Console Edition** servers, by KOBA.

- **Many shops**, each with its own items, prices, role locks, stock, channel and log.
- **Many currencies** (Coins, Scrap, Halloween Tokens…). Any item can be priced in one or more of them.
- **No shortnames to type.** Owners pick from a built-in list of 447 console items by name and category; KOBAbot writes the `inventory.giveto` commands.
- **Panels first.** Players use buttons and dropdowns; every reply is private to them. Slash commands are a backup.
- **Mobile-first dashboard** in KOBA red, white and black, installable as an app.

© 2026 KOBA. All rights reserved.

## Layout

| Folder | What it is |
| --- | --- |
| `packages/core` | Database schema (Prisma + PostgreSQL), economy, shops, purchases, console item list, delivery commands, RCON client. Tested. |
| `apps/bot` | The Discord bot (discord.js): Player panel, Shop panels, slash commands, delivery loop. |
| `apps/web` | The website and dashboard (Next.js): Discord login, shops, item picker, currencies, servers, sales, item list. |

## Run it locally

1. Install Node 22+ and pnpm 10, then `pnpm install`.
2. Start Postgres: `docker compose up -d db`.
3. Copy `.env.example` to `.env` and fill it in:
   - Create an app at <https://discord.com/developers/applications>. Copy the **bot token**, **client ID** and **client secret**.
   - Under OAuth2, add the redirect `http://localhost:3000/api/auth/callback` (and your real domain later).
   - `SESSION_SECRET`: any long random string. `ENCRYPTION_KEY`: `openssl rand -base64 32`.
   - Optional, only for the features that need them: Stripe keys (marketplace checkout), and the Twitch, Kick and YouTube app keys (streaming). See the next section.
4. Create the tables: `pnpm db:generate && pnpm db:push`.
5. Start the bot: `pnpm dev:bot`. Start the dashboard: `pnpm dev:web`, then open <http://localhost:3000>.
6. Invite the bot from the dashboard (**Add KOBAbot**), then in Discord run `/panel player` and `/panel shop` where you want the panels.

## Plans for server owners

Sold per Discord server on koba.games. Price IDs are in `.env.example`; the catalog is `packages/core/src/plans.ts`.

| | Basic | Pro | Max |
| --- | --- | --- | --- |
| Monthly | Free | $9.99 | $17.99 |
| Every 3 months | | $26.99 | $47.99 |
| Every 6 months | | $49.99 | $89.99 |
| Yearly | | $99 | $179 |
| Founder, for life (limited) | | $179.99 | $299.99 |
| Discord + game servers | 1 + 1 | 1 + 1 | 2 + 3 |
| Extra game server | | $4.99/mo or $49.90/yr | $4.99/mo or $49.90/yr |

Extra game servers go on monthly or yearly plans only (Stripe keeps one billing period per subscription).

## Keys for deploy

Every key lives only in the server's `.env`, never in git or chat. `.env.example` lists them all.

| Service | Keys | Where to get them | Register these URLs |
| --- | --- | --- | --- |
| Discord | `DISCORD_TOKEN`, `DISCORD_CLIENT_ID`, `DISCORD_CLIENT_SECRET` | Discord Developer Portal | `<WEB_URL>/api/auth/callback` |
| Stripe | `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET` | Stripe dashboard, Connect turned on | Webhook `<WEB_URL>/api/stripe/webhook` (checkout.session.completed) |
| Twitch | `TWITCH_CLIENT_ID`, `TWITCH_CLIENT_SECRET`, `TWITCH_EVENTSUB_SECRET` (you make this one up) | dev.twitch.tv/console | `<WEB_URL>/api/stream/twitch/callback` |
| Kick | `KICK_CLIENT_ID`, `KICK_CLIENT_SECRET` | Kick account settings, Developer | `<WEB_URL>/api/stream/kick/callback`, webhook `<WEB_URL>/api/stream/kick/webhook` |
| YouTube | `YOUTUBE_CLIENT_ID`, `YOUTUBE_CLIENT_SECRET` | Google Cloud Console, YouTube Data API v3 on, OAuth client "Web" | `<WEB_URL>/api/stream/youtube/callback` |

Scopes: Twitch streamers grant `channel:bot` (for chat rewards); the KOBA Twitch bot account grants `user:read:chat user:write:chat user:bot` once. Kick: tick "Read user information" (`user:read`), "Read channel information" (`channel:read`), "Subscribe to events" (`events:subscribe`) and "Write to chat" (`chat:write`, needed to post claim codes in Kick chat) and "Read channel points rewards" (`channel:rewards:read`, so redemptions can trigger KOBA rewards). Leave "Read stream key" off: KOBA never asks for it. YouTube: `openid` and `https://www.googleapis.com/auth/youtube.readonly`.

## How a purchase works

1. A player opens a shop panel, picks a category, an item and a currency, then confirms.
2. In one database transaction KOBAbot checks role, stock, per-player limit and cooldown, takes the money and lowers stock. Parallel clicks can't overspend or oversell (covered by tests).
3. Game items go to the player's **bag**. They press **Claim** when online, or the shop can be set to deliver right away.
4. The bot sends the commands over RCON. A delivery that fails 3 times shows as **Failed** in the dashboard's Sales page, where staff can retry or refund.

## Commands

`/balance`, `/daily`, `/bag`, `/shop`, `/link`, `/pay`, `/panel player`, `/panel shop`, `/economy give|take` (staff).

## Tests

```
pnpm --filter @kobabot/core test
# include the database tests:
TEST_DATABASE_URL=postgresql://kobabot:kobabot@localhost:5432/kobabot_test pnpm --filter @kobabot/core test
```

## Not done yet / needs checking

- **RCON on a live RCE server is untested.** The client follows the standard Rust WebRCON protocol and is tested against a local fake server. Test it with your G-Portal or Nitrado details using **Test connection** on the Servers page.
- **Item pictures** are real Rust item images, looked up by shortname at `NEXT_PUBLIC_ITEM_IMAGE_BASE/<shortname>.png` (default: the RustLabs image CDN). If a picture fails to load, the category icon shows instead. KOBA loads the pictures from the CDN and does not host copies.
- **Gamertag linking** trusts what the player types. In-game verification is planned.
- If a delivery with several commands fails halfway and is retried, earlier commands run again.
- Phase 2+ features from the plan (killfeed, LFG, trading, templates and backups, kits, events) are not built yet.

## Panels, templates and backups

- **Panels** (post with `/panel player|staff|setup|shop`): Player (shop, balance, daily, bag, link, top players), Staff (give/take money, give item by picking it, refund, kick, ban, mute voice, say in-game; staff roles set in Settings), Setup wizard (progress checklist, apply a template, post panels).
- **Icons in Discord** are KOBAbot's own SVG icons, uploaded once as application emojis. Rebuild them with `pnpm emojis:build`; the bot re-uploads any icon whose picture changed on its next start.
- **Server templates** (dashboard → More → Templates): 6 prebuilt, plus save your own server or upload a file. Applying only adds roles, categories and channels that are missing; nothing is deleted. "KOBA Official HQ" only works in the guild set in `KOBA_OFFICIAL_GUILD_ID`.
- **Backups** (dashboard → More → Backup): one JSON file with the server layout and all bot config, roles and channels stored by name so it restores onto a new server. No RCON passwords or balances.
- Template and restore runs are done by the bot (the `GuildJob` table), so the bot needs Manage Roles, Manage Channels and Manage Server.
- Kick and ban use standard Rust console syntax (`kick`, `banid`) and still need checking on a live RCE server.

## Uploads are checked before they're used

Every file uploaded through the dashboard or Discord goes through `checkUpload` in `packages/core/src/uploads.ts`. It's held in memory and only used once it passes. The checks are:

- size and per-person hourly limits
- the real file type from its first bytes (PNG, JPEG, WebP, SVG, ZIP and JSON only, where each is expected)
- a ClamAV virus scan of the file and of every file inside a zip
- zip limits (50 files, 10 MB unpacked), a zip-bomb guard, no paths out of the folder, no zips inside zips
- pictures redrawn as fresh PNGs, and SVGs drawn with scripts and outside links refused
- template and backup JSON checked against their format

Every attempt goes to `UploadLog`, and refused ones also go to the server's audit log. With no scanner running, uploads are refused. `docker compose up` starts ClamAV on port 3310.

## Games (`/play`)

`/play` opens the Games panel, and every game, solo or multiplayer, starts from its buttons. There are no per-game commands.

Virtual currency only. Owners set currencies, min/max bet, cooldown, allowed channels, a 24-hour loss limit and a house edge (0 to 20%, taken from winnings only) per game in the dashboard.

| Game | How it pays | Paid back before the edge |
|---|---|---|
| Coin flip | 2x | 100% |
| Duel | Winner takes both bets | 100% |
| Dice (two dice) | Under 7 or over 7: 2.4x. Exactly 7: 6x | 100% |
| Slots (Rust loot reels) | Pair 1x to 5x, three of a kind 3.5x to 100x | about 98.5% |
| Wheel | 0x to 10x | 98% |
| Roulette (one zero) | Red/black/odd/even/halves 2x, dozens 3x, one number 36x | 97.3% |
| Plinko (8 rows) | 0.2x to 18x | about 98% |
| Blackjack (4 decks, dealer stands on 17, no splits) | Win 2x, blackjack 2.5x, push returns the bet | about 99% with good play |

The old bot's dice paid back only 83%, its slots 121% and its wheel 114%; those tables were retuned. Bets are taken when a round starts and live in the database, so a restart never loses one. A blackjack hand left alone for 10 minutes stands on its own.

## Credits

The console item list is built from the community [Rust Console Edition JSON files](https://github.com/ooovenenoso/Rust-Console-Edition-Commands-and-Functions-JSON), with display names matched from public Rust item data.

Battle pass badges: [Vector Ranks Pack](https://rhosgfx.itch.io/) by RhosGFX, CC0. Card and slot pictures use DejaVu Sans Bold (free licence, in `apps/bot/assets/fonts`).

Rust and all Rust item images are © Facepunch Studios. KOBAbot is an unofficial fan project, not affiliated with or endorsed by Facepunch. See the [Facepunch fan content guidelines](https://facepunch.com/legal/ugc).
