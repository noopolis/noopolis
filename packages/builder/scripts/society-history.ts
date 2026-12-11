// What an agent's profile reads back from the run's world record: the lines it said aloud and heard, each with what
// its speaker saw when an AI turn chose it, and the agent's own AI turns (its decisions).
import type { WorldEntry } from "./society-world.ts";

/** why: what the speaker saw when it chose to say the line, for a line said in an AI turn. */
export interface HistoryMessage { from: string; text: string; room: string; dir?: "said" | "heard"; to?: string[]; time?: string; why?: string }
/** One AI turn: what the agent saw (its wake), what it chose and the lines it said on the way. */
export interface Decision { beat: number; time: string; saw: string; chose: string; said: string[] }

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
      messages.push({ from: line.entry.agent, text: entry["band"] === "gist" ? "(" + text + ")" : text, room: "heard:" + String(line.entry["place"] ?? ""), dir: "heard", time: entry.time, ...why });
      contacts.add(line.entry.agent);
    }
  }
  return { messages, contacts: [...contacts], decisions: decisions.slice(-DECISIONS).reverse() };
}
