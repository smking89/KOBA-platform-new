import Link from "next/link";
import { PublicShell } from "@/components/PublicShell";
import { MapStudio } from "@/components/tools/MapStudio";

export const metadata = { title: "Map studio · KOBA tools", description: "Preview Rust Console Edition map seeds, sizes and terrain settings with KOBA's own map generator." };

export default async function Page({ searchParams }: { searchParams: Promise<{ seed?: string; size?: string; style?: string }> }) {
  const q = await searchParams;
  return (
    <PublicShell active="/tools" wide>
      <Link href="/tools" className="text-sm text-muted">
        Tools
      </Link>
      <h1 className="mb-1 font-display text-2xl font-bold title-shadow">Map studio</h1>
      <p className="mb-4 text-sm text-soft">Try seeds, sizes and terrain settings, then download the picture or share the link.</p>
      <MapStudio initial={q} />
    </PublicShell>
  );
}
