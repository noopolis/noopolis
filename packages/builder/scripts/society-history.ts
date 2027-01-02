// What an agent's profile reads back from the run's world record: the lines it said aloud and heard, each with what
// its speaker saw when an AI turn chose it, and the agent's own AI turns (its decisions).
import type { MoltnetTransport } from "./society-payload.ts";
import type { WorldEntry } from "./society-world.ts";

/** why: what the speaker saw when it chose to say the line, for a line said in an AI turn. */
export interface HistoryMessage { from: string; text: string; room: string; dir?: "said" | "heard"; to?: string[]; time?: string; why?: string; perception?: "partial" | "gist" }
/** One AI turn: what the agent saw (its wake), what it chose and the lines it said on the way. */
export interface Decision { beat: number; time: string; saw: string; chose: string; said: string[] }

export interface AgentHistory { messages: HistoryMessage[]; contacts: string[]; decisions: Decision[] }

/** The latest turns kept, newest first: a wake is a page of text. */
const DECISIONS = 20;

export function talkFromRecord(record: readonly WorldEntry[], agentId: string): { messages: HistoryMessage[]; contacts: string[]; decisions: Decision[] } {
  const said = new Map<string, { entry: WorldEntry; heardBy: string[]; why?: string }>();
  const turns = new Map<string, Decision>(), decisions: Decision[] = [];
  for (const entry of record) {
    const agent = entry.agent ?? "", text = String(entry["text"] ?? "");
    if (entry.kind === "wake" && agent) turns.set(agent, { beat: Number(entry["beat"] ?? 0), time: entry.time, saw: text, chose: "", said: [] });
    if (entry.kind === "decided" && agent) {
      const turn = turns.get(agent);
      turns.delete(agent);
      if (turn && agent === agentId) decisions.push({ ...turn, chose: text });
    }
    if (entry.kind === "say" && typeof entry["line"] === "string") {
      const turn = turns.get(agent);
      turn?.said.push(text);
      said.set(entry["line"], { entry, heardBy: [], ...(turn && { why: turn.saw }) });
    }
    if (entry.kind === "heard" && typeof entry["line"] === "string" && agent) said.get(entry["line"])?.heardBy.push(agent);
  }
  const messages: HistoryMessage[] = [], contacts = new Set<string>();
  for (const entry of record) {
    const line = typeof entry["line"] === "string" ? said.get(entry["line"]) : undefined;
    if (!line) continue;
    const text = String(entry["text"] ?? ""), why = line.why ? { why: line.why } : {};
    if (entry.kind === "say" && entry.agent === agentId) {
      messages.push({ from: agentId, text, room: "said:" + String(entry["place"] ?? ""), dir: "said", to: line.heardBy, time: entry.time, ...why });
      for (const who of line.heardBy) contacts.add(who);
    } else if (entry.kind === "heard" && entry.agent === agentId && line.entry.agent) {
      const unknown = entry.unidentified === true || entry.as === "someone";
      const perception = entry.band === "gist" || entry.band === "partial" ? entry.band : undefined;
      messages.push({ from: unknown ? "" : line.entry.agent, text: perception === "gist" ? "(" + text + ")" : text,
        room: "heard:" + String(line.entry.place ?? ""), dir: "heard", time: entry.time,
        ...(perception ? { perception } : unknown ? {} : why) });
      if (!unknown) contacts.add(line.entry.agent);
    }
  }
  return { messages, contacts: [...contacts], decisions: decisions.slice(-DECISIONS).reverse() };
}

/** Everything an agent said and heard: its phone and network rooms on the run's Moltnet, then its talk aloud and its AI
 * turns from the world record, so the speaker and everyone who heard a line keep it. */
export async function agentHistory(agentId: string, rooms: readonly { id: string; members: readonly string[] }[], transport: MoltnetTransport,
  record: readonly WorldEntry[]): Promise<AgentHistory> {
  const messages: HistoryMessage[] = [];
  const contacts = new Set<string>();
  for (const room of rooms) {
    const page = await transport.roomMessages(room.id, { limit: 50 }, { token: agentId + "-token" });
    for (const message of page.messages) {
      const from = message.from?.id ?? "";
      messages.push({ from, text: message.parts.map((part) => part.text ?? "").join(""), room: room.id, dir: from === agentId ? "said" : "heard",
        ...(from === agentId ? { to: room.members.filter((member) => member !== agentId) } : {}), ...(message.created_at ? { time: message.created_at } : {}) });
    }
    if (page.messages.length) for (const member of room.members) if (member !== agentId) contacts.add(member);
  }
  const aloud = talkFromRecord(record, agentId);
  for (const who of aloud.contacts) contacts.add(who);
  return { messages: [...messages, ...aloud.messages], contacts: [...contacts], decisions: aloud.decisions };
}
