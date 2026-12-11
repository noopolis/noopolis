// What the agents' minds said and decided in this browser's runs, newest last: each agent's lines (narrator voice and
// LLM speech) and acts (where it went, what it used or read, when it waited), and the conversations its lines were in.
export type MindDeed = "said" | "went" | "used" | "read" | "waited" | "did";
export interface SaidLine { id: number; agent: string; deed: MindDeed; text: string; time?: string | undefined; where?: string | undefined }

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
export function noteDeed(projectId: string, agent: string, deed: MindDeed, text: string, time?: string, where?: string): void {
  listen();
  const line: SaidLine = { id: next++, agent, deed, text, ...(time && { time }), ...(where && { where }) };
  deeds.set(key(projectId, agent), keep(deeds.get(key(projectId, agent)) ?? [], line, KEPT));
  if (deed === "said") talk.set(projectId, keep(talk.get(projectId) ?? [], line, TALK_KEPT));
  changed();
}

/** The agent's recent lines and decisions, oldest first. */
export const recentDeeds = (projectId: string, agent: string): readonly SaidLine[] => deeds.get(key(projectId, agent)) ?? [];

/** The conversations the agent's lines were in, oldest first: its own lines and what others said where it spoke. */
export function conversation(projectId: string, agent: string): readonly SaidLine[] {
  const lines = talk.get(projectId) ?? [];
  const places = new Set(lines.filter((line) => line.agent === agent && line.where).map((line) => line.where));
  return lines.filter((line) => line.agent === agent || (line.where && places.has(line.where))).slice(-KEPT);
}

/** The line a clicked speech bubble showed, while its speaker's profile should open at it. */
export const openedLine = (): { agent: string; text: string } | null => opened;

export function onLines(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
