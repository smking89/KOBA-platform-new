import Link from "next/link";
import { MONUMENT_NAMES } from "@kobabot/core/map-render";
import { GEN_GROUPS, GEN_PARAMS, NOISE_PARAMS, SEED_MAX, WORLD_SIZES } from "@kobabot/core/tools";
import { MapsShell } from "@/components/maps/MapsShell";

export const metadata = { title: "Wiki · KOBA Maps", description: "Rust Console Edition world size, seeds, grid and world generation boot commands explained." };

const DOCS = "https://rust-console-edition.gitbook.io/community-servers/feature-guides/world-generation";

export default function Wiki() {
  const toc = ["Seed and size", "The grid", "Boot commands", "Noise settings", "Sea level", "Monuments"];
  const id = (s: string) => s.toLowerCase().replace(/[^a-z]+/g, "-");
  return (
    <MapsShell active="/maps/wiki" title="Map wiki" intro="How Rust Console maps are made, in plain words. The official guide is the source of truth.">
      <nav className="card mb-4 flex flex-wrap gap-x-4 gap-y-1 text-sm" aria-label="On this page">
        {toc.map((t) => (
          <a key={t} href={`#${id(t)}`} className="underline">
            {t}
          </a>
        ))}
        <a href={DOCS} className="underline" rel="noopener" target="_blank">
          Official guide
        </a>
      </nav>
      <article className="space-y-4 text-sm text-soft">
        <section id={id("Seed and size")} className="card space-y-2">
          <h2 className="font-display text-lg font-bold text-white">Seed and size</h2>
          <p>The seed is a whole number from 1 to {SEED_MAX.toLocaleString("en-US")}. The same seed and size, with the same boot commands, always make the same map.</p>
          <p>Console servers run world sizes from {WORLD_SIZES[0]! / 1000}k up to {WORLD_SIZES.at(-1)! / 1000}k metres across. Most public servers use 3k to 4.5k. Set both under Map settings in your host&apos;s panel, then restart the server.</p>
          <p>
            Changing any boot command below changes the map, even with the same seed. <Link href="/maps" className="underline">Try a seed</Link>
          </p>
        </section>
        <section id={id("The grid")} className="card space-y-2">
          <h2 className="font-display text-lg font-bold text-white">The grid</h2>
          <p>The in-game map is split into squares about 146 metres wide. Columns are letters (A, B, … Z, then AA, AB…) and rows are numbers from 0 at the top. A 3.5k map has {Math.floor(3500 / 146.3)} squares across; a 4.5k map has {Math.floor(4500 / 146.3)}.</p>
        </section>
        <section id={id("Boot commands")} className="card space-y-3">
          <h2 className="font-display text-lg font-bold text-white">Boot commands</h2>
          <p>
            Put these in Custom Boot Commands, one per line, like <code className="rounded bg-[#0d1433] px-1">--terrain.elevation_hill 0.8</code>. Leave out any you don&apos;t change. <Link href="/tools/terrain" className="underline">Build them with the terrain editor</Link>
          </p>
          {GEN_GROUPS.map((g) => (
            <div key={g}>
              <h3 className="mb-1 font-bold text-white">{g}</h3>
              <ul className="divide-y divide-white/8 rounded-xl border border-line">
                {GEN_PARAMS.filter((p) => p.group === g).map((p) => (
                  <li key={p.key} className="grid gap-0.5 p-2.5">
                    <span className="font-semibold text-white">{p.label}</span>
                    <code className="text-xs text-koba-gold">--{p.key}</code>
                    <span>{p.hint}</span>
                    <span className="text-xs text-muted">
                      Default {p.def}, from {p.min} to {p.max}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </section>
        <section id={id("Noise settings")} className="card space-y-2">
          <h2 className="font-display text-lg font-bold text-white">Noise settings</h2>
          <p>Noise settings shape the land. Each takes four numbers: octaves (detail layers), frequency (how often it changes), amplitude (how strong) and offset (raises or lowers it).</p>
          <ul className="divide-y divide-white/8 rounded-xl border border-line">
            {NOISE_PARAMS.map((n) => (
              <li key={n.key} className="grid gap-0.5 p-2.5">
                <span className="font-semibold text-white">{n.label}</span>
                <code className="text-xs text-koba-gold">--{n.key}</code>
                <span className="text-xs text-muted">
                  Default {n.def.oct} octaves, frequency {n.def.freq}, amplitude {n.def.amp}, offset {n.def.offset}
                </span>
              </li>
            ))}
          </ul>
        </section>
        <section id={id("Sea level")} className="card space-y-2">
          <h2 className="font-display text-lg font-bold text-white">Sea level</h2>
          <p>
            <code className="rounded bg-[#0d1433] px-1">env.oceanlevel</code> raises the sea after the map is made. Small numbers flood beaches and low land; very high numbers cover most of the island. 0 is normal.
          </p>
        </section>
        <section id={id("Monuments")} className="card space-y-2">
          <h2 className="font-display text-lg font-bold text-white">Monuments</h2>
          <p>Bigger maps fit more monuments. KOBA Maps marks example spots so you can picture the layout; the game places the real ones.</p>
          <p>{MONUMENT_NAMES.join(", ")}.</p>
        </section>
      </article>
    </MapsShell>
  );
}
