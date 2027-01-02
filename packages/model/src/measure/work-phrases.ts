import { workVerbs } from "./first-person-reuse.ts";
import { phraseTokens, wordSet } from "./phrase-reuse.ts";

// A second, deliberately narrow English cue for manual review. Preserve
// modifiers and the subject of a coordinated clause. Never infer an
// object from a pronoun, or an assigned job from another person's words.
const subject = /\b(?:i'll|i will|i'm going to|we'll|we will|we can|let's|(?:before|after|while|once) (?:we|i))\s+/gu;
const article = new Set(["the", "some", "a", "an", "those", "these", "another", "this", "that", "our", "more"]);
const boundary = /* @__PURE__ */ wordSet("and then before while after when once until or but so if as in into out off for with of to by at from up on around " +
  "through over about later right now first next again soon tomorrow today together too here there please just quickly already instead " +
  "i you he she it we they him her them me us my your his their its a an the ill well hell shell youll theyll lets not never");
const vague = /* @__PURE__ */ wordSet("all anything everything something nothing what whats whether how maybe sure care see ready dont wont");
function progressiveForms() {
  return new Map([...workVerbs].map(v => [(v === "put" || v === "cut" || v === "get" ? v + v.slice(-1) : v.replace(/e$/u, "")) + "ing", v]));
}
const progressive = /* @__PURE__ */ progressiveForms();

// Keep the original verb for pick up and check on. Treat starting
// a named action as a mention of that action, never as evidence of progress.
function readVerb(words: string[], i: number) {
  let verb = words[i++];
  if (!verb || !workVerbs.has(verb)) return;
  const action = progressive.get(words[i] ?? "");
  if (verb === "start" && action) { verb = action; i++; }
  if (verb === "pick" && words[i] !== "up") return;
  if (verb === "pick" || (verb === "check" && words[i] === "on")) i++;
  return { verb, i };
}

export function workPhrases(text: string) {
  const cues = new Map<string, string[]>();
  const clauses = text.normalize("NFC").toLowerCase().replaceAll("’", "'").replace(/[ \t]+/gu, " ").split(/[.,!?:;…\n\u2014]/u);
  for (const clause of clauses) for (const start of clause.matchAll(subject)) {
    const words = phraseTokens(clause.slice(start.index));
    let i = phraseTokens(start[0]).length;
    let verb = "";
    while (i < words.length) {
      const named = readVerb(words, i);
      if (named) ({ verb, i } = named);
      else if (!verb) break;
      if (article.has(words[i] ?? "")) i++;
      const begin = i;
      while (i < words.length && !boundary.has(words[i] ?? "") && !workVerbs.has(words[i] ?? "")) i++;
      // Switching equipment on or off need not mean fetching it.
      if (verb === "get" && (words[i] === "on" || words[i] === "off")) i++;
      const detail = words.slice(begin, i);
      if (detail.length && detail.length <= 4 && detail.every(w => /\p{L}/u.test(w) && !vague.has(w))) {
        const key = verb + " " + detail.join(" ");
        cues.set(key, [...cues.get(key) ?? [], words.slice(0, i).join(" ")]);
      }
      if (words[i] !== "and" && words[i] !== "then") break;
      if (words[i] === "and") i++;
      if (words[i] === "then") { i++; verb = ""; }
    }
  }
  return cues;
}
