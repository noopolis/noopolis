// How one person waiting at a stop stands: their place in the queue's grid set off a little, and turned their own way
// (most toward the road, some looking up the street for the vehicle, a few half away), fixed by who they are so a
// replay stands everyone the same. The grid keeps people apart; this only keeps them from standing in ranks.
const hash = (text: string): number => {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return (h >>> 0) / 4294967296;
};

/** Units a waiting person may stand off their slot along and across the kerb, at resident scale 1. */
export const STANCE_ALONG = .16, STANCE_ACROSS = .1;

/** Where and which way the person `id` stands, waiting at `at` facing the road at `heading`. */
export function waitingStance(id: string, at: readonly number[], heading: number, scale = 1): { at: number[]; heading: number } {
  const a = hash(id), b = hash(id + "/b"), c = hash(id + "/c");
  const along = (a - .5) * 2 * STANCE_ALONG * scale, across = (b - .5) * 2 * STANCE_ACROSS * scale;
  const fx = Math.cos(heading), fz = Math.sin(heading);
  // Two in three face the road within 35 degrees; one in four looks up or down the street; the rest stand half turned.
  const turn = c < .66 ? (c / .66 - .5) * 1.2 : c < .91 ? (c < .785 ? 1 : -1) * (Math.PI / 2 - .25 + a * .5) : (b < .5 ? 1 : -1) * (2 + a * .6);
  return { at: [(at[0] ?? 0) - fz * along + fx * across, at[1] ?? 0, (at[2] ?? 0) + fx * along + fz * across, ...at.slice(3)], heading: heading + turn };
}
