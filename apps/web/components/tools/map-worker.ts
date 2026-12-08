import { generateMap, paintMap, type MapStyle } from "@kobabot/core/map-render";
import type { GenValues } from "@kobabot/core/tools";

type Job = { id: number; seed: number; size: number; px: number; style: MapStyle; gen: GenValues };

self.onmessage = (e: MessageEvent<Job>) => {
  const { id, seed, size, px, style, gen } = e.data;
  const map = generateMap({ seed, size, px, gen });
  const pixels = paintMap(map, style);
  (self as unknown as Worker).postMessage({ id, px, pixels, height: map.height, landShare: map.landShare, monuments: map.monuments }, [pixels.buffer, map.height.buffer]);
};
