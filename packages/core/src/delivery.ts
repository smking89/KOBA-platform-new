/**
 * Builds the console commands that deliver a purchase on a Rust Console Edition server.
 * Owners pick items in the dashboard; this writes the commands so nobody types syntax.
 */

export interface DeliveryGameItem {
  shortname: string;
  quantity: number;
}

export interface DeliveryContext {
  /** The buyer's linked console gamertag. */
  gamertag: string;
  /** Extra placeholders for advanced command templates. */
  vars?: Record<string, string | number>;
}

/** Gamertags can contain spaces; quotes would break the command, so strip them. */
export function quoteArg(value: string): string {
  return `"${value.replace(/["\\\r\n]/g, "")}"`;
}

/** inventory.giveto "Gamertag" rifle.ak 1 */
export function giveItemCommand(gamertag: string, shortname: string, quantity: number): string {
  if (!/^[a-z0-9._-]+$/i.test(shortname)) throw new Error(`Invalid shortname: ${shortname}`);
  if (!Number.isInteger(quantity) || quantity < 1) throw new Error(`Invalid quantity: ${quantity}`);
  return `inventory.giveto ${quoteArg(gamertag)} ${shortname} ${quantity}`;
}

/** kit givetoplayer "vip" "Gamertag" */
export function giveKitCommand(gamertag: string, kitName: string): string {
  return `kit givetoplayer ${quoteArg(kitName)} ${quoteArg(gamertag)}`;
}

/**
 * Fills {player} and other {placeholders} in an owner's command template.
 * The player name is inserted bare; templates should wrap it in quotes, e.g. "{player}".
 */
export function renderTemplate(template: string, ctx: DeliveryContext): string {
  const vars: Record<string, string | number> = { player: ctx.gamertag.replace(/["\r\n]/g, ""), ...ctx.vars };
  return template.replace(/\{(\w+)\}/g, (m, key: string) => (key in vars ? String(vars[key]) : m));
}

/** All commands for one purchase: game items first, then any custom commands. */
export function buildDeliveryCommands(
  gameItems: readonly DeliveryGameItem[],
  templates: readonly string[],
  ctx: DeliveryContext,
): string[] {
  return [
    ...gameItems.map((g) => giveItemCommand(ctx.gamertag, g.shortname, g.quantity)),
    ...templates.map((t) => renderTemplate(t, ctx)),
  ];
}
