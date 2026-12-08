import { prisma } from "./db";
import { GAMES, type GameId } from "./games";
import { SLOT_SYMBOLS } from "./casino";
import { checkUpload, type UploadContext } from "./uploads";
import { UserError } from "./errors";

/**
 * Art a server owner can swap for each game. KOBA's art is the default; an owner's upload goes
 * through the shared upload checks (type, virus scan, size, redraw as PNG) before it is kept.
 * New games add their slots here when they are ported.
 */
export interface AssetSlot {
  key: string;
  label: string;
  hint: string;
  /** Path of KOBA's default picture in the web app, if there is one. */
  defaultSrc?: string;
}

const coin: AssetSlot[] = [
  { key: "heads", label: "Heads", hint: "The coin's heads side. Square, see-through background.", defaultSrc: "/coin-heads.png" },
  { key: "tails", label: "Tails", hint: "The coin's tails side. Square, see-through background.", defaultSrc: "/coin-tails.png" },
];

export const GAME_ASSET_SLOTS: Partial<Record<GameId, AssetSlot[]>> = {
  coinflip: coin,
  slots: SLOT_SYMBOLS.map((s, n) => ({
    key: `symbol-${n}`,
    label: s.name,
    hint: n === SLOT_SYMBOLS.length - 1 ? "Rarest symbol (jackpot). Default is the Rust item picture." : "Default is the Rust item picture.",
  })),
  blackjack: [{ key: "card-back", label: "Card back", hint: "The back of the dealer's hidden card. Tall, about 2:3." }],
};

/** Duels flip the coin, so they share its art. */
export const assetGame = (game: GameId): GameId => (game === "duel" ? "coinflip" : game);

export function assetSlot(game: GameId, key: string): AssetSlot | undefined {
  return GAME_ASSET_SLOTS[assetGame(game)]?.find((s) => s.key === key);
}

/** The owner's picture for one slot, as PNG bytes, or null to use KOBA's default. */
export async function getGameAsset(guildId: string, game: GameId, slot: string): Promise<Buffer | null> {
  const row = await prisma.gameAsset.findUnique({ where: { guildId_game_slot: { guildId, game: assetGame(game), slot } }, select: { data: true } });
  return row ? Buffer.from(row.data) : null;
}

/** Which slots have a custom picture, with a version for cache busting. */
export async function listGameAssets(guildId: string) {
  return prisma.gameAsset.findMany({ where: { guildId }, select: { game: true, slot: true, sha256: true, updatedAt: true } });
}

export async function saveGameAsset(ctx: Omit<UploadContext, "purpose"> & { guildId: string }, game: string, slot: string, bytes: Uint8Array) {
  const g = GAMES.find((x) => x.id === game);
  if (!g || !assetSlot(g.id, slot)) throw new UserError("asset_slot", "That game has no picture with that name.");
  const checked = await checkUpload({ ...ctx, purpose: `game-asset:${game}:${slot}` }, bytes, "image");
  if (checked.kind !== "image") throw new UserError("asset_type", "Only pictures can be used.");
  const key = { guildId: ctx.guildId, game: assetGame(g.id), slot };
  const data = new Uint8Array(checked.png);
  await prisma.gameAsset.upsert({
    where: { guildId_game_slot: key },
    create: { ...key, data, sha256: checked.sha256, uploadedBy: ctx.userId },
    update: { data, sha256: checked.sha256, uploadedBy: ctx.userId },
  });
}

export async function resetGameAsset(guildId: string, game: string, slot: string) {
  const g = GAMES.find((x) => x.id === game);
  if (!g) return;
  await prisma.gameAsset.deleteMany({ where: { guildId, game: assetGame(g.id), slot } });
}
