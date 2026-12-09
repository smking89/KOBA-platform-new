import Link from "next/link";
import { Icon } from "../Icon";

/** Points free map users to the real thing: a connected server's Live map shows where monuments actually landed. */
export function LiveMapCallout() {
  return (
    <div className="flex gap-3 rounded-xl border border-line bg-[#0d1433] p-3 text-sm">
      <Icon name="map" size={20} className="mt-0.5 shrink-0 text-white" />
      <div className="space-y-1">
        <p className="font-semibold text-white">Want the exact monument spots?</p>
        <p className="text-xs text-soft">Connect your server in the KOBA dashboard. Its Live map reads where every monument really landed from your server and shows live events like Cargo Ship and Patrol Heli.</p>
        <Link href="/dashboard" className="inline-flex min-h-10 items-center text-xs font-semibold text-white underline">
          Connect your server
        </Link>
      </div>
    </div>
  );
}
