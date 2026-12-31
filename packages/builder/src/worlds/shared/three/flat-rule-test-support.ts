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
