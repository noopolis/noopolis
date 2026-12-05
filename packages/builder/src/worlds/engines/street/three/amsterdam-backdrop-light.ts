// The night light of the Amsterdam map, baked once into a two-channel texture over its ground (map-tiles.ts LightMap):
// each street lamp lays a warm pool round its foot in the first channel, and each red-light window spills red onto
// the street in front of it in the second. The ground, the walls and everything standing in the street sample it by
// their position after dusk; the water mirrors it.
import { GROUND_Y } from "../layout/amsterdam-map-levels.ts";
import type { AmsterdamMap } from "../layout/amsterdam-map-data.ts";
import type { LightMap } from "../../../shared/three/map-tiles.ts";

// Units per texel, and each light's reach and strength (255 is full).
export const LIGHT_TEXEL = 0.7;
const LAMP_REACH = 3.4, LAMP_PEAK = 150;
const RED_REACH = 1.7, RED_PEAK = 120, RED_OUT = 0.55, RED_STEP = 0.6;

/** The baked light of the map's lamps and of the red-light fronts (building index to outline edge indices). */
export function bakeLight(map: AmsterdamMap, red: ReadonlyMap<number, ReadonlySet<number>>): LightMap {
  const [l, r, n, f] = map.bounds;
  const width = Math.max(1, Math.ceil((r - l) / LIGHT_TEXEL) + 1), height = Math.max(1, Math.ceil((f - n) / LIGHT_TEXEL) + 1);
  const data = new Uint8Array(width * height * 2);
  // A smooth round splat, added and held at full.
  const splat = (x: number, z: number, reach: number, peak: number, channel: number): void => {
    const cx = (x - l) / LIGHT_TEXEL, cz = (z - n) / LIGHT_TEXEL, radius = reach / LIGHT_TEXEL;
    for (let j = Math.max(0, Math.ceil(cz - radius)); j <= Math.min(height - 1, Math.floor(cz + radius)); j++)
      for (let i = Math.max(0, Math.ceil(cx - radius)); i <= Math.min(width - 1, Math.floor(cx + radius)); i++) {
        const d = ((i - cx) ** 2 + (j - cz) ** 2) / (radius * radius);
        if (d >= 1) continue;
        const at = (j * width + i) * 2 + channel;
        data[at] = Math.min(255, data[at]! + Math.round(peak * (1 - d) * (1 - d)));
      }
  };
  for (const item of map.furniture) if (item.kind === "lamp") splat(item.at[0], item.at[1], LAMP_REACH, LAMP_PEAK, 0);
  for (const [index, edges] of red) {
    const ring = map.buildings[index]?.rings[0];
    if (!ring) continue;
    for (const edge of edges) {
      const a = ring[edge], b = ring[(edge + 1) % ring.length];
      if (!a || !b) continue;
      // The outline runs counter-clockwise, so the street lies to the right of each edge.
      const dx = b[0] - a[0], dz = b[1] - a[1], length = Math.hypot(dx, dz) || 1, nx = dz / length, nz = -dx / length;
      const steps = Math.max(1, Math.round(length / RED_STEP));
      for (let k = 0; k < steps; k++) {
        const t = (k + 0.5) / steps;
        splat(a[0] + dx * t + nx * RED_OUT, a[1] + dz * t + nz * RED_OUT, RED_REACH, RED_PEAK, 1);
      }
    }
  }
  // Texel i holds the light at l + i texels, so the texture's edge lies half a texel further out.
  const half = LIGHT_TEXEL / 2;
  return { width, height, data, frame: [l - half, n - half, width * LIGHT_TEXEL, height * LIGHT_TEXEL], floor: GROUND_Y };
}
