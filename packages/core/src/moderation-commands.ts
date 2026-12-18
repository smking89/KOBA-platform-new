import { quoteArg } from "./delivery";
import { parsePrintPos, type Vec3 } from "./emotes";

/**
 * Every console command and console answer the in-game moderation tools use, in one place, so they can be
 * checked on the beta server in one go. Source: RCE community-servers docs, Commands > Moderation > Banning,
 * Commands > Utility > Player / Teams / Gameplay, Commands > Gameplay > Teams.
 *
 * Checked = on the docs page. Unverified = not on the docs, or the answer's layout is a guess.
 */

// ─── Prison ─────────────────────────────────────────────────────────────────────────────────────────────

/** Checked (Banning): turns Quick Chat off / on for a player. */
export const muteChatCommand = (player: string) => `global.mutechat ${quoteArg(player)}`;
export const unmuteChatCommand = (player: string) => `global.unmutechat ${quoteArg(player)}`;
// Release by respawn uses killPlayerCommand (emotes.ts): global.killplayer "name" is on the docs (Utility > Player).
// Moving players uses teleportCommand (emotes.ts, unverified shape "teleportpos "x,y,z" "name""), the same
// one teleports and portals use. The docs list global.teleportpos (x,y,z) "player ID".

// ─── Team size ──────────────────────────────────────────────────────────────────────────────────────────

// The team settings (relationshipmanager.maxteamsize and the auth caps) live in server-control-commands.ts,
// group "teams", so Apply and re-apply send them with the other settings.
/** Checked (Utility > Teams): every member of every team. */
export const TEAM_LIST_COMMAND = "relationshipmanager.teaminfoall";

// ─── RF raid alerts ─────────────────────────────────────────────────────────────────────────────────────

/** Checked (Utility > Gameplay): lists RF broadcasters with their positions and ranges. */
export const RF_LIST_COMMAND = "rf.listboardcaster";
export const MIN_FREQUENCY = 1;
export const MAX_FREQUENCY = 9999;

export interface RfBroadcaster {
  frequency: number;
  pos: Vec3 | null;
}

/**
 * Reads rf.listboardcaster's answer. UNVERIFIED: the layout isn't on the docs. In the game's code a
 * broadcaster is only listed while it has power, so a new entry on a player's frequency = their sensor fired.
 * Accepts "Frequency: 1234 ...", "freq=1234", "[1234]" or a line starting with the number; a position in
 * "(x, y, z)" form on the same line is kept. Lines without a frequency are skipped.
 */
export function parseRfBroadcasters(text: string): RfBroadcaster[] {
  const out: RfBroadcaster[] = [];
  for (const line of String(text ?? "").split(/\r?\n/)) {
    const pos = parsePrintPos(line);
    // A bare leading number only counts on a line that also has a position, so "3 found" isn't a frequency.
    const m = /freq(?:uency)?\s*[:=]?\s*(\d{1,4})\b/i.exec(line) ?? (pos ? /^\s*\[?(\d{1,4})\]?(?:\s*[:|,-]|\s+)/.exec(line) : null);
    if (!m) continue;
    const frequency = Number(m[1]);
    if (frequency < MIN_FREQUENCY || frequency > MAX_FREQUENCY) continue;
    out.push({ frequency, pos });
  }
  return out;
}
