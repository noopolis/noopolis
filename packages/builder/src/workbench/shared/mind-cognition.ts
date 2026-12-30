// What a model mind is up to between its lines, as the observer watches it live: its private thoughts, surprises, new
// beliefs, plans, dreams, body notes and tasks, as the mind worker posts them. Bounded per person and stamped with the
// tick, so a timeline replay shows the mind as it stood at that moment.
import { replayTick } from "./replay-tick.ts";

const KINDS = ["s2", "surprise", "belief", "plan", "body", "dream", "task"] as const;
export type CognitionKind = (typeof KINDS)[number];

/** One entry as the mind worker posts it; `lens` names the psyche or archetype behind a thought, `score` a surprise's strength. */
export interface CognitionEntry { taskStatus?: "completed" | "interrupted"; kind: CognitionKind; title: string; text: string; lens?: string; stance?: string; score?: number }

/** One entry as kept, numbered in the order it came. */
export interface CognitionEvent extends CognitionEntry { id: number; time: string; tick: number }

/** A person's live entries, newest first, with the latest task, plan and body note even once they leave the list. */
export interface MindCognition { entries: CognitionEvent[]; activeTask?: CognitionEvent; activePlan?: CognitionEvent; bodyState?: CognitionEvent }

export interface HomeActionMessage { agent: string; place: string; room: string; prop: string; action: string; durationSec?: number }
export interface CognitionMessage { agent: string; time: string; tick: number; entry: CognitionEntry }

const texts = (data: object, ...names: string[]): boolean => names.every((name) => typeof Reflect.get(data, name) === "string");
const optional = (data: object, name: string, type: "string" | "number"): boolean => {
  const value: unknown = Reflect.get(data, name);
  return value === undefined || typeof value === type;
};

/** A thing used at home, as the mind worker reports it. */
export const isHomeAction = (data: object): data is HomeActionMessage =>
  texts(data, "agent", "place", "room", "prop", "action") && optional(data, "durationSec", "number");

/** An inner entry, as the mind worker reports it. */
export function isCognition(data: object): data is CognitionMessage {
  const { entry, tick } = data as { entry?: unknown; tick?: unknown };
  return texts(data, "agent", "time") && typeof tick === "number" && !!entry && typeof entry === "object" && texts(entry, "kind", "title", "text")
    && [undefined, "completed", "interrupted"].includes(Reflect.get(entry, "taskStatus"))
    && KINDS.some((kind) => kind === Reflect.get(entry, "kind")) && optional(entry, "lens", "string") && optional(entry, "stance", "string") && optional(entry, "score", "number");
}

const KEPT = 40;
const minds = new Map<string, MindCognition>();
const listeners = new Set<() => void>();
const key = (projectId: string, agent: string): string => projectId + "\n" + agent;
const tell = (): void => { for (const listener of listeners) listener(); };
let noted = 0;

export function noteCognition(projectId: string, agent: string, time: string, tick: number, entry: CognitionEntry): void {
  const event: CognitionEvent = { ...entry, id: ++noted, time, tick };
  const known = minds.get(key(projectId, agent));
  const next: MindCognition = {
    ...known, entries: [event, ...known?.entries ?? []].slice(0, KEPT),
    ...(entry.kind === "task" && { activeTask: event }), ...(entry.kind === "plan" && { activePlan: event }), ...(entry.kind === "body" && { bodyState: event }),
  };
  if (entry.kind === "task" && entry.taskStatus) delete next.activeTask;
  minds.set(key(projectId, agent), next);
  tell();
}

/** A person's inner entries at the moment the timeline shows, newest first. */
export function cognitionOf(projectId: string, agent: string): MindCognition {
  const mind = minds.get(key(projectId, agent)) ?? { entries: [] }, tick = replayTick(projectId);
  if (tick === undefined) return mind;
  const entries = mind.entries.filter((entry) => entry.tick <= tick);
  // The latest may have come after this moment; the one before it is then the newest still listed.
  const then = (latest: CognitionEvent | undefined, kind: CognitionKind): CognitionEvent | undefined =>
    latest && latest.tick <= tick ? latest : entries.find((entry) => entry.kind === kind);
  const activeTask = then(mind.activeTask, "task"), activePlan = then(mind.activePlan, "plan"), bodyState = then(mind.bodyState, "body");
  return { entries, ...(activeTask && !activeTask.taskStatus && { activeTask }), ...(activePlan && { activePlan }), ...(bodyState && { bodyState }) };
}

/** Forgets one project's minds, or every project's. */
export function clearCognition(projectId?: string): void {
  for (const id of [...minds.keys()]) if (projectId === undefined || id.startsWith(projectId + "\n")) minds.delete(id);
  tell();
}

export function onCognition(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
