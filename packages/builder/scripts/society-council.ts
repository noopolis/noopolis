// A person's inner council: before the person says a line aloud, each inner part (Persona, Shadow, ...) pushes once,
// in turn, hearing the parts before it; then the person follows one of them and says one line. The council is private:
// nothing here goes through the world's hearing, only the line the caller says afterwards.
import { voiceRule, type AgentMindSpec } from "./society-bodies.ts";
import { IN_WORLD, inWorld } from "./in-world.ts";
import { spokenLine } from "./society-talk-line.ts";

export interface CouncilPush { part: string; text: string }
/** One council as the observer reads it: who pushed for what, whom the person followed, what it said. */
export interface Council { agent: string; place: string; time: string; beat: number; heard: string[]; pushes: CouncilPush[]; winner: string; said: string }

export interface DeliberateInput {
  speaker: Pick<AgentMindSpec, "name" | "role" | "brief" | "soul" | "parts">;
  /** Who else is present, as "Name (role)". */
  others: string;
  where: string;
  time: string;
  /** The conversation so far, as "Name: text", oldest first. */
  heard: readonly string[];
  /** One reply from the person's model. */
  ask: (system: string, prompt: string) => Promise<string>;
}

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

/** Reads "FOLLOW: part" and "SAY: line" from the person's reply. The prompt ends in "FOLLOW:", so the reply may start
 * with the part's bare name; a reply without a SAY line is the line itself. */
export function readDecision(reply: string, name: string, parts: readonly string[]): { winner: string; said: string } {
  const say = /^\W*say\W*:?\s*([\s\S]+)$/im.exec(reply)?.[1];
  const first = reply.trim().split("\n")[0] ?? "";
  const follow = /^\W*follow\w*\W*:?\s*(.+)$/im.exec(reply)?.[1] ?? (say !== undefined && !/^\W*say\b/i.test(first) ? first : "");
  const winner = parts.find((part) => follow.toLowerCase().includes(part.toLowerCase())) ?? "";
  const rest = say ?? reply.split("\n").filter((line) => !/^\W*follow/i.test(line)).join("\n");
  return { winner, said: spokenLine(rest, name) };
}

/** A part's push as one plain sentence: no "You say:" lead, no closing "Why?". */
export const advice = (reply: string, part: string): string =>
  spokenLine(reply, part).replace(/^(?:you (?:should )?say|say)\s*[,:]?\s*/i, "").replace(/^["\u201c']+/, "").replace(/\s*\bwhy\?$/i, "").trim();

const scene = (input: DeliberateInput): string =>
  "It is " + input.time + " at " + input.where + (input.others ? ", with " + input.others : "") + ".\n"
  + (input.heard.length ? "What was said so far:\n" + input.heard.join("\n") : "Nobody has spoken yet.");

/** Runs one council: every part pushes once, then the person picks one and says a line. */
export async function deliberate(input: DeliberateInput): Promise<{ pushes: CouncilPush[]; winner: string; said: string }> {
  const { speaker } = input;
  const parts = speaker.parts ?? [];
  const who = speaker.name + (speaker.role ? ", " + speaker.role : "");
  const pushes: CouncilPush[] = [];
  for (const part of parts) {
    const system = "You are " + part.name + ", one inner part of " + who + ". " + part.voice
      + (speaker.brief ? " " + speaker.name + "'s aim: " + speaker.brief : "")
      + " Only " + speaker.name + "'s other inner parts hear you; nobody else ever does. Advise " + speaker.name
      + " in one short sentence, under 20 words: what to say next and why, from your own standpoint. Give advice, not the line itself. " + IN_WORLD;
    const prompt = scene(input) + (pushes.length ? "\n\nThe other parts said:\n" + pushes.map((push) => push.part + ": " + push.text).join("\n") : "") + "\n\n" + part.name + ":";
    const text = inWorld(advice(await input.ask(system, prompt), part.name));
    if (text) pushes.push({ part: part.name, text });
  }
  const system = "You are " + who + "." + (speaker.brief ? " " + speaker.brief : "") + " You are a person, not an assistant: never offer help."
    + " Your inner parts just argued about what you say next. Follow one of them and say one casual line out loud, under 25 words."
    + (input.heard.length ? " Answer the last thing said. Never repeat something you already said." : " Start the conversation.")
    + " " + IN_WORLD + voiceRule(speaker) + "\n\nReply in exactly two lines:\nFOLLOW: <the part you follow>\nSAY: <your line>";
  const prompt = scene(input) + "\n\nYour inner parts:\n" + pushes.map((push) => push.part + ": " + push.text).join("\n") + "\n\nFOLLOW:";
  const reply = await input.ask(system, prompt);
  const decision = readDecision(reply, speaker.name, pushes.map((push) => push.part));
  return { pushes, said: decision.said, winner: decision.winner || closestPart(decision.said, pushes) };
}
