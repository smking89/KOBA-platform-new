import { safeText, splitVariants } from "./killfeed-template";
import { lengthCheck } from "./rich-text";

/**
 * Every message KOBAbot sends, grouped by feature. Each event has two separate messages:
 * - in-game (RCE chat): rich text only, NO emojis (the game can't show them);
 * - Discord embed: emojis, colour, title, description, fields, thumbnail, footer.
 * Browser-safe: no database access, so the dashboard editor imports it too.
 */

export interface MessagePlaceholder {
  key: string;
  sample: string;
}

export interface EmbedField {
  name: string;
  value: string;
  inline: boolean;
}

export interface EmbedConfig {
  title: string;
  description: string;
  /** #RRGGBB */
  color: string;
  fields: EmbedField[];
  /** "none", "player" (gamertag avatar is not available on console, so the KOBA flame), "server-map" or an https URL. */
  thumbnail: string;
  /** https URL, "wipe-map" (KOBA's map picture of this wipe, wipe posts only) or empty. */
  image: string;
  /** Shown before the KOBA footer line. */
  footer: string;
}

export interface MessageEvent {
  key: string;
  feature: FeatureId;
  label: string;
  hint: string;
  placeholders: MessagePlaceholder[];
  ingame: string;
  embed: EmbedConfig;
  ingameOn: boolean;
  discordOn: boolean;
  /** false = the feature that sends it is not built yet; the editor shows "Soon". */
  live: boolean;
}

export const MESSAGE_FEATURES = [
  { id: "players", label: "Join and leave", icon: "users" },
  { id: "link", label: "Account linking", icon: "link" },
  { id: "killfeed", label: "Killfeed", icon: "skull" },
  { id: "shop", label: "Shop", icon: "shops" },
  { id: "kits", label: "Kits", icon: "kit" },
  { id: "zorp", label: "ZORP", icon: "shield" },
  { id: "orp", label: "ORP", icon: "shield" },
  { id: "raids", label: "Raids", icon: "raid" },
  { id: "events", label: "Events", icon: "flag" },
  { id: "wipes", label: "Wipes", icon: "map" },
  { id: "giveaways", label: "Giveaways", icon: "gift" },
  { id: "games", label: "Games", icon: "games" },
  { id: "levels", label: "Levels and battle pass", icon: "rank" },
  { id: "bounties", label: "Bounties", icon: "target" },
  { id: "travel", label: "Teleports and binds", icon: "map" },
  { id: "automation", label: "Automation", icon: "clock" },
  { id: "moderation", label: "Moderation", icon: "shield" },
] as const;
export type FeatureId = (typeof MESSAGE_FEATURES)[number]["id"];

const P = (key: string, sample: string): MessagePlaceholder => ({ key, sample });
const PLAYER = P("PlayerName", "xKOBAx");
const SERVER = P("ServerName", "KOBA 2x Main");

const RED = "#F80801";
const GREEN = "#22C55E";
const GOLD = "#F5B700";
const BLUE = "#3B82F6";
const PURPLE = "#8B5CF6";

function embed(title: string, description: string, color = RED, fields: EmbedField[] = []): EmbedConfig {
  return { title, description, color, fields, thumbnail: "none", image: "", footer: "" };
}
const field = (name: string, value: string, inline = true): EmbedField => ({ name, value, inline });

function ev(
  key: string,
  feature: FeatureId,
  label: string,
  hint: string,
  placeholders: MessagePlaceholder[],
  ingame: string,
  e: EmbedConfig,
  opts: { ingameOn?: boolean; discordOn?: boolean; live?: boolean } = {},
): MessageEvent {
  return { key, feature, label, hint, placeholders, ingame, embed: e, ingameOn: opts.ingameOn ?? false, discordOn: opts.discordOn ?? false, live: opts.live ?? true };
}

export const MESSAGE_EVENTS: MessageEvent[] = [
  // Join and leave
  ev("player.join", "players", "Player joins", "Someone joins a server.", [PLAYER, SERVER],
    "<#F80801>Welcome</#F80801> {PlayerName}! Type <b>/link</b> in Discord to earn rewards.",
    embed("Player joined", "**{PlayerName}** joined **{ServerName}**", GREEN)),
  ev("player.firstJoin", "players", "First time on the server", "The first time KOBAbot sees this gamertag on a server.", [PLAYER, SERVER],
    "Everyone welcome <#F5B700>{PlayerName}</#F5B700> to {ServerName} for the first time!",
    embed("New player", "**{PlayerName}** joined **{ServerName}** for the first time", GOLD)),
  ev("player.leave", "players", "Player leaves", "Someone leaves a server.", [PLAYER, SERVER],
    "{PlayerName} left the server.",
    embed("Player left", "**{PlayerName}** left **{ServerName}**", "#6B7280")),

  // Linking
  ev("link.linked", "link", "Gamertag linked", "A member links their Discord to a gamertag.", [PLAYER, P("DiscordName", "koba")],
    "{PlayerName} linked their Discord. Rewards unlocked!",
    embed("Account linked", "**{DiscordName}** is now linked to **{PlayerName}**", GREEN)),
  ev("link.unlinked", "link", "Gamertag unlinked", "A member or staff removes a link.", [PLAYER, P("DiscordName", "koba")],
    "{PlayerName} unlinked their Discord.",
    embed("Account unlinked", "**{DiscordName}** is no longer linked to **{PlayerName}**", "#6B7280")),

  // Shop
  ev("shop.purchase", "shop", "Purchase made", "A player buys something in one of your shops.",
    [PLAYER, P("ItemName", "Assault Rifle"), P("Quantity", "1"), P("Price", "1,500"), P("Currency", "Scrap"), P("ShopName", "Weapons")],
    "{PlayerName} bought <#F5B700>{Quantity}x {ItemName}</#F5B700> from the {ShopName} shop!",
    embed("New purchase", "**{PlayerName}** bought **{Quantity}x {ItemName}**", GOLD, [field("Price", "{Price} {Currency}"), field("Shop", "{ShopName}")]),
    { discordOn: true }),
  ev("shop.delivered", "shop", "Order delivered", "The items reached the player in game.", [PLAYER, P("ItemName", "Assault Rifle"), P("Quantity", "1")],
    "{PlayerName}, your <b>{ItemName}</b> has been delivered.",
    embed("Delivered", "**{Quantity}x {ItemName}** delivered to **{PlayerName}**", GREEN), { ingameOn: true }),
  ev("shop.failed", "shop", "Delivery failed", "The player was offline or the server didn't answer. The money is refunded.", [PLAYER, P("ItemName", "Assault Rifle")],
    "{PlayerName}, we couldn't deliver your {ItemName}. You have been refunded.",
    embed("Delivery failed", "**{ItemName}** for **{PlayerName}** was refunded", RED), { ingameOn: true }),

  // Kits
  ev("kit.claimed", "kits", "Kit claimed", "A player claims a free or VIP kit.", [PLAYER, P("KitName", "Starter")],
    "{PlayerName} claimed the <#22C55E>{KitName}</#22C55E> kit.",
    embed("Kit claimed", "**{PlayerName}** claimed **{KitName}**", GREEN), { live: false }),
  ev("kit.purchased", "kits", "Marketplace kit bought", "Someone buys one of your kits on the KOBA marketplace.", [PLAYER, P("KitName", "Raider"), P("Price", "$4.99")],
    "{PlayerName} just bought the <#F5B700>{KitName}</#F5B700> kit!",
    embed("Kit sold", "**{PlayerName}** bought **{KitName}** for {Price}", GOLD), { discordOn: true }),
  ev("kit.cooldown", "kits", "Kit on cooldown", "Told only to the player who tried.", [PLAYER, P("KitName", "Starter"), P("TimeLeft", "2h 10m")],
    "{PlayerName}, {KitName} is ready again in {TimeLeft}.",
    embed("Kit cooldown", "**{KitName}** is ready again in {TimeLeft}", "#6B7280"), { live: false }),

  // ZORP
  ev("zorp.on", "zorp", "ZORP switched on", "Building damage is now off across the whole server.", [SERVER],
    "<#22C55E><b>ZORP ON</b></#22C55E>: bases can't be damaged right now.",
    embed("ZORP on", "Building damage is **off** on **{ServerName}**", GREEN), { ingameOn: true }),
  ev("zorp.off", "zorp", "ZORP switched off", "Building damage is back on across the server.", [SERVER],
    "<#F80801><b>ZORP OFF</b></#F80801>: raiding is open.",
    embed("ZORP off", "Raiding is **open** on **{ServerName}**", RED), { ingameOn: true }),
  ev("zorp.raidStart", "zorp", "Raid window opens", "A scheduled raid window starts.", [SERVER, P("EndsAt", "22:00")],
    "<#F80801><b>RAID WINDOW OPEN</b></#F80801> until {EndsAt}.",
    embed("Raid window open", "Raiding is open on **{ServerName}** until **{EndsAt}**", RED), { ingameOn: true, discordOn: true }),
  ev("zorp.raidEnd", "zorp", "Raid window closes", "A scheduled raid window ends.", [SERVER, P("NextAt", "Sat 18:00")],
    "<#22C55E><b>RAID WINDOW CLOSED</b></#22C55E>. Next one: {NextAt}.",
    embed("Raid window closed", "Bases are protected on **{ServerName}**. Next window: **{NextAt}**", GREEN), { ingameOn: true, discordOn: true }),

  // ORP
  ev("orp.protected", "orp", "Base protected", "Everyone on the ORP is offline, so the zone is protected.", [PLAYER, P("Zone", "xKOBAx base")],
    "<#22C55E>ORP {Zone}</#22C55E> is now PROTECTED: all team members are offline.",
    embed("ORP protected", "**{Zone}** is protected", GREEN), { ingameOn: true }),
  ev("orp.unprotected", "orp", "Base unprotected", "Someone on the ORP came online.", [PLAYER, P("Zone", "xKOBAx base")],
    "<#FF8A00>ORP {Zone}</#FF8A00> is now UNPROTECTED: {PlayerName} is online.",
    embed("ORP unprotected", "**{Zone}** is unprotected, **{PlayerName}** is online", "#FF8A00"), { ingameOn: true }),
  ev("orp.created", "orp", "ORP switched on", "A player turns ORP on for their base.", [PLAYER, P("Zone", "xKOBAx base"), P("Delay", "10 minutes")],
    "{PlayerName}, ORP for {Zone} starts in {Delay}.",
    embed("ORP on", "**{PlayerName}** turned on ORP for **{Zone}** (starts in {Delay})", BLUE), { ingameOn: true }),
  ev("orp.removed", "orp", "ORP switched off", "A player or staff removes an ORP.", [PLAYER, P("Zone", "xKOBAx base")],
    "{PlayerName}, ORP for {Zone} is off.",
    embed("ORP off", "ORP for **{Zone}** was removed", "#6B7280"), { ingameOn: true }),

  // Teleports and emote binds (in game only: they answer the player who used the emote)
  ev("travel.homeSet", "travel", "Home saved", "First use of the home emote saves where the player stands.", [PLAYER],
    "{PlayerName}, your <#22C55E>home is saved</#22C55E>. Use the same emote again to go home.",
    embed("Home saved", "**{PlayerName}** saved a home", GREEN), { ingameOn: true }),
  ev("travel.homeWait", "travel", "Going home soon", "The home teleport waits before it fires.", [PLAYER, P("Seconds", "10")],
    "{PlayerName}, going home in {Seconds}s. Stand still.",
    embed("Going home", "**{PlayerName}** is going home in {Seconds}s", BLUE), { ingameOn: true }),
  ev("travel.home", "travel", "Teleported home", "The player arrived home.", [PLAYER],
    "{PlayerName} went home.",
    embed("Home", "**{PlayerName}** went home", GREEN)),
  ev("travel.moved", "travel", "Teleport cancelled", "The player moved during the wait.", [PLAYER],
    "{PlayerName}, you moved, so the teleport was cancelled.",
    embed("Teleport cancelled", "**{PlayerName}** moved", "#6B7280"), { ingameOn: true }),
  ev("travel.teleport", "travel", "Teleport point used", "A player travels to one of your teleport points.", [PLAYER, P("Place", "Arena")],
    "{PlayerName} travelled to <#F5B700>{Place}</#F5B700>.",
    embed("Teleport", "**{PlayerName}** travelled to **{Place}**", BLUE), { ingameOn: true }),
  ev("travel.bind", "travel", "Emote bind used", "A player used an emote bind.", [PLAYER, P("Bind", "Starter kit")],
    "{PlayerName} got <#22C55E>{Bind}</#22C55E>.",
    embed("Emote bind", "**{PlayerName}** used **{Bind}**", GREEN), { ingameOn: true }),
  ev("travel.ridePrompt", "travel", "Ride: confirm", "Dial-a-Ride asks the player to send the emote again.", [PLAYER, P("Ride", "Minicopter")],
    "{PlayerName}, send the same emote again within 10 seconds to call your <#F5B700>{Ride}</#F5B700>.",
    embed("Confirm ride", "**{PlayerName}** is calling a **{Ride}**", BLUE), { ingameOn: true }),
  ev("travel.ride", "travel", "Ride delivered", "The vehicle spawned next to the player.", [PLAYER, P("Ride", "Minicopter")],
    "{PlayerName}, your <#22C55E>{Ride}</#22C55E> is here.",
    embed("Ride", "**{PlayerName}** called a **{Ride}**", GREEN), { ingameOn: true }),
  ev("travel.portal", "travel", "Portal used", "A player walked through one of your portals.", [PLAYER, P("Place", "Arena portal")],
    "{PlayerName} went through <#8B5CF6>{Place}</#8B5CF6>.",
    embed("Portal", "**{PlayerName}** used **{Place}**", PURPLE)),
  ev("travel.cooldown", "travel", "On cooldown", "The player used it again too soon.", [PLAYER, P("Place", "Home"), P("TimeLeft", "12m")],
    "{PlayerName}, {Place} is ready again in {TimeLeft}.",
    embed("Cooldown", "**{Place}** is ready again in {TimeLeft}", "#6B7280"), { ingameOn: true }),
  ev("travel.blocked", "travel", "Blocked at a monument", "The player is inside a monument you blocked.", [PLAYER, P("Monument", "Launch Site")],
    "{PlayerName}, you can't do that at {Monument}.",
    embed("Blocked", "**{PlayerName}** is at **{Monument}**", "#6B7280"), { ingameOn: true }),
  ev("travel.noRole", "travel", "Missing Discord role", "It needs a Discord role the player doesn't have (or they aren't linked).", [PLAYER, P("Place", "VIP area")],
    "{PlayerName}, {Place} needs a Discord role. Link your gamertag in Discord with /link.",
    embed("No access", "**{PlayerName}** can't use **{Place}**", "#6B7280"), { ingameOn: true }),
  ev("travel.combat", "travel", "Combat Locked", "The player was in a PvP fight a moment ago (Combat Lock).", [PLAYER, P("TimeLeft", "30s")],
    "{PlayerName}, you're Combat Locked. Wait {TimeLeft}.",
    embed("Combat Locked", "**{PlayerName}** is Combat Locked for {TimeLeft}", "#6B7280"), { ingameOn: true }),
  ev("travel.noMoney", "travel", "Can't pay", "The teleport costs money the player doesn't have (or they aren't linked).", [PLAYER, P("Place", "Arena"), P("Price", "100 Coins")],
    "{PlayerName}, {Place} costs {Price}.",
    embed("Can't pay", "**{PlayerName}** can't pay for **{Place}**", "#6B7280"), { ingameOn: true }),

  // Raids
  ev("raid.alert", "raids", "Raid alert", "A player's RF raid alert went off. The player always gets a Discord DM; in game and the channel are off by default because they show where the base is.", [PLAYER, P("Grid", "G14"), P("Frequency", "4521"), SERVER],
    "{PlayerName}, your base at {Grid} is under attack!",
    embed("Raid alert", "**{PlayerName}**, your base at **{Grid}** on **{ServerName}** is under attack", RED)),

  // Events
  ev("event.start", "events", "Event starts", "Cargo, heli, Chinook, airdrops, oil rig crates, Bradley and your own KOBA events.", [SERVER, P("EventName", "Cargo Ship"), P("Grid", "K9")],
    "<#F5B700><b>{EventName}</b></#F5B700> has started at {Grid}!",
    embed("Event started", "**{EventName}** has started on **{ServerName}** at **{Grid}**", GOLD)),
  ev("event.end", "events", "Event ends", "A server event finishes.", [SERVER, P("EventName", "Capture the Zone"), P("Winner", "xKOBAx")],
    "{EventName} is over. Winner: <#F5B700>{Winner}</#F5B700>!",
    embed("Event over", "**{Winner}** won **{EventName}**", GOLD), { live: false }),

  // KOBA events (mini-games)
  ev("match.joinOpen", "events", "KOBA event: join now", "One of your KOBA events opens for players to join.", [SERVER, P("EventName", "King of the Ring"), P("HowToJoin", "send the emote \"Let's go\""), P("Seconds", "60")],
    "<#F5B700>{EventName}</#F5B700> starts in {Seconds}s. To join, {HowToJoin}.",
    embed("{EventName}", "Starts in **{Seconds}s** on **{ServerName}**. To join, {HowToJoin}.", GOLD), { ingameOn: true, discordOn: true }),
  ev("match.started", "events", "KOBA event: started", "Joining closed and the event is on.", [SERVER, P("EventName", "King of the Ring"), P("Players", "8"), P("Goal", "Last player in the ring wins")],
    "<#22C55E>{EventName}</#22C55E> has started with {Players} players. {Goal}.",
    embed("{EventName} started", "**{Players}** players on **{ServerName}**. {Goal}.", GREEN), { ingameOn: true, discordOn: true }),
  ev("match.cancelled", "events", "KOBA event: cancelled", "Not enough players were online or joined.", [SERVER, P("EventName", "Team Deathmatch"), P("Reason", "only 1 of 4 players joined")],
    "{EventName} is cancelled: {Reason}.",
    embed("{EventName} cancelled", "{Reason}.", "#6B7280"), { ingameOn: true }),
  ev("match.winner", "events", "KOBA event: winner", "An event ended with a winner.", [SERVER, P("EventName", "Gun Game"), P("Winner", "xKOBAx"), P("Prize", "5,000 Coins")],
    "<#F5B700>{Winner}</#F5B700> won {EventName}! Prize: {Prize}.",
    embed("{EventName} winner", "**{Winner}** won on **{ServerName}**", GOLD, [field("Prize", "{Prize}")]), { ingameOn: true, discordOn: true }),
  ev("match.noWinner", "events", "KOBA event: no winner", "An event ran out of time without a winner.", [SERVER, P("EventName", "Capture the Zone")],
    "{EventName} is over. Nobody won this time.",
    embed("{EventName} over", "Nobody won on **{ServerName}** this time.", "#6B7280"), { ingameOn: true }),
  ev("match.out", "events", "KOBA event: player out", "A player is out of King of the Ring or a Scrims round.", [PLAYER, P("EventName", "King of the Ring"), P("Left", "5")],
    "{PlayerName} is out of {EventName}. {Left} left.",
    embed("Out", "**{PlayerName}** is out. {Left} left.", RED), { ingameOn: true }),
  ev("match.level", "events", "Gun Game: next weapon", "A player got a kill and moved up a level.", [PLAYER, P("Level", "3"), P("Levels", "8")],
    "{PlayerName} is on level {Level} of {Levels}.",
    embed("Gun Game", "**{PlayerName}** is on level {Level} of {Levels}", BLUE), { ingameOn: true }),
  ev("match.round", "events", "Scrims: round won", "A team won a Scrims round.", [P("Team", "Red"), P("Score", "2 - 1")],
    "<#F80801>{Team}</#F80801> wins the round. Score {Score}.",
    embed("Round", "**{Team}** wins the round. Score {Score}", RED), { ingameOn: true }),
  ev("match.goal", "events", "Wipe Day Race: goal won", "Someone finished one of the race goals first.", [PLAYER, P("Goal", "First to 10 kills"), P("Prize", "Starter kit")],
    "<#F5B700>{PlayerName}</#F5B700> wins \"{Goal}\"! Prize: {Prize}.",
    embed("Wipe Day Race", "**{PlayerName}** wins **{Goal}**", GOLD, [field("Prize", "{Prize}")]), { ingameOn: true, discordOn: true }),
  ev("match.mysteryBox", "events", "Mystery Box", "KOBA spins the box and a player gets a random kit.", [PLAYER, SERVER, P("Kit", "Raid kit"), P("Kits", "Starter, PvP, Raid kit")],
    "Mystery Box: <#F5B700>{PlayerName}</#F5B700> got the <#22C55E>{Kit}</#22C55E> kit!",
    embed("Mystery Box", "**{PlayerName}** got the **{Kit}** kit on **{ServerName}**", PURPLE, [field("In the box", "{Kits}", false)]), { ingameOn: true, discordOn: true }),

  // Automation
  ev("automation.skipVote", "automation", "Skip Night: vote counted", "A player voted to skip the night.", [PLAYER, P("Votes", "3"), P("Needed", "5"), P("Emote", "Yes")],
    "{PlayerName} wants to skip the night ({Votes}/{Needed}). Send \"{Emote}\" to vote.",
    embed("Skip Night", "**{PlayerName}** voted ({Votes}/{Needed})", BLUE), { ingameOn: true }),
  ev("automation.skipped", "automation", "Skip Night: passed", "Enough players voted and the night was skipped.", [SERVER, P("Votes", "5")],
    "<#F5B700>Good morning!</#F5B700> {Votes} players voted to skip the night.",
    embed("Night skipped", "{Votes} players voted to skip the night on **{ServerName}**", GOLD), { ingameOn: true }),
  ev("automation.skipCooldown", "automation", "Skip Night: too soon", "Someone voted while Skip Night is on cooldown.", [PLAYER, P("TimeLeft", "12m")],
    "{PlayerName}, the night was skipped recently. Try again in {TimeLeft}.",
    embed("Skip Night", "On cooldown for {TimeLeft}", "#6B7280"), { ingameOn: true }),
  ev("moderation.prison", "moderation", "Sent to prison", "Staff sent a player to prison.", [PLAYER, SERVER, P("Time", "15 min"), P("Reason", "Spawn killing")],
    "<#F80801>{PlayerName}</#F80801> was sent to prison ({Time}). Reason: {Reason}",
    embed("Prison", "**{PlayerName}** was sent to prison on **{ServerName}** ({Time})\nReason: {Reason}", RED), { ingameOn: true, discordOn: true }),
  ev("moderation.release", "moderation", "Released from prison", "A player's prison time ended or staff released them.", [PLAYER, SERVER],
    "{PlayerName} is out of prison. Behave!",
    embed("Released", "**{PlayerName}** is out of prison on **{ServerName}**", GREEN), { ingameOn: true, discordOn: true }),
  ev("moderation.escape", "moderation", "Prison escape stopped", "A prisoner left the prison and KOBA brought them back.", [PLAYER, SERVER],
    "Nice try, {PlayerName}. Back to prison.",
    embed("Escape stopped", "**{PlayerName}** tried to leave prison on **{ServerName}**", GOLD)),
  ev("moderation.afkWarn", "moderation", "AFK warning", "A player hasn't moved for a while and is about to be kicked.", [PLAYER, P("Minutes", "2")],
    "{PlayerName}, move or you'll be kicked for being AFK in {Minutes} min.",
    embed("AFK warning", "**{PlayerName}** will be kicked for being AFK in {Minutes} min", GOLD), { ingameOn: true }),
  ev("moderation.afkKick", "moderation", "AFK kick", "A player was kicked for not moving.", [PLAYER, SERVER, P("Minutes", "20")],
    "{PlayerName} was kicked for being AFK.",
    embed("AFK kick", "**{PlayerName}** was kicked from **{ServerName}** after {Minutes} min AFK", "#6B7280"), { ingameOn: true, discordOn: true }),
  ev("automation.drop", "automation", "Random drop", "An automation gave a kit to random online players.", [PLAYER, SERVER, P("Kit", "Starter")],
    "Random drop: <#F5B700>{PlayerName}</#F5B700> got the <#22C55E>{Kit}</#22C55E> kit!",
    embed("Random drop", "**{PlayerName}** got the **{Kit}** kit on **{ServerName}**", GREEN), { ingameOn: true, discordOn: true }),

  // Wipes
  ev("wipe.detected", "wipes", "New wipe", "KOBA sees the server's save change, reads the seed, size and the monuments that spawned, then posts the map.",
    [SERVER, P("Seed", "11505"), P("Size", "4500"), P("Monuments", "Launch Site, Airfield, Large Oil Rig, Oil Rig ×2"), P("MonumentCount", "18"), P("MapLink", "https://koba.games/maps?seed=11505&size=4500")],
    "<#F80801><b>{ServerName} has wiped!</b></#F80801> Seed {Seed}, size {Size}. Good luck out there.",
    { ...embed("{ServerName} has wiped", "Fresh map: seed **{Seed}**, size **{Size}**.\n[Open the map]({MapLink})", RED, [field("Monuments ({MonumentCount})", "{Monuments}", false)]), image: "wipe-map" },
    { discordOn: true }),

  // Giveaways
  ev("giveaway.start", "giveaways", "Giveaway starts", "A giveaway opens for entries.", [P("Prize", "VIP for 30 days"), P("EndsAt", "Friday 20:00")],
    "Giveaway: <#F5B700>{Prize}</#F5B700>! Enter in Discord before {EndsAt}.",
    embed("Giveaway", "Win **{Prize}**. Ends {EndsAt}", PURPLE), { live: false }),
  ev("giveaway.winner", "giveaways", "Giveaway winner", "A winner is drawn.", [PLAYER, P("Prize", "VIP for 30 days")],
    "{PlayerName} won <#F5B700>{Prize}</#F5B700>!",
    embed("We have a winner", "**{PlayerName}** won **{Prize}**", GOLD), { live: false }),

  // Games
  ev("game.bigWin", "games", "Big win", "A player wins 10x their bet or more in any game.", [PLAYER, P("Game", "Slots"), P("Amount", "25,000"), P("Currency", "Scrap")],
    "{PlayerName} just won <#F5B700>{Amount} {Currency}</#F5B700> on {Game}!",
    embed("Big win", "**{PlayerName}** won **{Amount} {Currency}** on {Game}", GOLD), { discordOn: true }),

  // Levels and battle pass
  ev("level.up", "levels", "Level up", "A player reaches a new level from XP.", [PLAYER, P("Level", "12")],
    "{PlayerName} reached <#8B5CF6>level {Level}</#8B5CF6>!",
    embed("Level up", "**{PlayerName}** reached **level {Level}**", PURPLE)),
  ev("rank.tierUp", "levels", "New rank tier", "A player's KOBA Score reaches a new tier.", [PLAYER, P("Tier", "Gold II"), P("Score", "1,284")],
    "{PlayerName} ranked up to <#F5B700>{Tier}</#F5B700>!",
    embed("Rank up", "**{PlayerName}** is now **{Tier}** ({Score})", GOLD)),
  ev("battlepass.tier", "levels", "Battle pass tier", "A player unlocks a battle pass tier.", [PLAYER, P("Tier", "8")],
    "{PlayerName} unlocked battle pass tier {Tier}!",
    embed("Battle pass", "**{PlayerName}** unlocked tier **{Tier}**", PURPLE), { live: false }),

  // Bounties
  ev("bounty.placed", "bounties", "Bounty placed", "Someone puts a bounty on a player.", [P("Setter", "koba"), P("Target", "Rustacean"), P("Amount", "5,000")],
    "{Setter} placed a bounty of <#F5B700>{Amount}</#F5B700> on {Target}!",
    embed("Bounty placed", "**{Setter}** put **{Amount}** on **{Target}**", RED), { live: false }),
  ev("bounty.claimed", "bounties", "Bounty claimed", "The target is killed.", [P("Killer", "xKOBAx"), P("Target", "Rustacean"), P("Amount", "5,000")],
    "{Killer} claimed the bounty on {Target} worth <#F5B700>{Amount}</#F5B700>!",
    embed("Bounty claimed", "**{Killer}** claimed **{Amount}** for **{Target}**", GOLD), { live: false }),
  ev("bounty.expired", "bounties", "Bounty expired", "Nobody claimed it in time.", [P("Target", "Rustacean")],
    "The bounty on {Target} has expired.",
    embed("Bounty expired", "The bounty on **{Target}** expired", "#6B7280"), { live: false }),
];

export const MESSAGE_KEYS = new Set(MESSAGE_EVENTS.map((e) => e.key));
export const messageEvent = (key: string) => MESSAGE_EVENTS.find((e) => e.key === key);

// ---------- emojis: allowed in Discord, removed for the game ----------

/** Unicode emoji, joiners, variation selectors, keycaps, flags, and Discord custom emoji like <:koba:123>. */
const EMOJI = /<a?:\w{2,32}:\d{5,25}>|\p{Extended_Pictographic}(?:️|‍\p{Extended_Pictographic})*|[\u{1F1E6}-\u{1F1FF}]|[\u{1F3FB}-\u{1F3FF}]|⃣|️|‍/gu;

export function hasEmoji(s: string): boolean {
  EMOJI.lastIndex = 0;
  return EMOJI.test(s);
}

/** RCE chat can't show emojis: drop them and tidy the spaces they leave. */
export function stripEmoji(s: string): string {
  return s.replace(EMOJI, "").replace(/[ \t]{2,}/g, " ").trim();
}

// ---------- rendering ----------

export type Values = Record<string, string>;

/** Fills {Placeholders}; picks one of the | variants. Unknown placeholders stay as typed. */
export function fill(template: string, values: Values, pick: (n: number) => number = () => 0): string {
  const variants = splitVariants(template.slice(0, 2000));
  const chosen = variants[Math.min(variants.length - 1, Math.max(0, pick(variants.length)))] ?? "";
  return chosen.replace(/\{(\w+)\}/g, (m, k: string) => values[k] ?? m);
}

export function sampleValues(event: MessageEvent): Values {
  return Object.fromEntries(event.placeholders.map((p) => [p.key, p.sample]));
}

/** Values typed by players go through these before they reach a message. */
export const inGameValue = (s: string) => s.replace(/<[^>]*>/g, "").replace(/[<>]/g, "").replace(EMOJI, "");
export const discordValue = (s: string) => safeText(s);

export function renderInGameText(template: string, values: Values, pick?: (n: number) => number): string {
  const safe = Object.fromEntries(Object.entries(values).map(([k, v]) => [k, inGameValue(v)]));
  return stripEmoji(fill(template, safe, pick));
}

export interface RenderedEmbed {
  title: string;
  description: string;
  color: number;
  fields: EmbedField[];
  thumbnail: string | null;
  image: string | null;
  footer: string;
}

const KOBA_FOOTER = "© 2026 KOBA. All rights reserved.";

export function renderEmbed(cfg: EmbedConfig, values: Values, opts: { mapUrl?: string | null; flameUrl?: string | null; wipeMapUrl?: string | null; pick?: (n: number) => number } = {}): RenderedEmbed {
  const safe = Object.fromEntries(Object.entries(values).map(([k, v]) => [k, discordValue(v)]));
  const f = (s: string, max: number) => fill(s, safe, opts.pick).slice(0, max);
  const thumb = cfg.thumbnail === "server-map" ? (opts.mapUrl ?? null) : cfg.thumbnail === "player" ? (opts.flameUrl ?? null) : isHttps(cfg.thumbnail) ? cfg.thumbnail : null;
  return {
    title: f(cfg.title, 256),
    description: f(cfg.description, 4000),
    color: parseInt((/^#[0-9a-f]{6}$/i.test(cfg.color) ? cfg.color : RED).slice(1), 16),
    fields: cfg.fields.slice(0, 6).map((x) => ({ name: f(x.name, 256) || "​", value: f(x.value, 1024) || "​", inline: x.inline })),
    thumbnail: thumb,
    image: cfg.image === "wipe-map" ? (opts.wipeMapUrl ?? null) : isHttps(cfg.image) ? cfg.image : null,
    footer: cfg.footer.trim() ? `${f(cfg.footer, 150)} · ${KOBA_FOOTER}` : KOBA_FOOTER,
  };
}

export function isHttps(s: string): boolean {
  try {
    return new URL(s).protocol === "https:" && s.length <= 500;
  } catch {
    return false;
  }
}

// ---------- checks ----------

/** Problems an owner should fix before saving, or null. */
export function checkMessage(event: MessageEvent, ingame: string, cfg: EmbedConfig): string | null {
  const known = new Set(event.placeholders.map((p) => p.key));
  const all = [ingame, cfg.title, cfg.description, cfg.footer, ...cfg.fields.flatMap((x) => [x.name, x.value])].join("\n");
  for (const [, k = ""] of all.matchAll(/\{(\w+)\}/g)) {
    if (!known.has(k)) return `{${k}} isn't a placeholder for "${event.label}". Pick one from the list.`;
  }
  if (hasEmoji(ingame)) return "Rust Console chat can't show emojis. Remove them from the in-game message (they're fine in the Discord embed).";
  const longest = Math.max(...splitVariants(ingame).map((v) => lengthCheck(fill(v, sampleValues(event))).length), 0);
  if (lengthCheck("x".repeat(longest)).over) return "The in-game message is too long for Rust Console chat.";
  if (cfg.fields.length > 6) return "Use at most 6 fields.";
  if (!/^#[0-9a-f]{6}$/i.test(cfg.color)) return "Pick a colour like #F80801.";
  if (cfg.thumbnail && !["none", "player", "server-map"].includes(cfg.thumbnail) && !isHttps(cfg.thumbnail)) return "The thumbnail must be an https link.";
  if (cfg.image && !isHttps(cfg.image) && !(cfg.image === "wipe-map" && event.feature === "wipes")) return "The image must be an https link.";
  if (!cfg.title.trim() && !cfg.description.trim()) return "Give the embed a title or a description.";
  return null;
}

/** Reads an embed sent by the dashboard form, keeping only what we know. */
export function parseEmbed(raw: unknown, fallback: EmbedConfig): EmbedConfig {
  const o = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const str = (v: unknown, max: number, d: string) => (typeof v === "string" ? v.slice(0, max) : d);
  const fields = Array.isArray(o.fields)
    ? o.fields.slice(0, 6).map((x) => {
        const r = (x && typeof x === "object" ? x : {}) as Record<string, unknown>;
        return { name: str(r.name, 256, ""), value: str(r.value, 1024, ""), inline: r.inline !== false };
      })
    : fallback.fields;
  return {
    title: str(o.title, 256, fallback.title),
    description: str(o.description, 4000, fallback.description),
    color: str(o.color, 7, fallback.color),
    fields,
    thumbnail: str(o.thumbnail, 500, fallback.thumbnail),
    image: str(o.image, 500, fallback.image),
    footer: str(o.footer, 150, fallback.footer),
  };
}
