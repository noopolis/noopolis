// What each agent's mind said and decided in this browser's runs, newest last: its lines (narrator voice and LLM
// speech) and its acts (where it went, what it used or read, when it waited), for its profile.
export type MindDeed = "said" | "went" | "used" | "read" | "waited" | "did";
export interface SaidLine { id: number; deed: MindDeed; text: string; time?: string | undefined; where?: string | undefined }

const KEPT = 24;
const kept = new Map<string, SaidLine[]>();
const listeners = new Set<() => void>();
let next = 1;
const key = (projectId: string, agent: string): string => projectId + "\n" + agent;

/** What kind of decision an act's text tells of (the mind run words them "walks to …", "drinks the …", "stays put"). */
export function deedOf(text: string, went: boolean): MindDeed {
  if (went || /^(walks to|gets off|boards|rides)\b/.test(text)) return "went";
  if (/^reads\b/.test(text)) return "read";
  if (/^(stays put|waits)\b/.test(text)) return "waited";
  if (/^(drinks|eats|puts on|takes off|pays|buys|orders|uses)\b/.test(text) || / at the /.test(text)) return "used";
  return "did";
}

/** Notes something an agent said or did in a society's run. */
export function noteDeed(projectId: string, agent: string, deed: MindDeed, text: string, time?: string, where?: string): void {
  const entries = kept.get(key(projectId, agent)) ?? [];
  entries.push({ id: next++, deed, text, ...(time && { time }), ...(where && { where }) });
  if (entries.length > KEPT) entries.splice(0, entries.length - KEPT);
  kept.set(key(projectId, agent), entries);
  for (const listener of listeners) listener();
}

/** The agent's recent lines and decisions, oldest first; `said` keeps only its lines. */
export function recentLines(projectId: string, agent: string, said = true): readonly SaidLine[] {
  const entries = kept.get(key(projectId, agent)) ?? [];
  return said ? entries.filter((entry) => entry.deed === "said") : entries;
}

export function onLines(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
