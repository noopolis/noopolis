// Tokyo baked night light pools: street lamps along Ginza, Yurakucho, Kanda, Nihonbashi, Marunouchi and
// Ningyocho avenues, warm lantern spill along narrow yokocho alleys and the Yurakucho/Kanda gado-shita
// railway viaducts, while leaving the Imperial Palace moats dark between distant tower reflections.
import type { CityMap } from "../layout/city-map-data.ts";
import { WAY_TUNNEL } from "../layout/city-map-format.ts";
import { isViaductCorridor, tokyoZoneAt } from "../layout/tokyo-building-kind.ts";

export type LightSplat = (x: number, z: number, reach: number, peak: number, channel: number) => void;

const LAMP_REACH = 4.0;
const LAMP_PEAK = 135;
const NEON_REACH = 3.6;
const NEON_PEAK = 125;
const SOURCE_REACH = 0.85;

/** Splats Tokyo's street lamps, commercial neon glow and viaduct gado-shita pools in small yielded steps. */
export function* splatTokyoNightLight(map: CityMap, splat: LightSplat): Generator<void, void> {
  let ops = 0;

  // 1. Street-lamp and neon spill along drivable and pedestrian streets (excluding Kokyo dark palace/moats).
  for (const way of map.ways) {
    if (way.flags & WAY_TUNNEL) continue;
    if (way.kind === "footway" || way.kind === "cycleway" || way.kind === "steps") continue;
    const isMain = way.kind === "main" || way.kind === "busway";
    const isAlley = way.kind === "pedestrian" || way.kind === "service";
    const spacing = isMain ? 10 : isAlley ? 9 : 13;

    for (let i = 0; i + 1 < way.points.length; i++) {
      const a = way.points[i]!, b = way.points[i + 1]!;
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (len < 1.5) continue;
      const mx = (a[0] + b[0]) / 2, mz = (a[1] + b[1]) / 2;
      const zone = tokyoZoneAt(mx, mz);
      if (zone === "kokyo") continue;

      const steps = Math.max(1, Math.round(len / spacing));
      const neonArea = zone === "ginza" || zone === "kanda" || zone === "nihonbashi";
      for (let k = 0; k < steps; k++) {
        const t = (k + 0.5) / steps;
        const x = a[0] + (b[0] - a[0]) * t;
        const z = a[1] + (b[1] - a[1]) * t;
        splat(x, z, LAMP_REACH, isMain ? LAMP_PEAK : 95, 0);
        if (neonArea && (isMain || isAlley)) {
          splat(x, z, NEON_REACH, zone === "ginza" ? NEON_PEAK : 85, 1);
          splat(x, z, SOURCE_REACH, 165, 3);
        }
        if (++ops % 100 === 0) yield;
      }
    }
  }

  // 2. Warm gado-shita lantern spill along the Yurakucho and Kanda JR viaduct corridors.
  for (const rail of map.rails) {
    if (rail.kind !== "rail" || (rail.flags & WAY_TUNNEL)) continue;
    for (let i = 0; i + 1 < rail.points.length; i++) {
      const a = rail.points[i]!, b = rail.points[i + 1]!;
      const mx = (a[0] + b[0]) / 2, mz = (a[1] + b[1]) / 2;
      if (!isViaductCorridor(mx, mz)) continue;
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (len < 1.0) continue;
      const steps = Math.max(1, Math.round(len / 9));
      for (let k = 0; k < steps; k++) {
        const t = (k + 0.5) / steps;
        const x = a[0] + (b[0] - a[0]) * t;
        const z = a[1] + (b[1] - a[1]) * t;
        splat(x, z, 4.0, 130, 1);
        splat(x, z, 3.6, 105, 0);
        if (++ops % 100 === 0) yield;
      }
    }
  }
}
