import { quoteArg } from "./delivery";

/**
 * Console commands the Staff panel sends. mutevoice/unmutevoice/say come from the community
 * RCE command list; kick and ban follow standard Rust console syntax and still need to be
 * checked on KOBA's own RCE test server.
 */
export const MODERATION_ACTIONS = {
  kick: { label: "Kick", verified: false, build: (p: string, reason: string) => `kick ${quoteArg(p)} ${quoteArg(reason || "Kicked by staff")}` },
  ban: { label: "Ban", verified: false, build: (p: string, reason: string) => `banid ${quoteArg(p)} ${quoteArg(reason || "Banned by staff")}` },
  unban: { label: "Unban", verified: false, build: (p: string) => `unban ${quoteArg(p)}` },
  mute: { label: "Mute voice", verified: true, build: (p: string) => `global.mutevoice ${quoteArg(p)}` },
  unmute: { label: "Unmute voice", verified: true, build: (p: string) => `global.unmutevoice ${quoteArg(p)}` },
} as const;

export type ModerationAction = keyof typeof MODERATION_ACTIONS;

export function isModerationAction(v: string): v is ModerationAction {
  return v in MODERATION_ACTIONS;
}

export function moderationCommand(action: ModerationAction, gamertag: string, reason = ""): string {
  return MODERATION_ACTIONS[action].build(gamertag, reason);
}

/** A message to everyone on the server. */
export function sayCommand(message: string): string {
  return `global.say ${quoteArg(message)}`;
}
