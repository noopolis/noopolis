// Room talk, the floor for the smallest models: agents with a voice or an inner mind who share a place talk, one short
// line at a time, each line answering what was said. Lines go through say, so the hearing rule applies to them too. It
// needs no tools, only a chat model, so it works on any body (a mechanical one too). A person with inner parts holds a
// private council first (`society-council.ts`) and says the line it settles on.
import { placeName, voiceRule, type AgentMindSpec, type WorldView } from "./society-bodies.ts";
import { deliberate, type Council } from "./society-council.ts";
import { inWorld, IN_WORLD } from "./in-world.ts";
import { avoidRule, spokenLine } from "./society-talk-line.ts";

export { spokenLine } from "./society-talk-line.ts";

export const placeRoom = (place: string): string => "place-" + place;

/** The room lines a speaker reads before it answers. */
export const HEARD = 6;
/** Beats between two lines in one place, so a room talks at a walking pace. */
export const PAUSE = 2;
/** Failed tries by the one whose turn it is before anyone else present may speak instead. */
export const PATIENCE = 5;

export interface TalkOptions {
  agents: readonly AgentMindSpec[];
  view: WorldView;
  /** The conversation the agent took part in, as "Name: text", oldest first: what it heard and what it said itself. */
  heard: (agent: string) => string[];
  /** Says the line aloud where the agent stands. */
  say: (agent: string, text: string) => void | Promise<void>;
  /** One reply from the agent's model (its own for an inner mind, else the narrator's) for this system prompt and prompt;
   * null when it has none, so it stays out of the talk. */
  speak: (agent: AgentMindSpec) => ((system: string, prompt: string) => Promise<string>) | null;
  said: (agent: string, place: string, text: string) => void;
  /** A person's private council before its line; only the observer sees it. */
  deliberated?: (council: Council) => void;
  failed: (error: unknown) => void;
}

const plain = (line: string): string => line.toLowerCase().replace(/[^\p{L}\p{N} ]/gu, "").replace(/\s+/g, " ").trim();
const wordsOf = (line: string): Set<string> => new Set(plain(line).split(" ").filter((word) => word.length > 3));

/** Whether `line` only says again what `before` said: the same words, or nearly all of them. */
export function repeats(line: string, before: string): boolean {
  if (plain(line) === plain(before)) return true;
  const a = wordsOf(line), b = wordsOf(before);
  if (Math.min(a.size, b.size) < 4) return false;
  const shared = [...a].filter((word) => b.has(word)).length;
  return shared / Math.min(a.size, b.size) >= 0.75;
}

const textOf = (line: string): string => line.slice(line.indexOf(": ") + 2).replace(/[“”]/g, "");

/** Starts the talk; call the returned function once per beat. */
export function roomTalk(options: TalkOptions): (beat: number) => void {
  const { agents, view } = options;
  // The beat each agent last spoke a line, and last tried to.
  const spoke = new Map<string, number>();
  const tried = new Map<string, number>();
  const busy = new Set<string>();
  const lastLine = new Map<string, number>();
  // Who said the last line in each place, and how often the one owing a reply has failed since.
  const lastSpeaker = new Map<string, string>();
  const misses = new Map<string, number>();
  // Lines a speaker came up with that were turned down as repeats, so its next try says something else.
  const turnedDown = new Map<string, string[]>();
  let now = 0;

  const line = async (speaker: AgentMindSpec, place: string, present: readonly AgentMindSpec[], at: number): Promise<boolean> => {
    const ask = options.speak(speaker);
    if (!ask) return false;
    const heard = options.heard(speaker.id).slice(-HEARD).map((entry) => entry.replace(/[“”]/g, ""));
    const others = present.filter((agent) => agent.id !== speaker.id).map((agent) => agent.name + (agent.role ? " (" + agent.role + ")" : "")).join(", ");
    let text: string | null;
    let council: Council | undefined;
    if (speaker.parts?.length) {
      const where = placeName(view, place), time = view.time;
      const result = await deliberate({ speaker, others, where, time, heard, ask, avoid: turnedDown.get(speaker.id) ?? [] });
      text = inWorld(result.said);
      council = { agent: speaker.id, place, time, beat: at, heard, pushes: result.pushes, winner: result.winner, said: text ?? "" };
    } else {
      // Small chat models default to sounding like an assistant; the prompt casts them as a person among people they know.
      const system = "You are " + speaker.name + (speaker.role ? ", " + speaker.role : "") + ". It is " + view.time + " and you are at " + placeName(view, place)
        + " with " + others + ", people you know. You are a person, not an assistant: never offer help. Speak one casual line, under 20 words."
        + (heard.length ? " Answer the last thing said, with something of your own: a plan, a feeling, a question, news from your day. Do not greet again." : " Start a conversation about your day.")
        + " " + IN_WORLD + avoidRule(turnedDown.get(speaker.id) ?? []) + voiceRule(speaker);
      const prompt = (heard.length ? heard.join("\n") + "\n" : "") + speaker.name + ":";
      text = inWorld(spokenLine(await ask(system, prompt), speaker.name));
    }
    // A line that says again what was just said here, by anyone, or what the speaker said before, is not a reply.
    const before = [...heard, ...options.heard(speaker.id).filter((entry) => entry.startsWith(speaker.name + ": "))].map(textOf);
    if (!text || before.some((line) => repeats(text ?? "", line))) {
      if (text) turnedDown.set(speaker.id, [...turnedDown.get(speaker.id) ?? [], text].slice(-3));
      return false;
    }
    turnedDown.delete(speaker.id);
    await options.say(speaker.id, text);
    if (council) options.deliberated?.(council);
    options.said(speaker.id, place, text);
    return true;
  };

  return (beat) => {
    now = beat;
    const here = new Map<string, AgentMindSpec[]>();
    for (const agent of agents) {
      const where = view.where(agent.id);
      if ((agent.voice || agent.parts?.length) && !where.moving && where.place && options.speak(agent)) here.set(where.place, [...here.get(where.place) ?? [], agent]);
    }
    for (const [place, present] of here) {
      if (present.length < 2 || busy.has(place) || beat - (lastLine.get(place) ?? -PAUSE) < PAUSE) continue;
      // Turns: whoever said the last line here waits for a reply, unless the others keep failing to give one. Of the
      // rest, the one who has gone longest without speaking speaks next, so everyone in the room takes turns.
      const open = (misses.get(place) ?? 0) >= PATIENCE;
      const owed = open ? undefined : lastSpeaker.get(place);
      const key = (agent: AgentMindSpec): number => (open ? tried : spoke).get(agent.id) ?? -1;
      const speaker = present.filter((agent) => agent.id !== owed).sort((a, b) => key(a) - key(b))[0];
      if (!speaker) continue;
      busy.add(place);
      tried.set(speaker.id, beat);
      void line(speaker, place, present, beat).then((ok) => {
        if (ok) { spoke.set(speaker.id, beat); lastSpeaker.set(place, speaker.id); misses.set(place, 0); }
        else misses.set(place, (misses.get(place) ?? 0) + 1);
      }, (error: unknown) => {
        misses.set(place, (misses.get(place) ?? 0) + 1);
        options.failed(error);
      }).finally(() => {
        busy.delete(place);
        lastLine.set(place, now);
      });
    }
  };
}
