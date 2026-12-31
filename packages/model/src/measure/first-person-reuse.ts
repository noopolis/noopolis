import type { SpeechEvent } from "./behavior-types.ts";
import type { promptEvidence } from "./hearing-evidence.ts";
import { heardPhrase, joinedByPlace, phraseTokens } from "./phrase-reuse.ts";
import type { ContextLine } from "./reply-pairs.ts";

// Compare the four words following an English first-person future.
// They can introduce a prediction, shared plan, quote or joke. A new
// speaker using the phrase need not have taken over anybody's errand.
type Rule = "words" | "work";
export const workVerbs: ReadonlySet<string> = new Set(["boil", "bring", "brew", "buy", "carry", "check", "clean", "close", "collect", "cook", "cut",
  "deliver", "fetch", "finish", "get", "grab", "heat", "make", "open", "pay", "pick", "pour", "prepare", "put", "start",
  "take", "unpack", "wash", "wipe", "write"]);
const skip = new Set(["the", "some", "a", "an", "those", "these", "another", "this", "that", "our", "more"]);
const unclear = new Set(["you", "me", "him", "her", "us", "them", "it", "my", "your", "his", "its", "their",
  "we", "i", "all", "up", "in", "on", "out", "at", "of", "to", "with", "and", "for", "before", "later", "care",
  "sure", "something", "everything", "anything", "ready", "dressed", "there", "back", "what", "if", "how", "whether"]);

// A second, deliberately literal index. Preserve the original span for
// hearing checks. Do not infer a noun from a pronoun or combine verbs.
function workKeys(words: string[]) {
  const keys = [];
  const verb = words[0];
  if (!verb || !workVerbs.has(verb) || (verb === "pick" && words[1] !== "up")) return [];
  let i = Number(verb === "pick" || (verb === "check" && words[1] === "on")) + 1;
  for (let item = 0; item < 2; item++) {
    if (skip.has(words[i] ?? "")) i++;
    const object = words[i++];
    if (!object || unclear.has(object) || workVerbs.has(object) || !/\p{L}/u.test(object)) break;
    keys.push({ key: verb + " " + object, source: words.slice(0, i).join(" ") });
    if (words[i++] !== "and") break;
  }
  return keys;
}

export function futures(text: string, rule: Rule) {
  const result = new Map<string, string[]>();
  const pattern = /\bi('ll|\s+will)\s+([^.!?;…\n]+)/gu;
  for (const match of text.toLowerCase().replaceAll("’", "'").matchAll(pattern)) {
    const words = phraseTokens(match[2] ?? "");
    const key = words.slice(0, 4).join(" ");
    const entries = rule === "work" ? workKeys(words) : words.length >= 4 ? [{ key, source: key }] : [];
    for (const entry of entries) {
      const phrase = (match[1] === "'ll" ? "ill " : "i will ") + entry.source;
      result.set(entry.key, [...result.get(entry.key) ?? [], phrase]);
    }
  }
  return result;
}

function observed<T extends ContextLine>(lines: readonly T[], rule: Rule) {
  type Row = { line: T; future: ReturnType<typeof futures> };
  const recent = new Map<string, Row[]>(), rows = [];
  let last = -Infinity, eligible = 0, opportunities = 0;
  for (const line of lines) {
    if (!Number.isFinite(line.start) || line.start < last) throw Error("Expected chronological speech");
    last = line.start;
    if (!line.room || !line.speaker) continue;
    const future = futures(line.text, rule);
    if (!future.size) continue;
    eligible++;
    const window = (recent.get(line.room) ?? []).filter(p => line.start - p.line.start <= 300);
    recent.set(line.room, [...window, { line, future }]);
    const prior = window.filter(p => p.line.start < line.start);
    const others = prior.filter(p => p.line.speaker !== line.speaker);
    if (!others.length) continue;
    opportunities++;
    const own = new Set(prior.filter(p => p.line.speaker === line.speaker).flatMap(p => [...p.future.keys()]));
    const matches = others.flatMap(p => {
      const keys = [...p.future.keys()].filter(k => future.has(k));
      const phrases = keys.flatMap(k => (p.future.get(k) ?? []).map(words => ({ words, fresh: !own.has(k) })));
      return phrases.length ? [{ line: p.line, fresh: phrases.some(v => v.fresh), phrases }] : [];
    });
    if (matches.length) rows.push({ line, matches, fresh: matches.some(m => m.fresh) });
  }
  return { rows, summary: { eligible, opportunities, matches: rows.length, fresh: rows.filter(r => r.fresh).length } };
}

export const firstPersonCounts = (lines: readonly ContextLine[], rule: Rule = "words") => observed(lines, rule).summary;

/** Pool rooms by place for matching. A verified prompt and the entire
 * earlier span, including its subject, are needed to support exposure.
 * Keep the words themselves out of timeline labels and exported counts. */
export function firstPersonEvidence(speech: readonly SpeechEvent[], prompts: ReturnType<typeof promptEvidence>, duplicates: ReadonlySet<string>, rule: Rule = "words") {
  const lines = speech.filter(s => s.place && s.agent && Number.isFinite(s.t)).map(s => ({
    s, room: s.place, start: s.t, speaker: s.agent, text: s.text,
  })).sort((a, b) => a.start - b.start || (a.s.seq ?? 0) - (b.s.seq ?? 0));
  const result = observed(lines, rule);
  const rows = result.rows.map(({ line: { s }, matches, fresh }) => {
    const sources = matches.map(({ line: { s: prior }, phrases, fresh }) => {
      const id = prior.line;
      const cue = id && !duplicates.has(id) ? prompts.rows.find(p => p.line === id && p.agent === s.agent
        && p.status === "verified" && (p.t < s.t || (p.t === s.t && p.seq !== undefined && s.seq !== undefined && p.seq < s.seq))) : undefined;
      const available = cue ? phrases.filter(v => heardPhrase(prior, s.agent, v.words) === "whole") : [];
      const access = available.length ? "whole" : cue ? "incomplete" : "unverified";
      return { agent: prior.agent, t: prior.t, clock: prior.clock, shown: cue?.clock ?? null, access, fresh, freshShown: available.some(v => v.fresh) };
    });
    return { agent: s.agent, clock: s.clock, earlier: Math.min(...sources.map(i => i.t)), t: s.t, fresh, sources,
      whole: sources.some(p => p.access === "whole"), freshShown: sources.some(p => p.freshShown) };
  });
  return { rows, summary: { ...result.summary, unlocated: speech.length - lines.length, whole: rows.filter(r => r.whole).length,
    freshShown: rows.filter(r => r.freshShown).length, joined: firstPersonCounts(joinedByPlace(lines), rule) } };
}
