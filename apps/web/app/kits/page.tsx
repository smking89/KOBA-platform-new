import { PublicShell } from "@/components/PublicShell";
import { KitBuilder } from "@/components/KitBuilder";

export const metadata = { title: "KOBA kit builder · Rust Console", description: "Build Rust Console Edition kits by picture, copy the console commands, or connect your server. No login." };

export default async function Kits({ searchParams }: { searchParams: Promise<{ kit?: string }> }) {
  const { kit } = await searchParams;
  return (
    <PublicShell active="/kits" wide>
      <h1 className="mb-1 font-display text-2xl font-bold title-shadow">Kit builder</h1>
      <p className="mb-4 text-sm text-soft">Pick items by picture, set amounts and skins, and copy the Rust Console kit commands. No login needed. Commands use the console kit manager, not PC plugins.</p>
      <KitBuilder initial={kit} />
    </PublicShell>
  );
}
