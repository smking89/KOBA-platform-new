export type Me = {
  id: string;
  username: string;
  avatar: string | null;
  /** Picked on first sign-in on the KOBA site. */
  account_type?: "player" | "business" | null;
  gamertag?: string | null;
  gamertag_verified?: boolean;
  rank?: { score: number; tier: string; level: number; xp: number; prestige: number } | null;
};
export type RankRow = { rank: number; gamertag: string; score: number; tier: string; fights: number; level: number };
export type RankPlayer = { gamertag: string; score: number; peakScore: number; tier: string; level: number; xp: number; prestige: number; fights: number; streak: number };
export type Person = { handle: string | null; name: string; avatar: string | null };
export type ChatRow = { id: string; with: Person; lastAt: string; lastFromMe: boolean; preview: string; unread: boolean };
export type Gif = { kind?: "gif" | "sticker"; url?: string; preview?: string; width?: number; height?: number } | null;
export type ChatMessage = { id: string; mine: boolean; text: string; gif: Gif; unsent: boolean; at: string };
export type Chat = { id: string; with: Person; canSend: boolean; blockedByMe: boolean; theyReadAt: string; hasOlder: boolean; messages: ChatMessage[] };
export type MapInfo = { seed: number; size: number; landPercent: number; gridSquares: number; monuments: { name: string; x: number; y: number }[] };
/** A server card from /v1/servers: a game server running KOBAbot that its owner shows in the app. */
export type ServerCardInfo = {
  id: string;
  name: string;
  community: { id: string; name: string; icon: string | null };
  mapImage: string | null;
  worldSize: number;
  seed: number | null;
  online: number;
  ranked: boolean;
  lastWipeAt: string | null;
  syncedAt: string | null;
};
