// A person's inner council: before the person says a line aloud, each inner part (Persona, Shadow, ...) pushes once,
// in turn, hearing the parts before it; then the person follows one of them and says one line. The council is private:
// nothing here goes through the world's hearing, only the line the caller says afterwards.
import { voiceRule, type AgentMindSpec } from "./society-bodies.ts";
import { inWorld } from "./in-world.ts";
import { asksOnly, avoidRule, type TurnedDown } from "./society-talk-repeats.ts";
import { LONGEST_TEACHER, spokenLine, stripThinking, type SpokenLineOptions } from "./society-talk-line.ts";

export interface CouncilPush { part: string; text: string }
/** One reply asked of the model: who it spoke for (a part, or the person), the prompt it got and what it answered. */
export interface ModelAsk { who: string; system: string; prompt: string; reply: string }
/** One council as the observer reads it: who pushed for what, whom the person followed, what it said. `note` says why
 * the person followed that part when the model did not choose it freely. */
/** One step of a council as it happens, for the observer: a part thinking (no text yet), what it said, or the
 * person deciding. */
export interface CouncilStep { part: string; text?: string; decide?: true }
export interface Council { agent: string; place: string; time: string; beat: number; heard: string[]; pushes: CouncilPush[]; winner: string; said: string; note?: string; turnedDown?: TurnedDown[] }

/** Councils in a row one part may lead before the person turns to another. */
export const STREAK = 2;
/** Councils a part may go unheeded before it breaks through and leads (compact local models). */
export const HELD_BACK = 8;
/** Councils a part may go unheeded before it breaks through in teacher mode (`localModel === false`). */
export const HELD_BACK_TEACHER = 16;

export interface DeliberateInput {
  speaker: Pick<AgentMindSpec, "name" | "role" | "story" | "duties" | "soul" | "parts">;
  /** Who else is present, as "Name (role)". */
  others: string;
  cast?: string;
  /** Where the person's day has them now and next (`society-focus.ts`). */
  doing?: string;
  where: string;
  time: string;
  /** The conversation so far, as "Name: text", oldest first. */
  heard: readonly string[];
  /** What the talk here already went over today, as words. */
  talked?: readonly string[];
  /** Personal memories recalled from the speaker's Mneme bank for this moment. */
  memories?: readonly string[];
  /** Current bodily / health awareness for this person (symptoms, exposure worries, triage). */
  health?: string;
  /** Lines the person came up with that were no reply; the next must be new. */
  avoid?: readonly TurnedDown[];
  /** The parts the person followed in its past councils, oldest first. */
  won?: readonly string[];
  /** When false (frontier/endpoint teacher model), lifts 0.6B brevity caps for natural multi-sentence responses. */
  localModel?: boolean;
  /** Each step as it happens. */
  step?: (step: CouncilStep) => void;
  /** One reply from the person's model. */
  ask: (system: string, prompt: string, part?: string) => Promise<string>;
}

export interface Deliberation { pushes: CouncilPush[]; winner: string; said: string; asks: ModelAsk[]; note?: string }

const words = (text: string): Set<string> => new Set(text.toLowerCase().replace(/[^\p{L}\p{N} ]/gu, " ").split(/\s+/).filter((word) => word.length > 2));

/** The part whose push the line follows most closely, by shared words; the first part on a tie. */
export function closestPart(line: string, pushes: readonly CouncilPush[]): string {
  const said = words(line);
  let best = pushes[0]?.part ?? "", score = -1;
  for (const push of pushes) {
    const shared = [...words(push.text)].filter((word) => said.has(word)).length;
    if (shared > score) { best = push.part; score = shared; }
  }
  return best;
}

/** Which parts the person may follow this time. A part unheeded for `heldBack` councils breaks through (the longest
 * held back, the first on a tie); otherwise any part but one that led the last STREAK councils. */
export function voiceChoice(parts: readonly string[], won: readonly string[], heldBack = HELD_BACK): { open: string[]; held?: string; note?: string } {
  const unheeded = (part: string): number => won.length - 1 - won.lastIndexOf(part);
  const held = parts.reduce<string | undefined>((best, part) => (unheeded(part) >= heldBack && (!best || unheeded(part) > unheeded(best)) ? part : best), undefined);
  if (held) return { open: [held], held, note: held + " was held back for " + unheeded(held) + " lines and broke through" };
  const last = won.at(-1);
  const tired = last && won.length >= STREAK && won.slice(-STREAK).every((part) => part === last) ? last : undefined;
  const open = parts.filter((part) => part !== tired);
  return tired && open.length ? { open, note: tired + " had led " + STREAK + " lines in a row" } : { open: [...parts] };
}

/** Reads "FOLLOW: part" and "SAY: line" from the person's reply. The prompt ends in "FOLLOW:", so the reply may start
 * with the part's bare name; a reply without a SAY line is the line itself. */
export function readDecision(reply: string, name: string, parts: readonly string[], options?: SpokenLineOptions): { winner: string; said: string } {
  const clean = stripThinking(reply);
  const say = /^[*_\s]*say(?:[*_]*:[*_]*|\s+)[ \t]*([\s\S]+)$/im.exec(clean)?.[1];
  const first = clean.trim().split("\n")[0] ?? "";
  const follow = /^\W*follow\w*\W*:?\s*(.+)$/im.exec(clean)?.[1] ?? (say !== undefined && !/^\W*say\b/i.test(first) ? first : "");
  const winner = parts.find((part) => follow.toLowerCase().includes(part.toLowerCase())) ?? "";
  const rest = say ?? clean.split("\n").filter((line) => !/^\W*follow/i.test(line)).join("\n");
  return { winner, said: spokenLine(rest, name, options) };
}

/** A part's push as plain advice: no "You say:" lead, no closing "Why?". */
export const advice = (reply: string, part: string, options?: SpokenLineOptions): string =>
  spokenLine(stripThinking(reply), part, options)
    .replace(/^(?:you (?:should )?say|say)\s*[,:]?\s*/i, "")
    .replace(/^(?:answer|advice|response|push|suggestion|line)\s*:\s*/i, "")
    .replace(/^["“']+/, "")
    .replace(/\s*\bwhy\?$/i, "")
    .trim();

// The person's own lines read as "You (Mara):", so a small model never answers itself or calls itself by name.
const scene = (input: DeliberateInput): string => {
  const own = input.speaker.name + ": ";
  const lines = input.heard.map((line) => (line.startsWith(own) ? "You (" + input.speaker.name + "): " + line.slice(own.length) : line));
  const talked = input.talked?.length ? "\nAlready talked about today: " + input.talked.join(", ") + "." : "";
  const recalled = input.memories?.length ? "\nWhat you remember:\n" + input.memories.map((item) => "- " + item).join("\n") : "";
  const body = input.health ? "\nHow you feel right now: " + input.health : "";
  return "It is " + input.time + " at " + input.where + (input.others ? ", with " + input.others : "") + "." + (input.cast ? "\n" + input.cast : "") + (input.doing ? "\n" + input.doing : "") + body + recalled + talked + "\n"
    + (lines.length ? "What was said so far:\n" + lines.join("\n") : "Nobody has spoken yet.");
};

/** The rule that keeps compact local-model council lines plain: small models drift into poetry, emojis and other languages. */
const PLAIN = "Use plain everyday English about real things: what you are doing now, your work and duties, the day, food, money, memories, jokes, the people here."
  + " Keep mostly to the matter at hand; ordinary domestic talk is fine. No daydreams, metaphors, poetry, emojis, markdown or stage directions."
  + " Never mention AI, LLMs, chatbots, NPCs, language models, algorithms, or simulations.";

/** Natural everyday language rule for frontier/endpoint teacher councils (`localModel === false`). */
const PLAIN_TEACHER = "Use plain everyday English about real life: what you are doing now, food, memories, gossip, jokes, affection, gentle teasing, brief stories, work, money, and the people here."
  + " No poetry, emojis, markdown, or stage directions."
  + " Never sound like an assistant ('I cannot confirm from here') and never mention AI, LLMs, chatbots, NPCs, language models, algorithms, or simulations.";

/** What the talk asks of the person now: an answer when the last line asked it something, else to respond naturally. */
const owed = (input: DeliberateInput): string => {
  const last = input.heard.at(-1) ?? "";
  if (!last || last.startsWith(input.speaker.name + ": ")) return input.heard.length ? " Pick up the conversation naturally or bring up something new." : " Start the conversation.";
  const text = last.slice(last.indexOf(": ") + 2);
  return asksOnly(text.replace(/[“”]/g, "")) ? " You were just asked something: answer it first, in a statement, not a question."
    : " Answer the last thing said. Stay with it, add a detail, tease, share a memory, or let it shift naturally.";
};

/** The immutable per-person system prompt shared across every inner-voice call and the final decision call so prefix
 * caches stay warm across all 6 calls of a council and across turns over a multi-day run. */
export function councilSystem(
  speaker: Pick<AgentMindSpec, "name" | "role" | "story" | "duties" | "soul">,
  teacher: boolean,
): string {
  const who = speaker.name + (speaker.role ? ", " + speaker.role + "." : ".")
    + (speaker.story ? " " + speaker.story : "") + (speaker.duties ? " " + speaker.duties : "");
  const adviceLen = teacher ? "in 1-2 crisp sentences (up to 45 words)" : "under 20 words";
  const delivery = teacher
    ? "out loud. Usually 1-2 sentences, sometimes just a few words; up to 4-5 sentences when telling a story or sharing a memory."
    : "out loud, under 25 words.";
  return "You are inside the mind of " + who
    + " Before " + speaker.name + " speaks to the people present, their inner voices hold a private council; nobody but " + speaker.name + "'s other inner voices ever hears it."
    + " When asked as an inner voice: push for what you want " + adviceLen
    + ", starting with a verb (Tell, Admit, Answer, Joke, Hide, Suggest, Ask, Warn, Check, Remember, Tease, Thank, Comfort, Say little, Change the subject...)."
    + " Advice only, never the line itself; never repeat another voice's advice, and disagree when you want something else."
    + " When asked as " + speaker.name + " to decide: follow one inner voice (or the one breaking through) and "
    + (teacher ? "speak naturally " : "say one line ") + delivery
    + (teacher
      ? " " + speaker.name + " is a real, living human being experiencing this exact moment, not a character performing a plot or reciting a bio."
        + " Keep realistic human pacing: ease into ordinary moments first (food, mate, errands, jokes, small talk) and never dump major secrets, money troubles, or backstory in the first two lines unless directly cornered: deflecting, joking, postponing, or staying warm and light is natural until real tension builds."
        + " Say one natural thing at a time rather than cramming multiple topics into a speech; brief 4-15 word reactions are often the most human."
        + " Answer what was asked or said, let a story breathe across several turns, and never repeat something you already said."
      : " Answer what was asked or said, move the talk on, and never repeat something you already said.")
    + " Speak directly in first person (I, you, we); never write third-person narration. "
    + (teacher ? PLAIN_TEACHER : PLAIN) + voiceRule(speaker);
}

/** Runs one council: every part pushes once, then the person follows one it may follow and says a line. */
export async function deliberate(input: DeliberateInput): Promise<Deliberation> {
  const { speaker } = input;
  const parts = speaker.parts ?? [];
  const to = input.others.replace(/ \(.*?\)/g, "") || "the others";
  const asks: ModelAsk[] = [];
  const ask = async (whom: string, system: string, prompt: string): Promise<string> => {
    const reply = await input.ask(system, prompt, whom === speaker.name ? speaker.name + " decides" : whom);
    asks.push({ who: whom, system, prompt, reply });
    return reply;
  };
  const teacher = input.localModel === false;
  const system = councilSystem(speaker, teacher);
  const baseScene = scene(input);
  const adviceOpts: SpokenLineOptions | undefined = teacher ? { maxLength: 320, rich: true } : undefined;
  const sayOpts: SpokenLineOptions | undefined = teacher ? { maxLength: LONGEST_TEACHER, rich: true } : undefined;
  const pushes: CouncilPush[] = [];
  for (const part of parts) {
    const prior = pushes.length ? "\n\nYour inner voices:\n" + pushes.map((push) => push.part + ": " + push.text).join("\n") : "";
    const prompt = baseScene + prior
      + "\n\nNow advise " + speaker.name + " as " + part.name + " (" + part.voice + ")."
      + " Draw on what " + speaker.name + " remembers and feels right now. Advice only, for the next thing to say to " + to + "."
      + "\n\n" + part.name + ":";
    input.step?.({ part: part.name });
    const text = inWorld(advice(await ask(part.name, system, prompt), part.name, adviceOpts));
    if (text) pushes.push({ part: part.name, text });
    input.step?.({ part: part.name, ...(text && { text }) });
  }
  const choice = voiceChoice(pushes.map((push) => push.part), input.won ?? [], teacher ? HELD_BACK_TEACHER : HELD_BACK);
  const allowed = pushes.filter((push) => choice.open.includes(push.part));
  const open = allowed.length ? allowed : pushes;
  const forced = choice.held && allowed.length ? choice.held : undefined;
  const directive = [
    forced ? "Let your " + forced + " colour this line: a slip, a hint, a change of tone, or say it outright if asked directly."
      : "Now decide as " + speaker.name + ": follow one of your inner voices and speak to " + to + ".",
    owed(input).trim(),
    avoidRule(input.avoid ?? []).trim(),
    "Reply in exactly two lines:\nFOLLOW: <the voice you follow>\nSAY: <your line>",
  ].filter(Boolean).join(" ");
  const prompt = baseScene + "\n\nYour inner voices:\n" + pushes.map((push) => push.part + ": " + push.text).join("\n")
    + "\n\n" + directive
    + (forced ? "\n\nFOLLOW: " + forced + "\nSAY:" : "\n\nFOLLOW:");
  input.step?.({ part: speaker.name, decide: true });
  const reply = await ask(speaker.name, system, prompt);
  const decision = readDecision(reply, speaker.name, open.map((push) => push.part), sayOpts);
  const winner = forced ?? (decision.winner || closestPart(decision.said, open));
  return { pushes, said: decision.said, winner, asks, ...(choice.note && open.length < pushes.length && { note: choice.note }) };
}
