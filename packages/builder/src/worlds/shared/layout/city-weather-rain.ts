import { clamp, fract, stream, vertex, type Random, type WeatherScene, type WeatherStream } from "./city-weather-geometry.ts";

// Trace the falling column from the sky. A roof upwind of the nominal ground
// hit can intercept the drop before it ever reaches the clear pavement below.
export function rainImpact(x: number, z: number, ground: number, ceiling: number, slopeX: number, slopeZ: number,
  surfaceAt: (x: number, z: number) => number): number {
  const at = (y: number): number => surfaceAt(x - slopeX * (y - ground), z - slopeZ * (y - ground));
  const drift = Math.hypot(slopeX, slopeZ) * (ceiling - ground);
  if (drift < .001) return Math.max(ground, at(ground));
  const steps = Math.min(192, Math.max(2, Math.ceil(drift / .32)));
  let upper = ceiling;
  for (let i = 1; i <= steps; i++) {
    let lower = ceiling - (ceiling - ground) * i / steps;
    if (lower <= at(lower) + .005) {
      for (let j = 0; j < 7; j++) {
        const mid = (upper + lower) * .5;
        if (mid <= at(mid) + .005) lower = mid; else upper = mid;
      }
      return upper;
    }
    upper = lower;
  }
  return ground;
}

interface Drop { x: number; z: number; floor: number; top: number; length: number; phase: number; speed: number; hit?: number | undefined }

export type RainField = (t: number, rainfall: number, wind: number, windX: number, windZ: number, light: number) => WeatherStream | undefined;

export function rainField(scene: WeatherScene, random: Random): RainField {
  const { span, bounds, width, depth, ceiling, groundAt, surfaceAt, inside } = scene;
  const capacity = Math.round(clamp(Math.sqrt(width * depth) * 3.8, 88, 400));
  const out = stream(capacity * 2), drops: Drop[] = [];
  // Stratification keeps even light showers spread over the map.
  const columns = Math.min(capacity, Math.ceil(Math.sqrt(capacity * width / depth)));
  const rows = Math.ceil(capacity / columns);
  const cells = Array.from({ length: columns * rows }, (_, i) => i);
  for (let i = cells.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    const a = cells[i] ?? i, b = cells[j] ?? j;
    cells[i] = b;
    cells[j] = a;
  }
  for (const cell of cells.slice(0, capacity)) {
    const x = bounds[0] + (cell % columns + random()) * width / columns;
    const z = bounds[2] + (Math.floor(cell / columns) + random()) * depth / rows;
    if (!inside(x, z)) continue;
    const floor = groundAt(x, z);
    // Physical raindrop terminal velocity: ~7.5 to 11.5 m/s (~4.3 to 6.6 world units/s at 1.75 m/unit).
    drops.push({ x, z, floor, top: ceiling + span * (.006 + random() * .035),
      length: clamp(span * (.026 + random() * .023), .45, 2.7), phase: random(), speed: 4.3 + 2.3 * random() });
  }
  let lastX = NaN, lastZ = NaN;
  return (t, rainfall, wind, windX, windZ, light) => {
    out.count = 0;
    // Fine angular increments share the physical roof queries across redraws.
    // Positions and collision use exactly the same slant.
    const sx = Math.round(windX * wind * .42 * 100) / 100, sz = Math.round(windZ * wind * .42 * 100) / 100;
    const shifted = sx !== lastX || sz !== lastZ;
    lastX = sx; lastZ = sz;
    const active = rainfall < .015 ? 0 : Math.ceil(drops.length * rainfall ** .8);
    for (const [i, d] of drops.entries()) {
      if (shifted) d.hit = undefined;
      if (i >= active) continue;
      d.hit ??= rainImpact(d.x, d.z, d.floor, d.top, sx, sz, surfaceAt);
      const depth = d.top - d.hit - .025;
      if (depth <= 0) continue;
      const length = d.length * (.6 + .55 * rainfall);
      const column = depth + length;
      const cycleSpeed = clamp(d.speed / Math.max(4, column), .38, 1.45);
      const fall = fract(d.phase + t * cycleSpeed) * column;
      const tail = Math.max(d.hit + .025, d.top - Math.max(0, fall - length));
      const head = Math.max(d.hit + .025, d.top - fall);
      const alpha = clamp((tail - head) / length) * (.34 + .43 * rainfall);
      if (alpha < .02) continue;
      const r = .57 + .20 * light, g = .68 + .19 * light, b = .81 + .16 * light;
      vertex(out, d.x - sx * (tail - d.floor), tail, d.z - sz * (tail - d.floor), r, g, b, .32 * alpha);
      vertex(out, d.x - sx * (head - d.floor), head, d.z - sz * (head - d.floor), r, g, b, alpha);
    }
    out.revision++;
    return out.count ? out : undefined;
  };
}
