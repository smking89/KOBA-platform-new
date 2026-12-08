import Link from "next/link";
import { MAP_PRESETS, presetGen } from "@kobabot/core/map-tools";
import { genCommands } from "@kobabot/core/tools";
import { MapsShell } from "@/components/maps/MapsShell";
import { CopyButton } from "@/components/tools/CopyButton";

export const metadata = { title: "Presets · KOBA Maps" };

export default function Presets() {
  return (
    <MapsShell active="/maps/presets" title="Presets" intro="Ready-made terrain settings. Preview one on any seed, then copy its boot commands into your server.">
      <ul className="grid gap-3 sm:grid-cols-2">
        {MAP_PRESETS.map((p) => {
          const cmds = genCommands(presetGen(p.id));
          return (
            <li key={p.id} className="card space-y-2">
              <p className="font-display text-lg font-bold">{p.name}</p>
              <p className="text-sm text-soft">{p.about}</p>
              <pre className="max-h-28 overflow-auto rounded-lg bg-[#0d1433] p-2 text-xs text-soft">{cmds.length ? cmds.join("\n") : "No boot commands needed."}</pre>
              <div className="flex flex-wrap gap-2">
                <Link href={`/maps?preset=${p.id}`} className="btn-primary">
                  Preview
                </Link>
                {cmds.length ? <CopyButton text={cmds.join("\n")} label="Copy commands" className="btn-ghost" /> : null}
              </div>
            </li>
          );
        })}
      </ul>
    </MapsShell>
  );
}
