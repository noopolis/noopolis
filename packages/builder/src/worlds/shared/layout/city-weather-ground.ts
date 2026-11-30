import type { CloudBank } from "./city-weather-clouds.ts";
import { at, clamp, fract, stream, tau, vertex, type Random, type WeatherScene, type WeatherState, type WeatherStream } from "./city-weather-geometry.ts";

const sides = 9;
const circle: (readonly [number, number])[] = Array.from({ length: sides }, (_, i) => [Math.cos(tau * i / sides), Math.sin(tau * i / sides)]);

interface Patch { x: number; y: number; z: number; edge: (readonly [number, number, number])[]; threshold: number; phase: number }

export type WetGround = (t: number, weather: WeatherState, daylight: number, windX: number, windZ: number,
  banks: readonly CloudBank[]) => WeatherStream | undefined;

export function wetGround(scene: WeatherScene, random: Random): WetGround {
  const { bounds, width, depth, span, groundAt, surfaceAt, inside } = scene;
  const patches: Patch[] = [], capacity = Math.round(clamp(Math.sqrt(width * depth) * .56, 13, 58));
  const shade = new Float32Array(sides * 3);
  const leafCount = Math.min(capacity, 26);
  const out = stream((capacity + 3) * sides * 3 + leafCount * 6);
  function free(x: number, z: number, h: number): boolean { return inside(x, z) && Math.abs(groundAt(x, z) - h) < .14 && surfaceAt(x, z) < h + .25; }
  for (let i = 0; i < capacity * 4 && patches.length < capacity; i++) {
    const x = bounds[0] + width * random(), z = bounds[2] + depth * random(), y = groundAt(x, z);
    if (!free(x, z, y)) continue;
    const size = clamp(span * (.010 + .014 * random()), .22, 1.8), angle = tau * random();
    const cos = Math.cos(angle), sin = Math.sin(angle), edge: (readonly [number, number, number])[] = [];
    for (const [a, b] of circle) {
      const scale = size * (.72 + random() * .45), u = a * scale, v = b * scale * .6;
      const dx = u * cos - v * sin, dz = u * sin + v * cos;
      if (!free(x + dx, z + dz, y)) break;
      edge.push([dx, groundAt(x + dx, z + dz) - y, dz]);
    }
    if (edge.length === sides) patches.push({ x, y, z, edge, threshold: random() * .64, phase: random() });
  }
  return (t, weather, daylight, windX, windZ, banks) => {
    const { wet, sun, wind, rain } = weather;
    out.count = 0;
    for (const bank of banks) {
      const opacity = bank.alpha * (.032 + .085 * sun) * (.45 + .55 * daylight);
      if (opacity < .015 || !inside(bank.cx, bank.cz)) continue;
      const x = bank.cx, z = bank.cz;
      const centerHeight = groundAt(x, z) + .015;
      for (const [j, [u, v]] of circle.entries()) {
        const dx = bank.size * (1.13 * u * Math.cos(bank.yaw) - .72 * v * Math.sin(bank.yaw));
        const dz = bank.size * (1.13 * u * Math.sin(bank.yaw) + .72 * v * Math.cos(bank.yaw));
        shade[j * 3] = x + dx; shade[j * 3 + 1] = groundAt(x + dx, z + dz) + .015; shade[j * 3 + 2] = z + dz;
      }
      for (let j = 0; j < sides; j++) {
        const a = j * 3, b = (j + 1) % sides * 3;
        if (!inside(at(shade, a), at(shade, a + 2)) || !inside(at(shade, b), at(shade, b + 2))) continue;
        vertex(out, x, centerHeight, z, .10, .16, .26, opacity);
        vertex(out, at(shade, b), at(shade, b + 1), at(shade, b + 2), .10, .16, .26, 0);
        vertex(out, at(shade, a), at(shade, a + 1), at(shade, a + 2), .10, .16, .26, 0);
      }
    }
    for (const p of patches) {
      const amount = clamp((wet - p.threshold) / (1 - p.threshold));
      if (amount < .035) continue;
      const size = Math.sqrt(amount), alpha = (.19 + .18 * daylight) * Math.min(1, amount * 3);
      for (let j = 0; j < sides; j++) {
        vertex(out, p.x, p.y + .029, p.z, .47 + .20 * sun, .67 + .14 * sun, .78 + .12 * sun, alpha);
        for (let i = 0; i < 2; i++) {
          const k = i ? j : (j + 1) % sides;
          const e = p.edge[k];
          if (!e) continue;
          vertex(out, p.x + e[0] * size, p.y + e[1] * size + .029, p.z + e[2] * size, .42, .58, .70, alpha * .24);
        }
      }
    }
    // A gust carries small leaves above open ground even under a clear sky.
    const airborne = Math.ceil(leafCount * clamp((wind - .38) / .62) * (1 - rain));
    for (let i = 0; i < Math.min(airborne, patches.length); i++) {
      const p = patches[i];
      if (!p) continue;
      const life = fract(p.phase + t * (.09 + .13 * wind));
      const along = (life - .5) * Math.min(4, span * .1), sway = .18 * Math.sin(life * tau + p.phase * 8);
      const x = p.x + along * windX - windZ * sway, z = p.z + along * windZ + windX * sway;
      if (!inside(x, z)) continue;
      const floor = groundAt(x, z);
      if (surfaceAt(x, z) > floor + .24) continue;
      const y = floor + .08 + (.32 + .52 * wind) * Math.sin(life * Math.PI);
      const alpha = Math.min(1, life * 9, (1 - life) * 9);
      const length = clamp(span * .003, .07, .17), angle = life * 7 + p.phase * tau;
      const u = Math.cos(angle) * length, v = Math.sin(angle) * length;
      const r = (.57 + .22 * p.phase) * (.45 + .55 * daylight), g = (.58 - .12 * p.phase) * (.54 + .46 * daylight);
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
