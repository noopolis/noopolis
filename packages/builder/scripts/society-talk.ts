// Room talk, the floor for the smallest models: agents with a voice who share a place talk in that place's Moltnet
// room, one short line at a time, each line answering the ones before it. It needs no tools, only the narrator's
// model, so it works on any body (a mechanical one too). Tool use and real actions stay the ceiling, for LLM bodies.
import { placeName, voiceRule, type AgentMindSpec, type WorldView } from "./society-bodies.ts";
import { inWorld, IN_WORLD } from "./in-world.ts";
import type { AgentTool, MoltnetTransport } from "./society-payload.ts";

export const placeRoom = (place: string): string => "place-" + place;

interface ToolSchema { properties?: Record<string, object> }
/** Moltnet tools held to the agent's own network and rooms, so a small model picks them from a list as it picks
 * places, instead of guessing ids. Tools without a network and target are left as they are. */
export function scopedTalk<T extends AgentTool & { parameters?: unknown }>(tools: readonly T[], network: string, targets: readonly string[]): T[] {
  return tools.map((tool) => {
    const schema: ToolSchema | undefined = tool.parameters && typeof tool.parameters === "object" ? tool.parameters : undefined;
    const fields = schema?.properties;
    if (!fields?.network || !fields.target) return tool;
    return { ...tool, parameters: { ...schema, properties: { ...fields, network: { ...fields.network, enum: [network] }, target: { ...fields.target, enum: [...targets] } } } };
  });
}
/** The room lines a speaker reads before it answers. */
export const HEARD = 6;
/** Beats between two lines in one place, so a room talks at a walking pace. */
export const PAUSE = 2;

export interface TalkOptions {
  agents: readonly AgentMindSpec[];
  view: WorldView;
  transport: MoltnetTransport;
  /** One line from the narrator's model for this system prompt and prompt. */
  speak: (system: string, prompt: string) => Promise<string>;
  said: (agent: string, place: string, text: string) => void;
  failed: (error: unknown) => void;
}

const LONGEST = 160;
/** At most LONGEST characters, ending on a whole sentence when one fits, else on a whole word. */
const shortened = (line: string): string => {
  if (line.length <= LONGEST) return line;
  const head = line.slice(0, LONGEST);
  const sentence = Math.max(head.lastIndexOf(". "), head.lastIndexOf("! "), head.lastIndexOf("? "));
  return sentence > 40 ? head.slice(0, sentence + 1) : head.slice(0, head.lastIndexOf(" ")).replace(/[,;:]$/, "") + "...";
};

/** One line as said aloud: its first line, without a "Name:" lead or quotes, shortened to a whole sentence or word. */
export function spokenLine(text: string, name: string): string {
  const line = text.split("\n").map((part) => part.trim()).find(Boolean) ?? "";
  const spoken = line.replace(new RegExp("^\\**" + name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "\\**\\s*:\\s*", "i"), "")
    .replace(/^["“']+|["”']+$/g, "").trim();
  return shortened(spoken);
}

/** Starts the talk; call the returned function once per beat. */
export function roomTalk(options: TalkOptions): (beat: number) => void {
  const { agents, view, transport } = options;
  const names = new Map(agents.map((agent) => [agent.id, agent.name]));
  const spoke = new Map<string, number>();
  const busy = new Set<string>();
  const lastLine = new Map<string, number>();
  let now = 0;

  const line = async (speaker: AgentMindSpec, place: string, present: readonly AgentMindSpec[]): Promise<void> => {
    const room = placeRoom(place);
    const token = { token: speaker.id + "-token" };
    const heard = (await transport.roomMessages(room, { limit: HEARD }, token)).messages
      .map((message) => (names.get(message.from?.id ?? "") ?? "Someone") + ": " + message.parts.map((part) => part.text ?? "").join(""));
    const others = present.filter((agent) => agent.id !== speaker.id).map((agent) => agent.name + (agent.role ? " (" + agent.role + ")" : "")).join(", ");
    // Small chat models default to sounding like an assistant; the prompt casts them as a person among people they know.
    const system = "You are " + speaker.name + (speaker.role ? ", " + speaker.role : "") + ". It is " + view.time + " and you are at " + placeName(view, place)
      + " with " + others + ", people you know. You are a person, not an assistant: never offer help. Speak one casual line, under 20 words."
      + (heard.length ? " Answer the last thing said, with something of your own: a plan, a feeling, a question, news from your day. Do not greet again." : " Start a conversation about your day.")
      + " " + IN_WORLD + voiceRule(speaker);
    const prompt = (heard.length ? heard.join("\n") + "\n" : "") + speaker.name + ":";
    const text = inWorld(spokenLine(await options.speak(system, prompt), speaker.name));
    // A line that only repeats one already said here is not a reply.
    const same = (line: string): string => line.toLowerCase().replace(/[^a-z ]/g, "").trim();
    if (!text || heard.some((line) => same(line.slice(line.indexOf(": ") + 2)) === same(text))) return;
    await transport.send({ from: { type: "agent", id: speaker.id }, target: { kind: "room", room_id: room }, parts: [{ kind: "text", text }] }, token);
    options.said(speaker.id, place, text);
  };

  return (beat) => {
    now = beat;
    const here = new Map<string, AgentMindSpec[]>();
    for (const agent of agents) {
      const where = view.where(agent.id);
      if (agent.voice && !where.moving && where.place) here.set(where.place, [...here.get(where.place) ?? [], agent]);
    }
    for (const [place, present] of here) {
      if (present.length < 2 || busy.has(place) || beat - (lastLine.get(place) ?? -PAUSE) < PAUSE) continue;
      // The one who has gone longest without speaking speaks next, so everyone in the room takes turns.
      const speaker = [...present].sort((a, b) => (spoke.get(a.id) ?? -1) - (spoke.get(b.id) ?? -1))[0];
      if (!speaker) continue;
      busy.add(place);
      spoke.set(speaker.id, beat);
      void line(speaker, place, present).catch(options.failed).finally(() => {
        busy.delete(place);
        lastLine.set(place, now);
      });
    }
  };
}
