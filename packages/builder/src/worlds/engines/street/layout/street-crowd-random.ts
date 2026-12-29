// The fixed random numbers and walker ids that every way of placing the crowd shares.

export function hashString(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return h >>> 0;
}

export function mixSeed(a: number, b: number, c: number): number {
  let h = Math.imul(a ^ 0x9e3779b9, 0x85ebca6b);
  h = Math.imul((h ^ b) ^ (h >>> 13), 0xc2b2ae35);
  h = Math.imul((h ^ c) ^ (h >>> 16), 0x27d4eb2d);
  return (h ^ (h >>> 15)) >>> 0;
}

export const increment = 0x6d2b79f5;
export function draw(state: number): number {
  let t = Math.imul(state ^ (state >>> 15), 1 | state);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

// Each path's walker ids, built once: a fresh string per walker per frame was thousands of them, and a kept string also
// keeps its hash for the maps keyed by id downstream.
const crowdIds = new Map<number | string, string[]>();
export function crowdId(path: number | string, slot: number): string {
  let ids = crowdIds.get(path);
  if (!ids) crowdIds.set(path, ids = []);
  return ids[slot] ??= `crowd.${path}.${slot}`;
}
