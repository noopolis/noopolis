// What the agents' minds said and decided in this browser's runs, newest last: each agent's lines (narrator voice and
// LLM speech) and acts (where it went, what it used or read, when it waited), and the conversations its lines were in.
import { putRunValue, savedRunValue } from "../../simulation/live/index.ts";
import { replayTick } from "./replay-tick.ts";

export type MindDeed = "said" | "went" | "used" | "read" | "waited" | "did";
/** `beat`: the mind run's beat a line was said on, which finds what was behind it. */
export interface SaidLine { id: number; tick: number; agent: string; deed: MindDeed; text: string; time?: string | undefined; where?: string | undefined; beat?: number | undefined }

const KEPT = 24, TALK_KEPT = 120;
const deeds = new Map<string, SaidLine[]>();
const talk = new Map<string, SaidLine[]>();
const listeners = new Set<() => void>();
let next = 1, opened: { agent: string; text: string } | null = null, listening = false;
const key = (projectId: string, agent: string): string => projectId + "\n" + agent;
const changed = (): void => { for (const listener of listeners) listener(); };

// A speech bubble clicked in the world names its line, so the speaker's profile opens at it.
function listen(): void {
  if (listening || typeof window === "undefined") return;
  listening = true;
  window.addEventListener("noopolis-speech-open", (event: Event) => {
    const detail = (event as CustomEvent<{ agent?: string; text?: string }>).detail;
    if (!detail.agent || !detail.text) return;
    opened = { agent: detail.agent, text: detail.text };
    changed();
  });
}

/** What kind of decision an act's text tells of (the mind run words them "walks to …", "drinks the …", "stays put"),
 * or null for the act of speaking, which its line already records as said. */
export function deedOf(text: string, went: boolean): MindDeed | null {
  if (/^(says|said)\b/.test(text)) return null;
  if (went || /^(walks to|gets off|boards|rides)\b/.test(text)) return "went";
  if (/^reads\b/.test(text)) return "read";
  if (/^(stays put|waits|i(?:'ll| will)? wait)\b/i.test(text)) return "waited";
  if (/^(drinks|eats|puts on|takes off|pays|buys|orders|uses)\b/.test(text) || / at the /.test(text)) return "used";
  return "did";
}

const keep = (lines: SaidLine[], line: SaidLine, kept: number): SaidLine[] => {
  lines.push(line);
  if (lines.length > kept) lines.splice(0, lines.length - kept);
  return lines;
};

/** Notes something an agent said or did in a society's run. */
export function noteDeed(projectId: string, agent: string, deed: MindDeed, text: string, time?: string, where?: string, tick = 0, beat?: number): void {
  listen();
  const line: SaidLine = { id: next++, tick, agent, deed, text, ...(time && { time }), ...(where && { where }), ...(beat !== undefined && { beat }) };
  deeds.set(key(projectId, agent), keep(deeds.get(key(projectId, agent)) ?? [], line, 256));
  if (deed === "said") talk.set(projectId, keep(talk.get(projectId) ?? [], line, TALK_KEPT));
  void putRunValue("mindFeed", [projectId, agent], deeds.get(key(projectId, agent))).catch(() => {});
  if (deed === "said") void putRunValue("mindFeed", [projectId, "talk", "lines"], talk.get(projectId)).catch(() => {});
  changed();
}

export async function restoreDeeds(project: string, ids: string[]): Promise<void> {
  const restore = async (target: Map<string, SaidLine[]>, name: string, key: string[]): Promise<void> => {
    const rows = await savedRunValue<SaidLine[]>("mindFeed", key);
    if (!rows) return;
    target.set(name, rows);
    for (const row of rows) next = Math.max(next, row.id + 1);
  };
  await Promise.all([restore(talk, project, [project, "talk", "lines"]),
    ...ids.map(id => restore(deeds, key(project, id), [project, id]))]);
  changed();
}
const atMoment = (project: string, lines: SaidLine[]): SaidLine[] => {
  const tick = replayTick(project);
  return tick === undefined ? lines : lines.filter(line => line.tick <= tick);
};

/** The agent's recent lines and decisions, oldest first. */
export const recentDeeds = (projectId: string, agent: string): readonly SaidLine[] => atMoment(projectId, deeds.get(key(projectId, agent)) ?? []).slice(-KEPT);

/** The conversations the agent's lines were in, oldest first: its own lines and what others said where it spoke. */
export function conversation(projectId: string, agent: string): readonly SaidLine[] {
  const lines = atMoment(projectId, talk.get(projectId) ?? []);
  const places = new Set(lines.filter((line) => line.agent === agent && line.where).map((line) => line.where));
  return lines.filter((line) => line.agent === agent || (line.where && places.has(line.where))).slice(-KEPT);
}

/** The line a clicked speech bubble showed, while its speaker's profile should open at it. */
export const openedLine = (): { agent: string; text: string } | null => opened;

export function onLines(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
