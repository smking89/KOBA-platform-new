"use client";
import { useState } from "react";
import { Select } from "@/components/Select";
import { Stepper } from "@/components/Stepper";

type Option = { value: string; label: string };

/**
 * Build a widget's embed code: pick the options, see it live underneath, copy one line of HTML.
 * kind "map" and "wipe" need a game server; "rankings" picks a board.
 */
export function EmbedBuilder({ kind, web, servers = [] }: { kind: "map" | "wipe" | "rankings"; web: string; servers?: Option[] }) {
  const [server, setServer] = useState(servers[0]?.value ?? "");
  const [type, setType] = useState("players");
  const [limit, setLimit] = useState(10);
  const [region, setRegion] = useState("");
  const [wipe, setWipe] = useState(true);
  const [clear, setClear] = useState(false);
  const [copied, setCopied] = useState(false);

  const q = new URLSearchParams();
  let path = "";
  let height = 720;
  if (kind === "rankings") {
    path = "/embed/rankings";
    q.set("type", type);
    q.set("limit", String(limit));
    if (type === "clans" && region) q.set("region", region);
    height = 130 + limit * 64;
  } else {
    path = `/embed/${kind}/${server}`;
    if (kind === "map" && !wipe) q.set("wipe", "0");
    height = kind === "map" ? (wipe ? 1020 : 820) : 300;
  }
  if (clear) q.set("bg", "clear");
  const qs = q.toString();
  const src = `${web}${path}${qs ? `?${qs}` : ""}`;
  const title = kind === "map" ? "Live map" : kind === "wipe" ? "Wipe info" : "KOBA rankings";
  const code = `<iframe src="${src}"\n  width="100%" height="${height}" style="border:0;border-radius:16px"\n  loading="lazy" title="${title}"></iframe>`;
  const needsServer = kind !== "rankings";

  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2">
        {needsServer ? (
          <label className="block space-y-1.5 sm:col-span-2">
            <span className="text-sm font-semibold text-white">Server</span>
            {servers.length ? (
              <Select value={server} onChange={(e) => setServer(e.target.value)} className="field" aria-label="Server">
                {servers.map((s) => (
                  <option key={s.value} value={s.value}>
                    {s.label}
                  </option>
                ))}
              </Select>
            ) : (
              <p className="text-sm text-soft">No KOBA servers are synced yet. Once one is, pick it here.</p>
            )}
          </label>
        ) : (
          <>
            <label className="block space-y-1.5">
              <span className="text-sm font-semibold text-white">Leaderboard</span>
              <Select value={type} onChange={(e) => setType(e.target.value)} className="field" aria-label="Leaderboard">
                <option value="players">Top players</option>
                <option value="clans">Top clans</option>
                <option value="servers">Top servers</option>
              </Select>
            </label>
            {type === "clans" ? (
              <label className="block space-y-1.5">
                <span className="text-sm font-semibold text-white">Region</span>
                <Select value={region} onChange={(e) => setRegion(e.target.value)} className="field" aria-label="Region">
                  <option value="">Everywhere</option>
                  <option value="na">NA</option>
                  <option value="eu">EU</option>
                  <option value="oce">OCE</option>
                  <option value="asia-sa">Asia / SA</option>
                </Select>
              </label>
            ) : null}
            <div className="block">
              <span className="text-sm font-semibold text-white">Rows</span>
              <Stepper value={limit} min={5} max={25} onChange={setLimit} label="Rows" />
            </div>
          </>
        )}
        {kind === "map" ? (
          <label className="flex min-h-10 items-center gap-2 text-sm">
            <input type="checkbox" checked={wipe} onChange={(e) => setWipe(e.target.checked)} className="size-4 accent-[#22c55e]" /> Show the wipe card
          </label>
        ) : null}
        <label className="flex min-h-10 items-center gap-2 text-sm">
          <input type="checkbox" checked={clear} onChange={(e) => setClear(e.target.checked)} className="size-4 accent-[#22c55e]" /> See-through background (stream overlays)
        </label>
      </div>
      <figure className="min-w-0">
        <figcaption className="mb-1 flex items-center justify-between gap-2 text-xs font-bold tracking-wide text-koba-gold uppercase">
          Paste this on your site
          <button
            type="button"
            className="btn-ghost min-h-9 px-3 text-xs normal-case"
            disabled={needsServer && !server}
            onClick={() => {
              void navigator.clipboard.writeText(code);
              setCopied(true);
              setTimeout(() => setCopied(false), 1500);
            }}
          >
            {copied ? "Copied" : "Copy code"}
          </button>
        </figcaption>
        <pre className="overflow-x-auto rounded-xl border border-line bg-[#0b1230] p-3 text-xs leading-relaxed text-[#dfe6ff]">
          <code>{needsServer && !server ? "Pick a server first." : code}</code>
        </pre>
      </figure>
      {!needsServer || server ? (
        <div>
          <p className="mb-1 text-xs font-bold tracking-wide text-koba-gold uppercase">Live preview</p>
          <iframe key={src} src={src} title={title} loading="lazy" className="block w-full rounded-2xl border border-line" style={{ height: Math.min(height, 760) }} />
        </div>
      ) : null}
    </div>
  );
}
