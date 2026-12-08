"use client";
import { useEffect, useRef, useState } from "react";
import type { MapStyle } from "@kobabot/core/map-render";
import { presetGen } from "@kobabot/core/map-tools";
import { type MapReply, drawGrid, drawWatermark } from "./draw";

/** One shared worker draws thumbnails one at a time, so a page of them doesn't freeze the phone. */
let worker: Worker | null = null;
let next = 0;
const queue: { id: number; msg: object; done: (r: MapReply) => void }[] = [];
let running = false;
function pump() {
  if (running || !queue.length) return;
  running = true;
  const job = queue.shift()!;
  worker ??= new Worker(new URL("../tools/map-worker.ts", import.meta.url), { type: "module" });
  worker.onmessage = (e: MessageEvent<MapReply>) => {
    running = false;
    job.done(e.data);
    pump();
  };
  worker.postMessage({ ...job.msg, id: job.id });
}
export function renderThumb(seed: number, size: number, px: number, preset = "default", style: MapStyle = "ingame") {
  return new Promise<MapReply>((done) => {
    queue.push({ id: ++next, msg: { seed, size, px, style, gen: presetGen(preset) }, done });
    pump();
  });
}

/** A small map picture with grid lines and the KOBA mark. */
export function MapThumb({ seed, size, px = 192, onLand }: { seed: number; size: number; px?: number; onLand?: (share: number) => void }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    let live = true;
    setReady(false);
    renderThumb(seed, size, px).then(async (r) => {
      if (!live || !ref.current) return;
      const ctx = ref.current.getContext("2d")!;
      ctx.putImageData(new ImageData(new Uint8ClampedArray(r.pixels), r.px, r.px), 0, 0);
      drawGrid(ctx, r.px, size, false);
      await drawWatermark(ctx, r.height, r.px);
      onLand?.(r.landShare);
      setReady(true);
    });
    return () => {
      live = false;
    };
  }, [seed, size, px]); // eslint-disable-line react-hooks/exhaustive-deps
  return <canvas ref={ref} width={px} height={px} className={`block aspect-square w-full rounded-lg bg-[#24395a] ${ready ? "" : "animate-pulse"}`} aria-label={`Map for seed ${seed}, ${size / 1000}k`} />;
}
