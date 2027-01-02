// Nearness of words with no model and no server: hashed pieces of words, a centroid per person.
// The same text always gives the same vector, so a recording needs no stored vectors to replay.

const SIZE = 192;
const STOP = new Set(("a an and are at be but by for from had has have he her his i in is it its me my of on or our she so that the their them "
  + "they this to up was we were what when where who will with you your just some any am do did does not no yes").split(" "));

export function fnv(text: string) {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return h >>> 0;
}
const stem = (word: string) => word.length > 4 ? word.replace(/(?:ing|ers|er|ed|es|s|e)$/, "") : word;
export const wordsOf = (text: string) => text.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "")
  .split(/[^a-z0-9]+/).filter(w => w.length > 1 && !STOP.has(w)).map(stem);

/** One unit vector. Whole stems count double, three-letter pieces catch near spellings. */
export function vectorOf(text: string): Float32Array {
  const v = new Float32Array(SIZE);
  for (const word of wordsOf(text)) {
    v[fnv("w/" + word) % SIZE]! += 2;
    const padded = "^" + word + "$";
    for (let i = 0; i + 3 <= padded.length; i++) v[fnv(padded.slice(i, i + 3)) % SIZE]! += .5;
  }
  return unit(v);
}
function unit(v: Float32Array) {
  let n = 0;
  for (const x of v) n += x * x;
  if (n) for (let i = 0; i < v.length; i++) v[i]! /= Math.sqrt(n);
  return v;
}
export function centroid(vectors: readonly Float32Array[]) {
  const c = new Float32Array(SIZE);
  for (const v of vectors) for (let i = 0; i < SIZE; i++) c[i]! += v[i] ?? 0;
  return unit(c);
}
export function cosine(a: Float32Array, b: Float32Array) {
  let dot = 0;
  for (let i = 0; i < SIZE; i++) dot += (a[i] ?? 0) * (b[i] ?? 0);
  return Math.round(dot * 1e4) / 1e4;
}
export type Near = (a: string, b: string) => number;
export function hashedNear(): Near {
  const seen = new Map<string, Float32Array>();
  const get = (t: string) => seen.get(t) ?? (seen.set(t, vectorOf(t)), seen.get(t)!);
  return (a, b) => cosine(get(a), get(b));
}
/** Recorded vectors of a real encoder. A missing text falls back to the hashed vector, never to a live call. */
export function recordedNear(table: Readonly<Record<string, readonly number[]>>): Near {
  const fallback = hashedNear();
  return (a, b) => {
    const x = table[a], y = table[b];
    if (!x || !y) return fallback(a, b);
    let dot = 0, nx = 0, ny = 0;
    for (let i = 0; i < x.length; i++) { dot += x[i]! * (y[i] ?? 0); nx += x[i]! ** 2; ny += (y[i] ?? 0) ** 2; }
    return nx && ny ? Math.round(dot / Math.sqrt(nx * ny) * 1e4) / 1e4 : 0;
  };
}

export interface OwnClause { words: string; names: readonly string[]; secret: boolean }
const SECRET = /^(?:find out|look like|keep an ear|hide|pretend|decide what|avoid)\b|\bwithout\b|\bsecret/i;
const NAME = /\b[A-ZÁÉÍÓÚÑ][a-záéíóúñ]+\b/g;
const NOT_A_VERB = /^(?:I|he|she|they|we|his|her|the|a|an|my|this|that|it|to|nothing|no|not|none|just|maybe|perhaps|only|today|tomorrow|tonight|every|each|all|some|more|less|never|always|still|one|two|three|who|what|when|where|why|how|there|here|if|while|because|but|though|although|so|or|then|and|in|on|at|for|with|by|from|after|before|during)$/i;
const TITLE = "(?:(?:Grandpa|Grandma|Granny|Aunt|Uncle|Doctor|Dr|Mr|Mrs|Ms|Don|Doña) )?";
const plain = (t: string) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "");

/** A goal is written about the person. Each part is turned into that person's own words, or left out when
 * a pronoun could mean somebody else. No list of known activities is used. */
export function ownClauses(goal: string | undefined, self: readonly string[]): OwnClause[] {
  if (!goal) return [];
  const out: OwnClause[] = [];
  let othersNamed = false;
  for (const raw of goal.replace(/\s+/g, " ").split(/[.;]|,\s*(?:and\s+)?(?=[a-z]+\s)|\s+and\s+(?=(?:get|keep|find|finish|build|make|check|play|bring|share|walk|read|write|cook|draw|sew|fix|tell|help|learn|call|look|decide|stay|support|protect|answer|hand|compare|plant|paint|teach|sell|clean|mend|water|feed|visit|try)\b)/)) {
    let part = raw.trim().replace(/^and\s+/i, "");
    if (part.split(" ").length < 3 || part.split(" ").length > 12) continue;
    const first = part.split(" ")[0]!;
    if (NOT_A_VERB.test(first) || /(?:s|ed)$/.test(first) && !/^(?:discuss|pass|address|press|guess|dress|miss|kiss|focus|need|feed|seed|speed)$/i.test(first)) continue;
    const names = [...new Set(part.slice(first.length).match(NAME) ?? [])].filter(n => !self.includes(n)
      && !/^(?:Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday|January|February|March|April|May|June|July|August|September|October|November|December|Mom|Dad)$/.test(n));
    const pronoun = /\b(?:she|he|her|his|him|hers|herself|himself)\b/i.exec(part);
    const unsure = othersNamed;
    othersNamed ||= names.length > 0;
    if (pronoun) {
      // After another person was named, "her" or "him" may mean that person.
      if (unsure) continue;
      // A name before the pronoun makes its owner uncertain.
      if ((part.slice(0, pronoun.index).match(NAME) ?? []).some(n => names.includes(n))) continue;
      if (/\b(?:she|he)\b/i.test(part)) {
        if (/\b(?:she|he) (?:is|has|does|was|[a-z]+s)\b/i.test(part)) continue;
        part = part.replace(/\b(?:she|he)\b/gi, "I");
      }
      part = part.replace(/\b(?:herself|himself)\b/gi, "myself").replace(/\bhim\b/gi, "me").replace(/\bhis\b/gi, "my")
        .replace(/\bher(?=\s+(?:about|at|to|in|on|with|for|from|and|or|when|if|that)\b|\s*$)/gi, "me").replace(/\bher\b/gi, "my");
    }
    for (const own of self) part = part.replace(new RegExp("\\b" + own + "(?:'s)?\\b", "g"), m => m.endsWith("'s") ? "my" : "me");
    out.push({ words: first.toLowerCase() + part.slice(first.length), names, secret: SECRET.test(part) });
  }
  return out;
}

/** The part as said to one listener: their name becomes "you". Undefined when it is not for their ears,
 * or when the sentence would need a verb form this cannot make. */
export function wordsFor(clause: OwnClause, listener: string): string | undefined {
  if (clause.secret) return undefined;
  const name = clause.names.find(n => plain(n) === plain(listener));
  if (!name) return clause.words;
  if (new RegExp("\\b" + name + " (?:is|has|does|was|[a-z]+s)\\b").test(clause.words)) return undefined;
  const rest = clause.words.replace(new RegExp(TITLE + name + "'s\\b", "g"), "your").replace(new RegExp(TITLE + name + "\\b", "g"), "you");
  return rest.includes(name) ? undefined : rest;
}
/** Whether a goal part names this listener. Such a part matters more when they are here. */
export const concerns = (clause: OwnClause, listener: string) => clause.names.some(n => plain(n) === plain(listener));

/** Two sentences share a subject when they share a word that carries one. Hashed nearness is too loose for whole sentences. */
const SMALL = /^(?:that|this|with|from|have|been|were|they|them|their|there|then|what|when|will|would|could|about|just|some|more|very|once|still|march|april|today|going|want|mean|think|back|came|told|said|know)$/;
export const shares = (a: string, b: string) => { const mine = new Set(wordsOf(a).filter(w => w.length > 3 && !SMALL.test(w))); return wordsOf(b).some(w => mine.has(w)); };
