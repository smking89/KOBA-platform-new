import Link from "next/link";
import { Icon, type IconName } from "@/components/Icon";
import { PublicShell } from "@/components/PublicShell";

export const metadata = { title: "Free Rust Console tools · KOBA", description: "Free tools for Rust Console Edition server owners: kit builder, text styler, seed generator, terrain settings and log parser." };

const TOOLS: { href: string; icon: IconName; title: string; text: string }[] = [
  { href: "/kits", icon: "kit", title: "Kit builder", text: "Build kits by picture with skins, copy the commands or send them to your server." },
  { href: "/tools/gradient-text", icon: "style", title: "Text styler", text: "Gradients, colours and sizes for in-game messages, with a live preview." },
  { href: "/maps", icon: "map", title: "KOBA Maps", text: "Preview seeds, sizes and terrain settings on a map with a grid. Download or share it." },
  { href: "/maps/builder", icon: "edit", title: "Map builder", text: "Describe a map in a few words, like big snowy island with rivers, and get the boot commands." },
  { href: "/tools/seed", icon: "seed", title: "Seed generator", text: "Roll a random map seed and pick a world size." },
  { href: "/tools/terrain", icon: "map", title: "Terrain settings", text: "Tune hills, coasts, biomes and rivers, then copy the boot commands." },
  { href: "/tools/parser", icon: "code", title: "Log parser generator", text: "Turn a console line into a pattern with named fields for bots and scripts." },
];

export default function Tools() {
  return (
    <PublicShell active="/tools">
      <h1 className="font-display text-2xl font-bold title-shadow">Free tools</h1>
      <p className="mb-4 text-sm text-soft">For Rust Console Edition server owners. No login needed.</p>
      <ul className="grid gap-3 sm:grid-cols-2">
        {TOOLS.map((t) => (
          <li key={t.href}>
            <Link href={t.href} className="card flex h-full gap-3">
              <Icon name={t.icon} size={28} className="shrink-0 text-white" />
              <span>
                <span className="block font-display text-lg font-bold">{t.title}</span>
                <span className="text-sm text-soft">{t.text}</span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </PublicShell>
  );
}
