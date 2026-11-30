// @ts-nocheck
export const clamp = (v, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, v));
export const fract = value => value - Math.floor(value);
export const tau = Math.PI * 2;

export function stream(capacity) {
  return { data: new Float32Array(capacity * 7), count: 0, revision: 0 };
}

export function vertex(out, x, y, z, r, g, b, alpha) {
  const a = out.data, i = out.count++ * 7;
  a[i] = x; a[i + 1] = y; a[i + 2] = z;
  a[i + 3] = r; a[i + 4] = g; a[i + 5] = b; a[i + 6] = alpha;
}

export function seeded(seed) {
  let state = 2166136261;
  for (const ch of seed) state = Math.imul(state ^ ch.charCodeAt(0), 16777619);
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
}
