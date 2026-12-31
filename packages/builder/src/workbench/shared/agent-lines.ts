// Each listener keeps their own conversation. Preserve what reached them, even if a
// speaker later leaves, and do not turn every other line at that address into a memory.
import { putRunValue, savedRunValue } from "../../simulation/live/index.ts";
import { replayTick } from "./replay-tick.ts";

export type MindDeed = "said" | "heard" | "narrated" | "went" | "used" | "read" | "waited" | "did";
type Evidence = { body?: "mechanical" | "llm"; heard?: { as: string; band: string } };
/** An agent on a heard line is the listener. Only the perceived voice is available to them. */
export interface SaidLine extends Evidence {
  id: number; tick: number; agent: string; deed: MindDeed; text: string; time?: string | undefined; where?: string | undefined; beat?: number | undefined;
}
export interface LineEvent {
  kind: string; agent?: string; text?: string; time?: string; where?: string; beat?: number;
  body?: string; as?: string; band?: string; tick?: number; go?: unknown;
}

export function noteMindLine(projectId: string, event: LineEvent, tick = 0, time?: string): void {
  const { kind, agent, text, body } = event;
  if (!agent || !text) return;
  const at = { tick: event.tick ?? tick, time: event.time ?? time };
  if (kind === "heard" && event.as && event.band) {
    noteDeed(projectId, agent, "heard", text, { ...at, heard: { as: event.as, band: event.band } });
  } else if (kind === "voice" || kind === "say") {
    noteDeed(projectId, agent, kind === "say" ? "said" : "narrated", text, { ...at, where: event.where, beat: event.beat });
  } else if (kind === "act") {
    const deed = deedOf(text, !!event.go);
    if (deed) noteDeed(projectId, agent, deed, text, { ...at, ...(body === "llm" || body === "mechanical" ? { body } : {}) });
  }
}

const KEPT = 24;
const deeds = new Map<string, SaidLine[]>();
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
export function noteDeed(projectId: string, agent: string, deed: MindDeed, text: string,
  evidence: Evidence & Pick<SaidLine, "time" | "where" | "beat"> & { tick?: number } = {}): void {
  listen();
  const line: SaidLine = { id: next++, tick: 0, agent, deed, text, ...evidence };
  deeds.set(key(projectId, agent), keep(deeds.get(key(projectId, agent)) ?? [], line, 256));
  void putRunValue("mindFeed", [projectId, agent], deeds.get(key(projectId, agent))).catch(() => {});
  changed();
}

export async function restoreDeeds(project: string, ids: string[]): Promise<void> {
  await Promise.all(ids.map(async agent => {
    const rows = await savedRunValue<SaidLine[]>("mindFeed", [project, agent]);
    if (!rows) return;
    deeds.set(key(project, agent), rows);
    for (const row of rows) next = Math.max(next, row.id + 1);
  }));
  changed();
}
const atMoment = (project: string, lines: SaidLine[]): SaidLine[] => {
  const tick = replayTick(project);
  return tick === undefined ? lines : lines.filter(line => line.tick <= tick);
};

/** The agent's recent lines and decisions, oldest first. */
export const recentDeeds = (projectId: string, agent: string): readonly SaidLine[] => atMoment(projectId, deeds.get(key(projectId, agent)) ?? []).filter(line => line.deed !== "heard").slice(-KEPT);

/** Older saves retain the speaker's own lines. Missing listener evidence cannot be reconstructed from a place. */
export function conversation(projectId: string, agent: string): readonly SaidLine[] {
  return atMoment(projectId, deeds.get(key(projectId, agent)) ?? [])
    .filter(line => line.deed === "said" || line.deed === "heard" || line.deed === "narrated").slice(-KEPT);
}

/** The line a clicked speech bubble showed, while its speaker's profile should open at it. */
export const openedLine = (): { agent: string; text: string } | null => opened;

export function onLines(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
