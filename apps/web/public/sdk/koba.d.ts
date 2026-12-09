// Types for koba.js. © 2026 KOBA
export class KobaError extends Error {
  status: number;
  code: string;
  retryAfter: number;
}
export interface RankedPlayer { rank?: number; gamertag: string; score: number; tier: string; fights: number; level: number }
export interface Listing { id: string; title: string; kitName: string; priceCents: number; currency: string; hashtags: string[]; seller: { handle: string; name: string }; server: string; sales: number; items: { shortname: string; amount: number }[]; url?: string }
export interface Item { shortname: string; name: string; itemId: number | null; category: string; image: string | null }
export class Koba {
  constructor(key: string, opts?: { baseUrl?: string; retries?: number; fetch?: typeof fetch });
  request<T = unknown>(method: "GET" | "POST", path: string, opts?: { query?: Record<string, unknown>; body?: unknown; raw?: boolean }): Promise<T>;
  mapImage(o: { seed: number; size?: number; px?: 256 | 512; style?: string; preset?: string; grid?: boolean }): Promise<Uint8Array>;
  mapInfo(o: { seed: number; size?: number }): Promise<{ seed: number; size: number; approximate: true; landPercent: number; gridSquares: number; monuments: { name: string; x: number; y: number; example: boolean }[] }>;
  items(o?: { q?: string; category?: string; limit?: number }): Promise<{ count: number; items: Item[] }>;
  skins(o?: { shortname?: string; limit?: number }): Promise<{ count: number; skins: { id: number; shortname: string; name: string; category: string; image: string | null }[] }>;
  killfeedPlaceholders(): Promise<{ placeholders: { key: string; group: string; hint: string; sample: string }[]; conditions: { key: string; hint: string }[] }>;
  rankings(o?: { limit?: number }): Promise<{ players: RankedPlayer[]; sandbox?: true }>;
  player(gamertag: string): Promise<RankedPlayer & { peakScore?: number; xp?: number; prestige?: number; streak?: number }>;
  listings(o?: { q?: string; hashtag?: string; sort?: "new" | "top" | "price"; limit?: number }): Promise<{ listings: Listing[]; sandbox?: true }>;
  server(guildId: string): Promise<{ id: string; name: string; iconUrl: string | null; plan: string; servers: { id: string; name: string; worldSize: number; ranked: boolean }[] }>;
  announce(guildId: string, o: { message: string; everyMinutes?: number }): Promise<{ announcement: { id: string; message: string; everyMinutes: number; enabled: boolean } }>;
  me(): Promise<{ id: string; username: string; avatar: string | null; gamertag?: string | null; gamertag_verified?: boolean; rank?: { score: number; tier: string; level: number } | null }>;
}
export function verifyWebhook(secret: string, rawBody: string, header: string | null, now?: number): Promise<boolean>;
