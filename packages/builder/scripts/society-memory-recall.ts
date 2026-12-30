// Selects the most relevant memories from an agent's Mneme bank for a Jungian council or room turn.
// Normalizes lexical overlap by memory length, weights recent episodic entries strongly, and applies a rolling
// cooldown penalty to recently recalled items so memories rotate naturally across turns.
export interface RecallEntry { text: string; secret?: boolean }

const STOP = new Set((
  "the and for with that this from have has had are was were not but can did get got you your her his its our their "
  + "they them she him who what when where why how all any one two out off into onto over about after before under "
  + "since while just still very also then than some more much most only here there today now "
  + "said says told tell asked like really think know want need will would could should going went came come back down "
  + "been being make made take took look looking right good well okay fine yeah dont cant wont didnt thats youre hes shes "
  + "theyre morning afternoon evening night day days time thing things home flat room house table kitchen sofa started "
  + "around little maybe never always every other same another something nothing someone everyone people feel feels "
  + "feeling already again later soon keep keeps kept put let see saw hear heard talk talking talked"
).split(" "));

const COOLDOWN_PENALTY = 0.85;

export const recallWords = (text: string): Set<string> =>
  new Set(text.toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9 ]+/g, " ").split(/\s+/).filter((word) => word.length >= 3 && !STOP.has(word)));

/** Picks up to `limit` memories (newest-first input from Mneme) matching the scene cue, with length-normalized overlap,
 * episodic recency boost, and optional cooldown penalty for `recentlyUsed` memories. */
export function recallMemories(
  entries: readonly RecallEntry[],
  cue: string,
  limit = 4,
  includeSecret = false,
  recentlyUsed?: ReadonlySet<string>,
): string[] {
  const usable = entries.filter((entry) => entry.text.trim() && (includeSecret || !entry.secret));
  if (!usable.length || limit <= 0) return [];
  const cueWords = recallWords(cue);
  const scored = usable.map((entry, index) => {
    const trimmed = entry.text.trim();
    const key = trimmed.toLowerCase();
    const words = recallWords(trimmed);
    let overlap = 0;
    for (const word of words) if (cueWords.has(word)) overlap += 1;
    const relevance = (overlap / Math.sqrt(Math.max(1, words.size))) * 2;
    const recency = ((usable.length - index) / usable.length) * 0.45 + 0.3 * Math.exp(-index / 4);
    const penalty = recentlyUsed && (recentlyUsed.has(key) || recentlyUsed.has(trimmed)) ? COOLDOWN_PENALTY : 0;
    return { text: trimmed, key, score: relevance + recency - penalty, index };
  });
  scored.sort((a, b) => b.score - a.score || a.index - b.index);
  const seen = new Set<string>(), out: string[] = [];
  for (const item of scored) {
    if (seen.has(item.key)) continue;
    seen.add(item.key);
    out.push(item.text);
    if (out.length >= limit) break;
  }
  return out;
}
