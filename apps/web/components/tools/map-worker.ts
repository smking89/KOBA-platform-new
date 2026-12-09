import { generateMap, paintMap, type MapStyle } from "@kobabot/core/map-render";
import { seedMask, shapeScore, type ShapeMask } from "@kobabot/core/map-tools";
import { randomSeed, type GenValues } from "@kobabot/core/tools";

type RenderJob = { kind?: "render"; id: number; seed: number; size: number; px: number; style: MapStyle; gen: GenValues; wanted?: string[] };
type ShapeJob = { kind: "shape"; id: number; size: number; target: { n: number; cells: number[] }; count: number };

self.onmessage = (e: MessageEvent<RenderJob | ShapeJob>) => {
  const d = e.data;
  if (d.kind === "shape") {
    // Tries random seeds and reports the best matches as it goes.
    const target: ShapeMask = { n: d.target.n, cells: Uint8Array.from(d.target.cells) };
    const best: { seed: number; score: number }[] = [];
    for (let i = 0; i < d.count; i++) {
      const seed = randomSeed();
      const score = shapeScore(target, seedMask(seed, d.size, target.n));
      best.push({ seed, score });
      best.sort((a, b) => b.score - a.score);
      best.length = Math.min(best.length, 8);
      if (i % 10 === 9 || i === d.count - 1) (self as unknown as Worker).postMessage({ kind: "shape", id: d.id, done: i + 1, best });
    }
    return;
  }
  const { id, seed, size, px, style, gen, wanted } = d;
  try {
    const map = generateMap({ seed, size, px, gen, wanted });
    const pixels = paintMap(map, style);
    (self as unknown as Worker).postMessage({ id, px, pixels, height: map.height, landShare: map.landShare, monuments: map.monuments }, [pixels.buffer, map.height.buffer]);
  } catch (err) {
    // Always answer, so the page never waits forever on a map that failed to draw.
    (self as unknown as Worker).postMessage({ id, px, error: String(err) });
  }
};
