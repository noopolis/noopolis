import type { Field, Words } from "./personal-life-types.ts";

export interface Token { text: string; low: string; from: number; to: number }
const set = (s: string) => new Set(s.split(" "));
// Closed classes of English. They show where a clause starts. They are grammar, not a list of plans.
export const determiner = set("the a an this that these those some any each all both another half every my his her their our your its no");
export const ownWords = set("my his her their our own");
export const number = set("one two three four five six seven eight nine ten eleven twelve twenty thirty forty fifty several many few more most enough");
export const pronoun = set("i he she they we you it him them me us himself herself themselves myself who everyone everybody somebody someone anybody nobody nothing something everything anything people others");
export const preposition = set("for with about to on in at of from by under over behind after before until till during through into onto against around without near past across between inside outside upstairs downstairs off within along up out back as than toward towards since while");
const conjunction = set("and or but so because since though although if when while whether then that which who whose where why how what until before after as than nor yet unless once");
const auxiliary = set("is are was were am be been being has have had do does did will would can could shall should may might must isn't aren't won't can't don't doesn't didn't");
const adverb = set("not never just maybe perhaps also again first then finally later still already always often really very too quite only even today tonight tomorrow yesterday afterwards soon now once twice yet instead meanwhile please early somehow else there here");
export const particle = set("up off out on in down away back over through together aside");
export const reason = set("because since but though although so who which hoping afraid worried except");
const closed = [determiner, number, pronoun, preposition, conjunction, auxiliary, adverb];

export const isNumber = (t: Token | undefined) => !!t && (number.has(t.low) || /^\d/.test(t.low));
export const isClosed = (t: Token) => isNumber(t) || closed.some(c => c.has(t.low)) || /ly$/.test(t.low) && t.low.length > 5;

/** Sentences as token lists. Offsets refer to the field itself. Commas and marks are tokens. */
export function sentences(text: string): Token[][] {
  const out: Token[][] = [];
  for (const s of text.matchAll(/(?:[^.!?;\n]|[.](?=\d))+/gu)) {
    const words = [...s[0].matchAll(/\d+(?:[:.,]\d+)*|[\p{L}\p{N}]+(?:['’-][\p{L}\p{N}]+)*['’]?|[,:()\u2014–]/gu)];
    const tokens = words.map(w => ({ text: w[0], low: w[0].toLowerCase().replace(/’/g, "'"), from: s.index + w.index, to: s.index + w.index + w[0].length }));
    if (tokens.length) out.push(tokens);
  }
  return out;
}
export const span = (field: Field, tokens: readonly Token[]): Words => [field, tokens[0]!.from, tokens.at(-1)!.to];
export const fold = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

const names = set("zero one two three four five six seven eight nine ten eleven twelve");
const hours = [...names];
/** A clock time in words or digits, as minutes of the day. Small hours in words mean the daytime. */
export function clock(tokens: readonly Token[]): number | undefined {
  const low = tokens.map(t => t.low);
  if (low.includes("noon") || low.includes("midday")) return 720;
  for (const [i, w] of low.entries()) {
    const d = /^(\d{1,2})(?:[:.](\d{2}))?$/.exec(w);
    const word = hours.indexOf(w);
    if (!d && word < 1) continue;
    if (/^(?:hours?|minutes?|times?|weeks?|days?|years?|pages?|meters?|metres?)$/.test(low[i + 1] ?? "")) continue;
    let hour = d ? Number(d[1]) : word;
    if (hour > 23) continue;
    if (!d && hour < 7 || low[i + 1] === "pm" && hour < 12) hour += 12;
    return hour * 60 + (d?.[2] ? Number(d[2]) : low[i - 1] === "past" && low[i - 2] === "half" ? 30 : 0);
  }
  return;
}
