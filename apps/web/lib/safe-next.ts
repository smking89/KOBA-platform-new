/** Only same-site paths, so the login can't be used to send people to another site. */
export function safeNext(raw: string | null | undefined): string | null {
  return raw && /^\/(?![/\\])[\w\-./?=&%]*$/.test(raw) && raw.length < 1000 ? raw : null;
}
