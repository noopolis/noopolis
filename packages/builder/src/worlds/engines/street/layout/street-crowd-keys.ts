// A district path's key and seed for the crowd: independent of how many paths came before it.
function hashText(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return h >>> 0;
}

/**
 * A district path's key and seed: the district's id and the path's ends and length to the centimetre. A path that
 * repeats another's ends and length gets a counter, in the order they were traced inside the district alone.
 */
export function districtKey(district: string, points: readonly (readonly number[])[], taken: Set<string>): { key: string; seed: number } {
  const first = points[0]!, last = points[points.length - 1]!;
  const cm = (v: number | undefined): number => Math.round((v ?? 0) * 100);
  let key = `${district}:${cm(first[0])},${cm(first[2])}:${cm(last[0])},${cm(last[2])}:${points.length}`;
  for (let n = 1; taken.has(key); n++) key = `${key.replace(/#\d+$/, "")}#${n}`;
  taken.add(key);
  return { key, seed: hashText(key) };
}
