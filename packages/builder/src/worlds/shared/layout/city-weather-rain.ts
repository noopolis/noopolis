import { clamp, fract, stream, vertex, type Random, type WeatherScene, type WeatherStream } from "./city-weather-geometry.ts";
import { cellHash, cellKey, lattice, type Lattice, type ViewWindow } from "./city-weather-lattice.ts";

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

// `rainfall` is the most rain anywhere; `rainAt` the rain level at a world point (where a front or shower is).
export type RainField = (t: number, rainfall: number, wind: number, windX: number, windZ: number, light: number,
  view: ViewWindow, rainAt?: (x: number, z: number) => number) => WeatherStream | undefined;

const capacity = 1600;

// Drops sit one to a cell of a world-anchored lattice sized to the view: streaks read at every zoom, a pan keeps
// them in place, and far out they thin to a grey veil. They fall at a raindrop's terminal velocity (`unit` metres per
// world unit) and stop on the first roof or wall upwind.
export function rainField(scene: WeatherScene, random: Random, unit: number): RainField {
  const { bounds, ceiling, groundAt, surfaceAt, land } = scene;
  const out = stream(capacity * 2), seed = Math.floor(random() * 2 ** 31);
  const grid: Lattice = { cell: 1, level: 0, i0: 0, j0: 0, cols: 0, rows: 0 };
  // Where a cell's drop lands: its floor (NaN outside the world), then its hit and the slant it was traced for. A new
  // slant re-traces a budget of drops a frame; the rest keep their last hit until their turn.
  const hits = new Map<number, number>(), floors = new Map<number, number>(), traced = new Map<number, number>();
  let slant = 0;
  const metre = 1 / unit, base = groundAt((bounds[0] + bounds[1]) / 2, (bounds[2] + bounds[3]) / 2);
  let lastX = NaN, lastZ = NaN;
  return (t, rainfall, wind, windX, windZ, light, view, rainAt) => {
    out.count = 0;
    // Fine angular increments share the physical roof queries across redraws.
    // Positions and collision use exactly the same slant.
    const sx = Math.round(windX * wind * .42 * 50) / 50, sz = Math.round(windZ * wind * .42 * 50) / 50;
    if (sx !== lastX || sz !== lastZ) slant++;
    if (hits.size > capacity * 8) { hits.clear(); traced.clear(); }
    if (floors.size > capacity * 8) floors.clear();
    let budget = 240;
    lastX = sx; lastZ = sz;
    if (rainfall < .015) return undefined;
    const { cell, level, i0, j0, cols, rows } = lattice(view, 30, capacity, Math.log2(.25), grid);
    const across = view.across, far = clamp((across * unit - 120) / 1400);
    // Drops start high enough to cross the view and never below the roofs.
    const column = Math.max(ceiling - base + 1.5, Math.min(across * (.3 - .2 * far), 900 * metre));
    const r = .57 + .20 * light, g = .68 + .19 * light, b = .81 + .16 * light, reach = Math.max(.1, across / 40);
    for (let j = j0; j < j0 + rows; j++) for (let i = i0; i < i0 + cols; i++) {
      const pick = cellHash(seed, i, j, level, 1);
      if (pick > rainfall ** .8) continue;
      const x = (i + cellHash(seed, i, j, level, 2)) * cell, z = (j + cellHash(seed, i, j, level, 3)) * cell;
      if (x < view.x0 || x > view.x1 || z < view.z0 || z > view.z1) continue;
      // A drop falls only where the band or a shower is raining.
      const here = rainAt ? Math.min(rainfall, rainAt(x, z)) : rainfall;
      if (here < .015 || pick > here ** .8) continue;
      const length = reach * (.6 + .55 * here), strength = (.34 + .43 * here) * (1 - .65 * far);
      const key = cellKey(level, i, j);
      let floor = floors.get(key);
      if (floor === undefined) floors.set(key, (floor = land(x, z) ? groundAt(x, z) : NaN));
      if (Number.isNaN(floor)) continue;
      const top = floor + column * (.85 + .3 * cellHash(seed, i, j, level, 4));
      let hit = hits.get(key);
      // A drop seen for the first time is always traced, so the same view and weather always draw the same rain.
      if (hit === undefined || (traced.get(key) !== slant && budget-- > 0)) {
        hits.set(key, (hit = rainImpact(x, z, floor, Math.min(top, ceiling + 1), sx, sz, surfaceAt)));
        traced.set(key, slant);
      }
      const depth = top - hit - .025;
      if (depth <= 0) continue;
      const streak = length * (.75 + .5 * cellHash(seed, i, j, level, 5)), span = depth + streak;
      // Terminal velocity of a raindrop, 7.5 to 11.5 m/s.
      const speed = (7.5 + 4 * cellHash(seed, i, j, level, 6)) * metre;
      const fall = fract(cellHash(seed, i, j, level, 7) + t * speed / span) * span;
      const tail = Math.max(hit + .025, top - Math.max(0, fall - streak));
      const head = Math.max(hit + .025, top - fall);
      const alpha = clamp((tail - head) / streak) * strength;
      if (alpha < .02 || out.count >= capacity * 2) continue;
      vertex(out, x - sx * (tail - floor), tail, z - sz * (tail - floor), r, g, b, .32 * alpha);
      vertex(out, x - sx * (head - floor), head, z - sz * (head - floor), r, g, b, alpha);
    }
    out.revision++;
    return out.count ? out : undefined;
  };
}
