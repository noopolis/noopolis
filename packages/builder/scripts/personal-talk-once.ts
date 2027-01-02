import { checkpoint, type Checkpoint } from "./personal-checkpoint.ts";
// The rule "once in a meeting", for the short words at a till and at a visit. One person remembers the own lines of this meeting
// and the lines heard a moment ago. It reads no other mind: what I gave is in my own words, what I heard came to my own ears.

/** What a short line gives beside its matter: a wish of care, thanks, a goodbye. Read from my own written words. */
const GIVES = {
  wish: /\b(?:look after yourself|take (?:good )?care|stay (?:healthy|safe|well)|keep (?:well|safe)|be careful|(?:get|try and get) (?:some )?rest|rest if you can|get home safe|have a (?:good|nice|lovely|great)|all the best|good luck|hang in there|mind (?:yourself|the)|don't work too hard)\b/i,
  thanks: /\b(?:thanks?|thank you|cheers)\b/i,
  bye: /\b(?:bye|goodbye|see you|so long|good night)\b/i,
} as const;
export const givesOf = (line: string) => (Object.keys(GIVES) as (keyof typeof GIVES)[]).filter(k => GIVES[k].test(line));

const sentences = (line: string) => line.toLowerCase().split(/[.!?]+/).map(s => s.match(/[\p{L}']+/gu) ?? []).filter(s => s.length);
/** Do two lines hold the same words: three words in a row anywhere, or the same two words at the start of a sentence? */
export function echoes(mine: string, other: string) {
  const a = sentences(mine), b = sentences(other), threes = (all: string[][]) => all.flatMap(s => s.slice(0, -2).map((_, i) => s.slice(i, i + 3).join(" "))), runs = threes(b);
  return threes(a).some(run => runs.includes(run)) || a.some(s => s.length > 1 && b.some(o => o[0] === s[0] && o[1] === s[1]));
}

/** Who tells me when a meeting began is the moment itself. Without that it is over after half an hour. Heard words are "just heard" for half a minute. */
const MEETING = 1800, JUST = 30;
type Line = { text: string; at: number };
export function onceMemory() {
  const given = new Map<string, Line[]>(), heard = new Map<string, Line[]>();
  const kept = checkpoint({given,heard}, () => ({}), () => {});
  // A memory that was saved before this rule has no such part: then I gave and heard nothing.
  const clock: Checkpoint = { save: kept.save, load: (saved?: string) => { if (saved === undefined) { given.clear(); heard.clear(); } else kept.load(saved); } };
  return { clock,
    /** My own line to this person. */
    said(to: string, text: string, now: number) { given.set(to, [...given.get(to) ?? [], { text, at: now }].slice(-12)); },
    /** A line of this person that I heard to its end. I may be shown the same line many times: the first hearing counts. */
    hears(from: string, text: string, now: number) { const all = heard.get(from) ?? []; if (!all.some(x => x.text === text && now - x.at < MEETING)) heard.set(from, [...all, { text, at: now }].slice(-12)); },
    /** May I say this line to this person now? Not a wish, thanks or goodbye that I gave them in this meeting, not my own words of it again,
     * and not the words that I just heard from them. What I gave or heard with somebody else closes nothing here.
     * `since`: when this meeting began. `answer`: a greeting is answered in kind, so it may hold the heard words. */
    allows(to: string, line: string, now: number, since = now - MEETING, answer = false) {
      const mine = (given.get(to) ?? []).filter(x => x.at >= since), kinds = givesOf(line);
      if (mine.some(x => givesOf(x.text).some(k => kinds.includes(k)) || echoes(line, x.text))) return false;
      return answer || !(heard.get(to) ?? []).some(x => now - x.at <= JUST && x.at >= since && echoes(line, x.text));
    } };
}
