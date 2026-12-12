// The tour's storyteller: one short call per chapter to the chat model set up in Settings > Providers, asked to tell the
// chapter's facts (city-story-facts.ts) in a warm city-guide voice and to join it to what the tour showed before. The
// call starts when the chapter is chosen, before the camera flies there. Until a reply comes, and whenever none comes
// or it names something the facts do not, the chapter keeps its authored narration, so the tour never waits on a model.
import type { StoryFacts } from "./city-story-facts.ts";

/** What the storyteller is asked: a system prompt, the chat turns (user first, alternating, the last one the chapter's)
 * and the most tokens the reply may take. */
export interface StoryAsk { system: string; turns: string[]; maxTokens: number }
/** Runs one ask on the configured chat model; null when no model is set up or it failed. */
export type StoryTeller = (ask: StoryAsk, signal: AbortSignal) => Promise<string | null>;

/** A chapter's narration: the authored text at once, the model's when it comes. */
export interface Narration {
  /** The best text so far. */
  text(): string;
  /** Where `text()` comes from. */
  readonly source: "model" | "authored";
  /** Called once with the model's text if it comes after `text()` was read. */
  onReply(change: (text: string) => void): void;
  /** Drops the call: the chapter is over or skipped. */
  cancel(): void;
}

/** The tokens a chapter's narration may take: four short sentences with room to spare. */
export const STORY_TOKENS = 140;
const LONGEST = 480;

const SYSTEM = (city: string): string => "You are a warm city guide on a live tour of " + city + ". Retell the facts you are given as a short " +
  "spoken story for the people watching with you.\nRules:\n" +
  "- Two to four short sentences, under 60 words, present tense, plain everyday words.\n" +
  "- Sound warm, like a friend showing the city: say we and let's, and invite the listener to watch.\n" +
  "- Every sentence must be backed by a fact. Add nothing: no feelings, sounds, light, crowds, plans, habits or anything that has not happened yet.\n" +
  "- Call people by their first name or they, never he or she. Never mention the camera.\n" +
  "- Start with a few words that carry on from the earlier scenes, like Meanwhile or Back out on the street, but invent no tie between them.";
// One worked chapter, so even a small model hears the voice: a story of the facts, linked on, adding nothing.
const EXAMPLE = ["Earlier scenes, over now (do not retell them):\n- Lena cycles to work at Harbour Bakery\n\nNow we see: Bus 7 is coming into Market Square.\n" +
  "Facts:\n- Bus 7 is on its way to Market Square with several riders aboard.\n- Tom waits at Market Square.\n" +
  "- We wait for it at the Market Square stop to see who gets on and off.",
"Meanwhile, back on the street, bus 7 rolls toward Market Square with several riders aboard. Tom is waiting at the stop. Let's stay here " +
  "and see who gets on and who gets off.",
"Earlier scenes, over now (do not retell them):\n- Tom waits at Market Square\n\nNow we see: Lena rides tram 3 toward Harbour Gate.\n" +
  "Facts:\n- Lena is a baker at Harbour Bakery.\n- Lena rides tram 3 toward Harbour Gate.",
"Back with Lena now: Lena rides tram 3 toward Harbour Gate, on the way to Harbour Bakery, where Lena is a baker. Let's ride along."];

/** The ask for a chapter's facts, after the scenes the tour showed before, oldest first. */
export function storyAsk(facts: StoryFacts, city: string, earlier: readonly string[]): StoryAsk {
  const before = earlier.length ? "Earlier scenes, over now (do not retell them):\n" + earlier.map(line => "- " + line).join("\n") : "This is the first stop of the tour.";
  const prompt = before + "\n\nNow we see: " + facts.scene + ".\nFacts:\n" + facts.facts.map(line => "- " + line).join("\n");
  return { system: SYSTEM(city), turns: [...EXAMPLE, prompt], maxTokens: STORY_TOKENS };
}

// Words that name nobody: the guide's own, and the common words a sentence opens with. Any other capital word must
// come from the facts, so a name the model makes up at the head of a sentence is caught too.
export const PLAIN: ReadonlySet<string> = new Set(("i i'm i'll i'd ok let's let a an the it it's its this that these those there here they their them we we're we'll " +
  "now then meanwhile and but so as at in on by for from with without into inside outside nearby near across along around over under " +
  "above below behind beyond before after while when where who what how why just still soon today tonight every each some many most " +
  "all both few several one two three no not only even also yet watch look see follow join listen hear step take stay keep come go " +
  "ride walk wait together alone slowly quietly right next up down out off back everyone someone something people riders passengers " +
  "morning afternoon evening night welcome hello good our your perhaps maybe until once again another other elsewhere far close " +
  "first later still they're we're it's that's there's here's you're what's").split(" "));

const SELF = new Set(["i", "i'm", "i'll", "i'd", "ok"]);
// The words of a text, lower case, apostrophes straightened and a closing 's dropped: "Ana’s 7:04" is ana, 7, 04.
export const wordsOf = (text: string): Set<string> =>
  new Set(text.toLowerCase().replace(/’/g, "'").split(/[^\p{L}\p{N}']+/u).map(w => w.replace(/^'+|'+$/g, "").replace(/'s$/, "")).filter(Boolean));

/** A model reply as the card shows it: no thinking, markup or quotes, at most four sentences; null when it is empty, too
 * long, or names a person, place or number the facts and the earlier scenes do not. */
export function groundedStory(reply: string, facts: StoryFacts, city: string, earlier: readonly string[]): string | null {
  // A chapter about one person (a title of capital words, the first of them in the facts) calls them by name: a small
  // model's He or She is that name, not someone new.
  const name = /^\p{Lu}\S*( \p{Lu}\S*)+$/u.test(facts.title) ? facts.title.split(" ")[0] ?? "" : "";
  const named = name && facts.facts.some(fact => fact.includes(name)) ? name : "";
  const text = reply.replace(/<think>[\s\S]*?(<\/think>|$)/g, "").replace(/[*_#`>]+/g, "").replace(/\s+/g, " ").trim()
    .replace(/^["“']+|["”']+$/g, "").replace(/\b(?:She|He)(?=\b)/g, word => named || word);
  const sentences = text.match(/[^.!?]+[.!?]+["”']?/g)?.map(s => s.trim()) ?? [];
  // Too short to tell anything, or the guide talks about the camera instead of the city.
  if (!sentences.length || sentences.join(" ").length < 20 || /\bcamera\b/i.test(text)) return null;
  const story = sentences.slice(0, 4).join(" ");
  if (story.length > LONGEST) return null;
  const now = wordsOf([facts.title, facts.scene, ...facts.facts, city].join(" ")), before = wordsOf(earlier.join(" "));
  return backed(sentences.slice(0, 4), now, before) ? story : null;
}

/** Whether every name and number in the sentences is a word of `now` (the facts), or for the opening sentence of
 *  `before`. A capital word in the middle of a sentence is a name; at the head of one, only a word outside `openers`. */
export function backed(sentences: readonly string[], now: ReadonlySet<string>, before: ReadonlySet<string> = new Set(),
  openers: ReadonlySet<string> = PLAIN): boolean {
  for (const [k, sentence] of sentences.entries()) {
    for (const [i, token] of sentence.split(/\s+/).entries()) {
      const head = token.replace(/^[^\p{L}\p{N}]+/u, ""), parts = [...wordsOf(token)];
      // A name in the middle of a sentence, or any number, must be a word of this chapter's facts; only the opening
      // sentence, the link, may name what an earlier scene showed.
      const named = /^\p{Lu}/u.test(head) && !parts.every(part => (i === 0 ? openers : SELF).has(part));
      for (const part of parts) if ((named || /\d/.test(part)) && !now.has(part) && !(k === 0 && before.has(part))) return false;
    }
  }
  return true;
}

/** Starts the chapter's call (when there is a storyteller) and hands back its narration. */
export function narrate(facts: StoryFacts, city: string, earlier: readonly string[], teller: StoryTeller | undefined): Narration {
  const abort = new AbortController();
  let reply: string | null = null, read = false, listener: ((text: string) => void) | undefined;
  if (teller) {
    teller(storyAsk(facts, city, earlier), abort.signal).then(raw => {
      const story = raw && !abort.signal.aborted ? groundedStory(raw, facts, city, earlier) : null;
      if (!story) return;
      reply = story;
      if (read) listener?.(story);
    }, () => {});
  }
  return {
    text() { read = true; return reply ?? facts.authored; },
    get source() { return reply ? "model" : "authored"; },
    onReply(change) { listener = change; },
    cancel() { abort.abort(); listener = undefined; },
  };
}
