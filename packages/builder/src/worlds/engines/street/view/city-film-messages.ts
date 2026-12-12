// The family's messages in a tour film (city-film-plan.ts), written live by a small model in the browser: each one a
// short text in the family's group chat, from the story's facts. A reply is kept only when it names nobody and
// nothing the facts do not (the storyteller's own check, city-story-voice.ts), none of the names the message must avoid
// (such as its own sender's, since a small model easily writes about the sender instead of as them), and carries the
// story: no small talk, no guidebook line or fact read back, and a concrete detail (the meeting place, someone's work there or what happens there, by the
// message's detail words). A reply that fails is asked for once more; until
// one comes, and whenever both fail, are late, or there is no model, the message is the authored line from the same facts.
import type { FilmMessage } from "./city-film-plan.ts";
import { backed, PLAIN, wordsOf, type Narration, type StoryAsk, type StoryTeller } from "./city-story-voice.ts";

/** The browser model the messages are written on: downloaded once the film starts, set up behind a dark veil. */
export interface FilmWriter {
  /** Downloads the model, without setting it up. */
  warm(): void;
  loading(): boolean;
  /** Downloaded, and waiting to be set up. */
  fetched(): boolean;
  /** Sets the model up on the GPU, which holds the world's frames back: only behind a dark veil. */
  setUp(): Promise<boolean>;
  ready(): boolean;
  tell: StoryTeller;
}

/** The tokens a message may take: two short sentences with room to spare. */
export const MESSAGE_TOKENS = 48;
const LONGEST = 140, WORDS = 24;

const SYSTEM = (from: string): string => "You are " + from + ". You write one text message in your family's group chat.\nRules:\n" +
  "- One or two short sentences, under 20 words, plain everyday words, first person.\n" +
  "- Say one concrete thing from the facts: where you are or are going, what you do there or what happens there. No small talk.\n" +
  "- Use only names and places from the facts. Add no new people, places, times, food or plans.\n" +
  "- Write only the message: no emojis, no hashtags, no quotes, not your own name.";
// One worked message, so even a small model hears the voice.
const EXAMPLE = ["Facts:\n- The Visser family lives in Centrum, Amsterdam.\n- Ingrid is leaving home now and walking to Plantage Library.\n" +
  "- Joost is at Plantage Library already.\n- Ingrid is an archivist at Plantage Library.\n\nYou are Ingrid. You are leaving home now for " +
  "Plantage Library, where you are an archivist. Tell your family where you are going and why, with one thing from the facts.",
"Walking to Plantage Library for my archivist work. See you there, Joost!"];

/** The ask for one message. */
export function messageAsk(message: FilmMessage): StoryAsk {
  const prompt = "Facts:\n" + message.facts.map(f => "- " + f).join("\n") + "\n\nYou are " + message.from.first + ". " + message.ask;
  return { system: SYSTEM(message.from.first), turns: [...EXAMPLE, prompt], maxTokens: MESSAGE_TOKENS };
}

// Words a chat message opens with besides the guide's own.
const OPENERS: ReadonlySet<string> = new Set([...PLAIN, ...("leaving heading coming going walking on made almost nearly just yes yeah " +
  "sure great see say tell love thanks thank hi hey hello home here ready me my mine you you'll you're be can will can't don't won't " +
  "safe have enjoy wait save sounds glad nice happy bye").split(" ")]);

// A guidebook line rather than a message: a sentence that opens on a place or a person as its subject ("Oude Kerk is
// the oldest...", "The oldest church...", "Greet is here").
const describes = (sentence: string): boolean => /^(the|a|an)\s/i.test(sentence) || /^\p{Lu}[\p{L}']*(\s\p{Lu}[\p{L}']*)*\s(is|are|was|were)\s/u.test(sentence);
// How many words in a row a line may share with a fact before it is the fact read back, not a message. Names do not
// count: any line may name the place.
const COPIED = 5;
const copies = (line: string, facts: readonly string[]): boolean => {
  const words = (text: string): string[] => (text.match(/[\p{L}']+/gu) ?? []).filter(w => !/^(\p{Lu}|'t$)/u.test(w)).map(w => w.toLowerCase());
  const runs = new Set<string>();
  for (const fact of facts) { const w = words(fact); for (let i = 0; i + COPIED <= w.length; i++) runs.add(w.slice(i, i + COPIED).join(" ")); }
  const w = words(line);
  for (let i = 0; i + COPIED <= w.length; i++) if (runs.has(w.slice(i, i + COPIED).join(" "))) return true;
  return false;
};
// Small talk a small model falls back on, which carries no story.
const BLAND = /\b(hope (you'?re|you are|all is|everyone is)|how are you|have a (nice|good|great) (day|time)|doing well)\b/i;

/** A model reply as the chat shows it: no thinking, markup, quotes or sender prefix, at most two sentences; null when it is
 *  empty, too long (in letters or words), names a person, place or number the facts do not, or a name the message avoids,
 *  or carries no concrete detail (small talk, or none of the message's detail words). */
export function groundedMessage(reply: string, message: FilmMessage): string | null {
  const sender = new RegExp("^" + message.from.first.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "(\\s+(says|writes|texts))?\\s*[:,]\\s*", "iu");
  const text = reply.replace(/<think>[\s\S]*?(<\/think>|$)/g, "").replace(/[*_#`>]+/g, "").replace(/\p{Extended_Pictographic}/gu, "")
    .replace(/\s+/g, " ").trim().replace(/^[\p{L} ]{1,24}:\s*/u, "").replace(sender, "").replace(/^["“']+|["”']+$/g, "").trim();
  const sentences = (text.match(/[^.!?]+[.!?]+["”']?|[^.!?]+$/g) ?? []).map(s => s.trim()).filter(Boolean).slice(0, 2);
  const line = sentences.join(" ");
  if (line.length < 8 || line.length > LONGEST || line.split(" ").length > WORDS) return null;
  // A line that starts in lower case is a fragment the model picked up mid-thought.
  if (!/^\p{Lu}/u.test(line)) return null;
  const said = new Set(line.toLowerCase().match(/\p{L}+/gu));
  if (message.avoid.some(name => said.has(name.toLowerCase()))) return null;
  if (sentences.some(describes) || copies(line, message.facts)) return null;
  // A line with no concrete detail (where, someone's work there, what happens there) is small talk, not the film's.
  if (BLAND.test(line) || !message.details.some(word => said.has(word))) return null;
  const now = wordsOf([...message.facts, message.from.name, ...message.to.map(t => t.name)].join(" "));
  return backed(sentences, now, new Set(), OPENERS) ? line : null;
}

/** Starts the message's call (when there is a writer, with one retry when a reply fails the check) and hands back its line: the authored one at once, the model's
 *  when it comes and passes the check. */
export function writeMessage(message: FilmMessage, writer: StoryTeller | undefined): Narration {
  const abort = new AbortController();
  let reply: string | null = null, read = false, listener: ((text: string) => void) | undefined;
  const take = (raw: string | null): boolean => {
    const line = raw && !abort.signal.aborted ? groundedMessage(raw, message) : null;
    if (!line) return false;
    reply = line;
    if (read) listener?.(line);
    return true;
  };
  // A small model's reply often fails the check by a word; one more try at the same ask usually passes.
  if (writer) {
    const ask = (): Promise<string | null> => writer(messageAsk(message), abort.signal);
    ask().then(raw => take(raw) || abort.signal.aborted ? undefined : ask().then(take)).catch(() => {});
  }
  return {
    text() { read = true; return reply ?? message.authored; },
    get source() { return reply ? "model" : "authored"; },
    onReply(change) { listener = change; },
    cancel() { abort.abort(); listener = undefined; },
  };
}
