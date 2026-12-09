import { clamp, fract, stream, tau, vertex, type Random, type WeatherScene, type WeatherState, type WeatherStream } from "./city-weather-geometry.ts";
import { cellHash, cellKey, lattice, type Lattice, type ViewWindow } from "./city-weather-lattice.ts";

const sides = 9;
// Pure, so a bundle that reaches this file through the layout facade without drawing weather drops it.
const circle: (readonly [number, number])[] = /* @__PURE__ */ Array.from({ length: sides }, (_, i) => [Math.cos(tau * i / sides), Math.sin(tau * i / sides)]);
// Puddles held at once, and lattice cells looked at per frame.
const pool = 1600, cells = 900;

// `weather.wet` is the wettest ground anywhere; `wetAt` how wet the ground is at a world point.
export type WetGround = (t: number, weather: WeatherState, daylight: number, windX: number, windZ: number,
  view: ViewWindow, pixels: number, wetAt?: (x: number, z: number) => number) => WeatherStream | undefined;

// Puddles half a metre to a few metres wide (`unit` metres per world unit) on open ground, one cell in a few of a
// lattice sized to the view; those smaller than a pixel are left out. Leaves blow over the same open spots.
export function wetGround(scene: WeatherScene, random: Random, unit: number): WetGround {
  const { groundAt, surfaceAt, inside } = scene;
  const seed = Math.floor(random() * 2 ** 31), metre = 1 / unit;
  // A puddle: centre, threshold, phase, then its rim as x, y, z offsets.
  const stride = 5 + sides * 3, puddles = new Float32Array(pool * stride);
  const slots = new Map<number, number>();
  let used = 0;
  const grid: Lattice = { cell: 1, level: 0, i0: 0, j0: 0, cols: 0, rows: 0 };
  const leafCount = 26;
  const out = stream(pool * sides * 3 + leafCount * 6);
  const free = (x: number, z: number, h: number): boolean => inside(x, z) && Math.abs(groundAt(x, z) - h) < .14 && surfaceAt(x, z) < h + .25;
  // The puddle of a cell, or -1 where none fits.
  function puddle(level: number, i: number, j: number, cell: number): number {
    const key = cellKey(level, i, j);
    const known = slots.get(key);
    if (known !== undefined) return known;
    let slot = -1;
    const x = (i + cellHash(seed, i, j, level, 2)) * cell, z = (j + cellHash(seed, i, j, level, 3)) * cell, y = groundAt(x, z);
    if (cellHash(seed, i, j, level, 1) < .4 && free(x, z, y)) {
      const size = Math.min(cell * .4, (.6 + 2 * cellHash(seed, i, j, level, 4)) * metre), angle = tau * cellHash(seed, i, j, level, 5);
      const cos = Math.cos(angle), sin = Math.sin(angle), k = used * stride;
      let ok = true;
      for (let e = 0; e < sides && ok; e++) {
        const [a = 0, b = 0] = circle[e] ?? [];
        const scale = size * (.72 + .45 * cellHash(seed, i, j, level, 10 + e)), u = a * scale, v = b * scale * .6;
        const dx = u * cos - v * sin, dz = u * sin + v * cos;
        if (!free(x + dx, z + dz, y)) ok = false;
        else { puddles[k + 5 + e * 3] = dx; puddles[k + 6 + e * 3] = groundAt(x + dx, z + dz) - y; puddles[k + 7 + e * 3] = dz; }
      }
      if (ok) {
        puddles[k] = x; puddles[k + 1] = y; puddles[k + 2] = z;
        puddles[k + 3] = .64 * cellHash(seed, i, j, level, 6); puddles[k + 4] = cellHash(seed, i, j, level, 7);
        slot = used++;
      }
    }
    slots.set(key, slot);
    return slot;
  }
  let shown = new Int32Array(cells), count = 0;
  return (t, weather, daylight, windX, windZ, view, pixels, wetAt) => {
    const { wet, sun, wind, rain } = weather;
    out.count = 0;
    count = 0;
    // A long pan fills the pool; it starts again before a frame could run out of room.
    if (used > pool - cells) { slots.clear(); used = 0; }
    const leaves = wind > .38;
    // Puddles under a pixel or two are left to the darkened wet ground.
    if (wet >= .035 || leaves) {
      const { cell, level, i0, j0, cols, rows } = lattice(view, 12, cells, Math.log2(4 * metre), grid);
      if (shown.length < cols * rows) shown = new Int32Array(cols * rows);
      if (leaves || 1.6 * metre * pixels >= 1.5) for (let j = j0; j < j0 + rows; j++) for (let i = i0; i < i0 + cols; i++) {
        const slot = puddle(level, i, j, cell);
        if (slot >= 0) shown[count++] = slot;
      }
    }
    if (wet >= .035 && 1.6 * metre * pixels >= 1.5) for (let n = 0; n < count; n++) {
      const k = (shown[n] ?? 0) * stride, threshold = puddles[k + 3] ?? 0;
      const x = puddles[k] ?? 0, y = puddles[k + 1] ?? 0, z = puddles[k + 2] ?? 0;
      const amount = clamp(((wetAt ? Math.min(wet, wetAt(x, z)) : wet) - threshold) / (1 - threshold));
      if (amount < .035) continue;
      const size = Math.sqrt(amount), alpha = (.19 + .18 * daylight) * Math.min(1, amount * 3);
      for (let e = 0; e < sides; e++) {
        vertex(out, x, y + .029, z, .47 + .20 * sun, .67 + .14 * sun, .78 + .12 * sun, alpha);
        for (let s = 0; s < 2; s++) {
          const q = k + 5 + (s ? e : (e + 1) % sides) * 3;
          vertex(out, x + (puddles[q] ?? 0) * size, y + (puddles[q + 1] ?? 0) * size + .029, z + (puddles[q + 2] ?? 0) * size,
            .42, .58, .70, alpha * .24);
        }
      }
    }
    // A gust carries small leaves above open ground even under a clear sky.
    const airborne = Math.min(count, Math.ceil(leafCount * clamp((wind - .38) / .62) * (1 - rain)));
    const reach = Math.min(4, view.across * .1);
    for (let n = 0; n < airborne; n++) {
      const k = (shown[Math.floor(n * count / airborne)] ?? 0) * stride, phase = puddles[k + 4] ?? 0;
      const life = fract(phase + t * (.09 + .13 * wind));
      const along = (life - .5) * reach, sway = .18 * Math.sin(life * tau + phase * 8);
      const x = (puddles[k] ?? 0) + along * windX - windZ * sway, z = (puddles[k + 2] ?? 0) + along * windZ + windX * sway;
      if (!inside(x, z)) continue;
      const floor = groundAt(x, z);
      if (surfaceAt(x, z) > floor + .24) continue;
      const y = floor + .08 + (.32 + .52 * wind) * Math.sin(life * Math.PI);
      const alpha = Math.min(1, life * 9, (1 - life) * 9);
      const length = clamp(view.across * .003, .07, .17), angle = life * 7 + phase * tau;
      const u = Math.cos(angle) * length, v = Math.sin(angle) * length;
      const r = (.57 + .22 * phase) * (.45 + .55 * daylight), g = (.58 - .12 * phase) * (.54 + .46 * daylight);
      vertex(out, x-u, y, z-v, r,g,.24,alpha);
      vertex(out, x-v*.4, y+.04, z+u*.4, r,g,.24,alpha);
      vertex(out, x+u, y+.03, z+v, r,g,.24,alpha);
      vertex(out, x+u, y+.03, z+v, r,g,.24,alpha);
      vertex(out, x+v*.4, y-.025, z-u*.4, r*.88,g*.90,.21,alpha);
      vertex(out, x-u, y, z-v, r,g,.24,alpha);
    }
    out.revision++;
    return out.count ? out : undefined;
  };
}
