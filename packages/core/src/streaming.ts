/**
 * Streaming platforms: OAuth scopes KOBA asks for when players and streamers link. The full
 * feature (go-live alerts, watch rewards) is in the plan doc, "Streaming". Keys come from env.
 */
export const STREAM_SCOPES = {
  /** Streamers who want chat rewards grant channel:bot. Players need none. */
  twitch: ["channel:bot"],
  /** The KOBA Twitch bot account, signed in once. */
  twitchBot: ["user:read:chat", "user:write:chat", "user:bot"],
  /** Kick portal names: Read user info, Read channel info, Write to chat, Subscribe to events, Read channel points rewards. Never the stream key. */
  kick: ["user:read", "channel:read", "chat:write", "events:subscribe", "channel:rewards:read"],
  youtube: ["openid", "https://www.googleapis.com/auth/youtube.readonly"],
} as const;

export type StreamPlatform = "twitch" | "kick" | "youtube";

/** Env names of each platform's app keys. */
export const STREAM_ENV: Record<StreamPlatform, { id: string; secret: string }> = {
  twitch: { id: "TWITCH_CLIENT_ID", secret: "TWITCH_CLIENT_SECRET" },
  kick: { id: "KICK_CLIENT_ID", secret: "KICK_CLIENT_SECRET" },
  youtube: { id: "YOUTUBE_CLIENT_ID", secret: "YOUTUBE_CLIENT_SECRET" },
};

export function streamConfigured(p: StreamPlatform): boolean {
  return Boolean(process.env[STREAM_ENV[p].id] && process.env[STREAM_ENV[p].secret]);
}
