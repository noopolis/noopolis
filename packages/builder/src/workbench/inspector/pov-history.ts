import { sessionDisk } from "../../simulation/live/index.ts";
import type { FeedPart } from "../shared/index.ts";

/** How many live-view entries this browser keeps a person, in memory and on disk; older ones are dropped. */
export const POV_KEEP = 1024;

export type PovKind = "perception" | "feeling" | "thought" | "speech" | "action" | "tool";
export interface PovEntry {
  id: string;
  tick: number;
  time: string;
  kind: PovKind;
  label: string;
  text: string;
  parts?: readonly FeedPart[] | undefined;
  detail?: string | undefined;
}

export interface AgentMemoryState {
  lastStageKey: string;
  waitTicks: number;
  waits: { start: number; end: number }[];
  lastRainNoted: boolean;
  lastUtilityId: string;
  lowEnergyNoted: boolean;
  highHungerNoted: boolean;
  lastBudget?: number | undefined;
  entries: PovEntry[];
}

interface SavedState { id: string; state: Omit<AgentMemoryState, "entries">; seq: number }
interface SavedEntries { id: string; entries: PovEntry[] }

export async function saveProfileHistory(project: string, tick: number, previous: number, agents: Map<string, AgentMemoryState>, seq: number): Promise<void> {
  const db = await sessionDisk();
  if (!db) return;
  const store = db.transaction("profiles", "readwrite").objectStore("profiles");
  if (tick === 0) store.delete(IDBKeyRange.bound([project], [project, []]));
  for (const [id, { entries, ...state }] of agents) {
    store.put({ id, state, seq } satisfies SavedState, [project, id]);
    if (previous >= tick) store.delete(IDBKeyRange.bound([project, id, tick], [project, id, []]));
    let count = 0;
    while (entries[count]?.tick === tick) count++;
    if (count) store.put({ id, entries: entries.slice(0, count) } satisfies SavedEntries, [project, id, tick]);
    if (count && entries.length >= POV_KEEP) store.delete(IDBKeyRange.bound([project, id, 0], [project, id, entries.at(-1)!.tick], false, true));
  }
}

export async function readProfileHistory(project: string) {
  const db = await sessionDisk(), agents = new Map<string, AgentMemoryState>();
  let seq = 0;
  if (db) {
    const read = db.transaction("profiles").objectStore("profiles").getAll(IDBKeyRange.bound([project], [project, []]));
    const rows = await new Promise<(SavedState | SavedEntries)[]>((resolve, reject) => {
      read.onsuccess = () => resolve(read.result);
      read.onerror = () => reject(read.error);
    });
    for (const row of rows) {
      if ("state" in row) {
        agents.set(row.id, { ...row.state, entries: [] });
        seq = Math.max(seq, row.seq);
      } else agents.get(row.id)?.entries.unshift(...row.entries);
    }
    for (const state of agents.values()) state.entries = state.entries.slice(0, POV_KEEP);
  }
  return { agents, seq };
}
