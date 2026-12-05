export { at } from "./array-at.ts";

// The weather state a frame carries: values run 0 to 1, the wind direction in degrees.
export interface WeatherState { cloud: number; rain: number; sun: number; wet: number; wind: number; direction: number }

// A stream of seven floats per vertex (x, y, z, r, g, b, alpha); the first `count` are active.
export interface WeatherStream { data: Float32Array; count: number; revision: number; closed?: boolean }

// The surface a weather builds on, in world space.
export interface WeatherScene {
  bounds: readonly [number, number, number, number];
  width: number;
  depth: number;
  span: number;
  ceiling: number;
  inside(x: number, z: number): boolean;
  // Where the world has ground at all (rain and the clouds' reach); the scene's own mesh (inside) may cover less.
  land(x: number, z: number): boolean;
  groundAt(x: number, z: number): number;
  surfaceAt(x: number, z: number): number;
}

export type Random = () => number;

export const clamp = (v: number, lo = 0, hi = 1): number => Math.max(lo, Math.min(hi, v));
export const fract = (value: number): number => value - Math.floor(value);
export const tau = Math.PI * 2;

export function stream(capacity: number): WeatherStream {
  return { data: new Float32Array(capacity * 7), count: 0, revision: 0 };
}

export function vertex(out: WeatherStream, x: number, y: number, z: number, r: number, g: number, b: number, alpha: number): void {
  const a = out.data, i = out.count++ * 7;
  a[i] = x; a[i + 1] = y; a[i + 2] = z;
  a[i + 3] = r; a[i + 4] = g; a[i + 5] = b; a[i + 6] = alpha;
}

export function seeded(seed: string): Random {
  let state = 2166136261;
  for (const ch of seed) state = Math.imul(state ^ ch.charCodeAt(0), 16777619);
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
}
