import Link from "next/link";
import { PublicShell } from "@/components/PublicShell";
import { TerrainTool } from "@/components/tools/TerrainTool";

export const metadata = { title: "Terrain settings · KOBA tools", description: "World generation boot commands for Rust Console Edition servers." };

export default function Page() {
  return (
    <PublicShell active="/tools" wide>
      <Link href="/tools" className="text-sm text-muted">Tools</Link>
      <h1 className="mb-1 font-display text-2xl font-bold title-shadow">Terrain settings</h1>
      <p className="mb-4 text-sm text-soft">Settings and defaults from the official community server docs. Only changed settings are written.</p>
      <TerrainTool />
    </PublicShell>
  );
}
