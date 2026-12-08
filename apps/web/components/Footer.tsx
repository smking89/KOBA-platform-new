import { BRAND } from "@kobabot/core/brand";

export function Footer() {
  return (
    <footer className="space-y-1 py-6 text-center text-xs text-muted">
      <p>{BRAND.footer}</p>
      <p>KOBAbot is an unofficial fan project, not affiliated with or endorsed by Facepunch Studios. Rust item art © Facepunch Studios.</p>
    </footer>
  );
}
