import Link from "next/link";
import { PublicShell } from "@/components/PublicShell";
import { ParserTool } from "@/components/tools/ParserTool";

export const metadata = { title: "Log parser generator · KOBA tools", description: "Build patterns with named fields from Rust Console Edition console lines." };

export default function Page() {
  return (
    <PublicShell active="/tools">
      <Link href="/tools" className="text-sm text-muted">Tools</Link>
      <h1 className="mb-1 font-display text-2xl font-bold title-shadow">Log parser generator</h1>
      <p className="mb-4 text-sm text-soft">Paste a line from your server console, mark the parts that change, and copy a pattern your bot or script can use.</p>
      <ParserTool />
    </PublicShell>
  );
}
