// Runs the plain-number rules of the resident's shader (flat-night.ts, flat-lids.ts) in a test, from the text the shader gets.
import type { FaceMesh } from "./flat-pieces.ts";
import type { NearBody } from "./library/pack.ts";

const clamp = (v: number) => Math.max(0, Math.min(1, v));
const glsl = { abs: Math.abs, min: Math.min, max: Math.max, sqrt: Math.sqrt, length: Math.hypot, step: (edge: number, v: number) => Number(v >= edge),
  mix: (a: number, b: number, t: number) => a + (b - a) * t, smoothstep: (a: number, b: number, v: number) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); } };

export function runRule<const Out extends string>(text: string, takes: readonly string[], gives: readonly Out[]): (...values: number[]) => Record<Out, number> {
  const body = text.replace(/\bfloat /g, "let ").replace(/length\(vec2(\([\s\S]*?\))\);/g, "length$1;");
  return new Function(...Object.keys(glsl), `return (${takes.join()}) => {${body}\nreturn {${gives.join()}};}`)(...Object.values(glsl)) as (...values: number[]) => Record<Out, number>;
}

export const faceOf = (b: NearBody): FaceMesh => {
  const n = b.places.length / 4, [low, reach] = b.span, places = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) places[i * 3 + k] = b.places[i * 4 + k]! / 65535 * reach + low;
  return { places, index: b.index, uv: { count: n, getX: (i) => b.uv[i * 2]! / 65535, getY: (i) => b.uv[i * 2 + 1]! / 65535 },
    kind: (i) => b.places[i * 4 + 3]! > 32767 ? 4 : (b.joints[i * 4]! >> 7) + (b.joints[i * 4 + 1]! > 127 ? b.joints[i * 4]! > 127 ? 1 : 3 : 0) };
};

export interface Spot { readonly place: readonly [number, number, number]; readonly cloth: boolean; readonly area: number }

/** The sizes in cm² of the separate spots that are not cloth. `see` is asked at each point of a `width` by `height` picture that a
 *  triangle covers. Points touch in the picture, and over the seams of the picture where they are less than 3 mm apart on the body. */
export function spotsOf({ places, index, uv }: FaceMesh, width: number, height: number, takes: (corner: number) => boolean, see: (u: number, v: number, at: readonly [number, number, number], weights: readonly [number, number, number], corners: readonly [number, number, number]) => boolean): (Spot & { size: number })[] {
  const at = new Int32Array(width * height).fill(-1), points: (Spot & { px: number; py: number })[] = [];
  for (let t = 0; t < index.length; t += 3) {
    const three = [index[t]!, index[t + 1]!, index[t + 2]!] as const, [a, b, c] = three;
    if (!three.every(takes)) continue;
    const au = uv.getX(a) * width, av = uv.getY(a) * height, bu = uv.getX(b) * width - au, bv = uv.getY(b) * height - av, cu = uv.getX(c) * width - au, cv = uv.getY(c) * height - av, all = bu * cv - cu * bv;
    if (Math.abs(all) < 1e-9) continue;
    const p = [0, 1, 2].map((k) => places[b * 3 + k]! - places[a * 3 + k]!) as [number, number, number], q = [0, 1, 2].map((k) => places[c * 3 + k]! - places[a * 3 + k]!) as [number, number, number];
    const area = Math.hypot(p[1] * q[2] - p[2] * q[1], p[2] * q[0] - p[0] * q[2], p[0] * q[1] - p[1] * q[0]) / Math.abs(all) * 1e4;
    for (let y = Math.max(0, Math.floor(av + Math.min(0, bv, cv))); y < Math.min(height, av + Math.max(0, bv, cv)); y++) for (let x = Math.max(0, Math.floor(au + Math.min(0, bu, cu))); x < Math.min(width, au + Math.max(0, bu, cu)); x++) {
      const v = ((x + .5 - au) * cv - cu * (y + .5 - av)) / all, w = (bu * (y + .5 - av) - (x + .5 - au) * bv) / all;
      if (v < -.001 || w < -.001 || v + w > 1.001 || at[y * width + x]! >= 0) continue;
      const place = [0, 1, 2].map((k) => places[a * 3 + k]! + p[k]! * v + q[k]! * w) as [number, number, number];
      at[y * width + x] = points.length;
      points.push({ place, area, px: x, py: y, cloth: see((x + .5) / width, (y + .5) / height, place, [1 - v - w, v, w], three) });
    }
  }
  const up = points.map((_, i) => i), top = (i: number): number => { while (up[i] !== i) i = up[i] = up[up[i]!]!; return i; }, seams = new Map<string, number>();
  points.forEach(({ px, py, place, cloth }, i) => {
    if (cloth) return;
    let edge = false;
    for (const [x, y] of [[px + 1, py], [px, py + 1], [px - 1, py], [px, py - 1], [px + 1, py + 1], [px + 1, py - 1]] as const) {
      const j = x < 0 || y < 0 || x >= width || y >= height ? -1 : at[y * width + x]!;
      if (j < 0) edge = true; else if (!points[j]!.cloth) up[top(i)] = top(j);
    }
    if (edge) for (const shift of [0, .5]) {
      const key = shift + place.map((v) => Math.floor(v / .003 + shift)).join(), j = seams.get(key);
      if (j === undefined) seams.set(key, i); else up[top(i)] = top(j);
    }
  });
  const spots = new Map<number, Spot & { size: number }>();
  points.forEach((point, i) => { if (!point.cloth) { const k = top(i), s = spots.get(k); if (s) s.size += point.area; else spots.set(k, { ...point, size: point.area }); } });
  return [...spots.values()];
}
