// Selects the most relevant memories from an agent's Mneme bank for a Jungian council or room turn.
// Keeps the prompt tight enough for small local models while grounding every line in lived history and today's events.
export interface RecallEntry { text: string; secret?: boolean }

const STOP = new Set((
  "the and for with that this from have has had are was were not but can did get got you your her his its our their "
  + "they them she him who what when where why how all any one two out off into onto over about after before under "
  + "since while just still very also then than some more much most only here there today now"
).split(" "));

const tokens = (text: string): Set<string> =>
  new Set(text.toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9 ]+/g, " ").split(/\s+/).filter((word) => word.length >= 3 && !STOP.has(word)));

/** Picks up to `limit` memories (newest-first input from Mneme) matching the scene cue, with a recency tie-breaker. */
export function recallMemories(entries: readonly RecallEntry[], cue: string, limit = 4, includeSecret = false): string[] {
  const usable = entries.filter((entry) => entry.text.trim() && (includeSecret || !entry.secret));
  if (!usable.length || limit <= 0) return [];
  const cueWords = tokens(cue);
  const scored = usable.map((entry, index) => {
    const words = tokens(entry.text);
    let overlap = 0;
    for (const word of words) if (cueWords.has(word)) overlap += 1;
    // Slight recency boost so memories learned earlier today surface naturally alongside core life memories.
    const recency = (usable.length - index) / (usable.length * 4);
    return { text: entry.text.trim(), score: overlap + recency, index };
  });
  scored.sort((a, b) => b.score - a.score || a.index - b.index);
  const seen = new Set<string>(), out: string[] = [];
  for (const item of scored) {
    const key = item.text.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(item.text);
    if (out.length >= limit) break;
  }
  return out;
}
