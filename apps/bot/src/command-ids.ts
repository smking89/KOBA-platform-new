/** Ids Discord gave our slash commands at the last registration, for clickable </name sub:id> mentions. */
const ids = new Map<string, string>();

export function setCommandIds(saved: { id: string; name: string }[]) {
  ids.clear();
  for (const c of saved) ids.set(c.name, c.id);
}

export const commandId = (name: string) => ids.get(name);
export const allCommandIds = () => [...ids.entries()].sort(([a], [b]) => a.localeCompare(b));

/** A clickable mention like </me pass:123>, or plain `/me pass` when the id isn't known yet. */
export function mention(path: string): string {
  const id = ids.get(path.split(" ")[0]!);
  return id ? `</${path}:${id}>` : `\`/${path}\``;
}

/** Discord's app description holds 400 characters. */
export const BIO_LIMIT = 400;

/**
 * The bot's profile description with clickable commands. Lines are dropped from the least
 * important end until it fits Discord's 400-character limit.
 */
export function buildBio(): string {
  const m = mention;
  const lines: [number, string][] = [
    [0, "KOBAbot · Rust Console shops, games & events"],
    [1, `🎮 Play: ${m("play")} • ${m("me pass")}`],
    [1, `🛒 Shop: ${m("shop open")} • ${m("me balance")}`],
    [3, `🎒 Bag: ${m("me bag")} • Daily: ${m("me daily")}`],
    [2, `👥 Team: ${m("team")} • ${m("lfg browse")}`],
    [0, `❓ All commands: ${m("commands")}`],
    [2, `⚙️ Staff: ${m("staff panel")} • Admin: ${m("server setup")}`],
    [0, "🌐 https://koba.games"],
  ];
  // Keep the most important lines first, adding the rest in priority order while they fit.
  const keep = new Set<number>();
  const text = () => lines.filter((_, n) => keep.has(n)).map(([, l]) => l).join("\n");
  for (const n of lines.map((_, n) => n).sort((a, b) => lines[a]![0] - lines[b]![0])) {
    keep.add(n);
    if (text().length > BIO_LIMIT) keep.delete(n);
  }
  return text();
}
