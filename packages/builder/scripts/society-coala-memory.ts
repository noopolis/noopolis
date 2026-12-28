import { addMemory, editMemory, listMemories, type MemoryEntry } from "./society-memory.ts";
import type { SocietyModule } from "./society-payload.ts";

type Tag = "semantic" | "procedural" | "prospective" | "tom";
export interface CoalaEntry extends MemoryEntry {
  kind: Tag | "episodic";
  key?: string;
}

export function parseCoalaEntry(entry: MemoryEntry): CoalaEntry {
  const match = /^\[(semantic|procedural|prospective|tom):([^\]\r\n]+)\]\s*/.exec(entry.text);
  const key = match?.[2]?.trim();
  if (!match || !key) return { ...entry, kind: "episodic" };
  return { ...entry, kind: match[1] as Tag, key, text: entry.text.slice(match[0].length) };
}

export async function listTypedMemories(mind: SocietyModule, agentId: string): Promise<CoalaEntry[]> {
  return (await listMemories(mind, agentId)).map(parseCoalaEntry);
}

function tagged(kind: Tag, key: string, text: string) {
  if (!key.trim() || /[\]\r\n]/.test(key)) throw Error("Invalid memory key");
  return "[" + kind + ":" + key.trim() + "] " + text.trim();
}

const normalize = (value: string) => value.trim().toLowerCase().normalize("NFC");

async function upsert(mind: SocietyModule, id: string, kind: Tag, key: string, text: string) {
  const value = tagged(kind, key, text);
  const prior = (await listTypedMemories(mind, id)).find((entry) =>
    entry.kind === kind && normalize(entry.key ?? "") === normalize(key));
  if (!prior) await addMemory(mind, id, value);
  else if (prior.text !== text.trim()) await editMemory(mind, id, prior.id, value);
}

export const upsertSemanticBelief = (mind: SocietyModule, agentId: string, topic: string, text: string) =>
  upsert(mind, agentId, "semantic", topic, text);

export const upsertProceduralRule = (mind: SocietyModule, agentId: string, habit: string, text: string) =>
  upsert(mind, agentId, "procedural", habit, text);

export const upsertTheoryOfMind = (mind: SocietyModule, agentId: string, targetPerson: string, text: string) =>
  upsert(mind, agentId, "tom", targetPerson, text);

export const addProspectiveIntention = (mind: SocietyModule, agentId: string, trigger: string, text: string) =>
  addMemory(mind, agentId, tagged("prospective", trigger, text));

export interface CoalaRecallOptions {
  time?: string;
  presentPeople?: readonly string[];
  limit?: number;
  includeSecret?: boolean;
  recentlyUsed?: ReadonlySet<string>;
}

const clusters = [
  "money debt rent pay payment cash owe",
  "health fever cough doctor sick illness",
  "food grocery groceries flour milk bread shop shopping",
  "sleep dream tired bed rest",
  "secret hide truth trust",
].map((group) => new Set(group.split(" ")));

const stop = new Set("the and for from with this that was have are you".split(" "));
function tokens(text: string) {
  return new Set((normalize(text).match(/[\p{L}\p{N}]+/gu) ?? []).filter((word) => !stop.has(word)));
}

function relevance(words: Set<string>, cue: Set<string>, concepts: Set<string>[]) {
  let overlap = 0;
  for (const word of words) {
    if (cue.has(word)) overlap += 1;
    else if (concepts.some((group) => group.has(word))) overlap += 0.45;
  }
  return overlap / Math.sqrt(Math.max(1, words.size));
}

const DAY_LOG_RE = /^At Day \d+ \([^)]+\),\s*(\d{2}):(\d{2})\s+in\s+/;
function isRecentChatLog(text: string, clock?: string): boolean {
  const m = DAY_LOG_RE.exec(text);
  if (!m) return false;
  if (!clock) return true;
  const nowM = /^(\d{1,2}):(\d{2})/.exec(clock);
  if (!nowM) return true;
  const cur = Number(nowM[1]) * 60 + Number(nowM[2]);
  const logged = Number(m[1]) * 60 + Number(m[2]);
  const diff = (cur - logged + 1440) % 1440;
  return diff <= 20;
}

/** Mneme gives newest-first order without timestamps. Use rank in eight-entry units
 * as episodic age. Due cues bypass the ordinary recall budget, never secrecy. */
export function hybridCoalaRecall(
  entries: readonly (MemoryEntry | CoalaEntry)[],
  cue: string,
  options: CoalaRecallOptions = {},
): string[] {
  const words = tokens(cue);
  const concepts = clusters.filter((group) => [...group].some((word) => words.has(word)));
  const people = new Set(options.presentPeople?.map(normalize));
  const due = new Set<string>();
  const ranked: { text: string; score: number }[] = [];
  let age = 0;
  for (const raw of entries) {
    if (raw.secret && !options.includeSecret) continue;
    const entry = "kind" in raw ? raw : parseCoalaEntry(raw);
    const text = entry.text.trim();
    if (!text || (entry.kind === "episodic" && isRecentChatLog(text, options.time))) continue;
    const key = normalize(entry.key ?? "");
    const present = people.has(key);
    if ((entry.kind === "prospective" && (present || key === options.time)) || (entry.kind === "tom" && present)) {
      due.add(text);
      continue;
    }
    const score = relevance(tokens(key + " " + text), words, concepts);
    const decay = entry.kind === "episodic" ? Math.exp(-age++ / 8) : 1;
    const cooled = options.recentlyUsed && (options.recentlyUsed.has(text.toLowerCase()) || options.recentlyUsed.has(text)) ? 0.15 : 1;
    if (score > 0) ranked.push({ text, score: score * decay * cooled });
  }
  ranked.sort((a, b) => b.score - a.score);
  const output = new Set(due);
  for (const item of ranked) {
    if (output.size >= (options.limit ?? 4)) break;
    output.add(item.text);
  }
  return [...output];
}
