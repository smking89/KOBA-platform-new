import Link from "next/link";
import { PublicShell } from "@/components/PublicShell";
import { TextStyler } from "@/components/TextStyler";

export const metadata = { title: "Text styler · KOBA tools", description: "Gradient and colour text for Rust Console Edition in-game messages." };

export default function Page() {
  return (
    <PublicShell active="/tools">
      <Link href="/tools" className="text-sm text-muted">Tools</Link>
      <h1 className="mb-1 font-display text-2xl font-bold title-shadow">Text styler</h1>
      <p className="mb-4 text-sm text-soft">Style in-game messages with gradients, colours and sizes. Emojis don't show in game, so leave them out.</p>
      <TextStyler />
    </PublicShell>
  );
}
