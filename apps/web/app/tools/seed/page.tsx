import Link from "next/link";
import { PublicShell } from "@/components/PublicShell";
import { SeedTool } from "@/components/tools/SeedTool";

export const metadata = { title: "Seed generator · KOBA tools", description: "Random map seeds for Rust Console Edition servers." };

export default function Page() {
  return (
    <PublicShell active="/tools">
      <Link href="/tools" className="text-sm text-muted">Tools</Link>
      <h1 className="mb-1 font-display text-2xl font-bold title-shadow">Seed generator</h1>
      <p className="mb-4 text-sm text-soft">Any whole number is a valid seed. Each one makes a different map.</p>
      <SeedTool />
    </PublicShell>
  );
}
