import { MAP_STYLES } from "@kobabot/core/map-render";
import { MAP_PRESETS } from "@kobabot/core/map-tools";
import { WORLD_SIZES } from "@kobabot/core/tools";
import { MapsShell } from "@/components/maps/MapsShell";
import { MAP_API_PER_MINUTE } from "@/lib/map-api";

export const metadata = { title: "API · KOBA Maps" };

const Row = ({ k, v }: { k: string; v: string }) => (
  <li className="grid gap-0.5 p-2.5 sm:grid-cols-[120px_1fr]">
    <code className="text-koba-gold">{k}</code>
    <span>{v}</span>
  </li>
);

export default function Api() {
  const base = `${process.env.WEB_URL ?? "https://koba.games"}/api/maps`;
  return (
    <MapsShell active="/maps/api" title="Map API" intro="Free map pictures and data for your Discord bot or website. No key needed.">
      <div className="space-y-4 text-sm text-soft">
        <section className="card space-y-2">
          <h2 className="font-display text-lg font-bold text-white">Picture</h2>
          <pre className="overflow-x-auto rounded-lg bg-[#0d1433] p-2 text-xs">GET {base}/render?seed=1203214132&amp;size=4000</pre>
          <p>Returns a PNG with the grid and the KOBA mark. Safe to cache forever: the same query always gives the same picture.</p>
        </section>
        <section className="card space-y-2">
          <h2 className="font-display text-lg font-bold text-white">Data</h2>
          <pre className="overflow-x-auto rounded-lg bg-[#0d1433] p-2 text-xs">GET {base}/info?seed=1203214132&amp;size=4000</pre>
          <p>Returns JSON: land percent, grid squares across, example monument spots in metres from the top-left, and links to the picture and the map page.</p>
        </section>
        <section className="card space-y-2">
          <h2 className="font-display text-lg font-bold text-white">Options</h2>
          <ul className="divide-y divide-white/8 rounded-xl border border-line">
            <Row k="seed" v="Required. 1 to 2147483647." />
            <Row k="size" v={`World size: ${WORLD_SIZES.join(", ")}. Default 3500.`} />
            <Row k="px" v="Picture width: 256 or 512. Default 512." />
            <Row k="style" v={`${MAP_STYLES.map((s) => s.id).join(", ")}. Default ingame.`} />
            <Row k="preset" v={`${MAP_PRESETS.map((p) => p.id).join(", ")}. Default default.`} />
            <Row k="grid" v="0 hides the grid." />
          </ul>
          <p>Up to {MAP_API_PER_MINUTE} requests a minute from one address. Pictures come from KOBA&apos;s own generator: they show the style of a seed, not the exact in-game map. Please keep the KOBA mark.</p>
        </section>
      </div>
    </MapsShell>
  );
}
