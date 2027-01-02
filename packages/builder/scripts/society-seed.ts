// An agent's starting memory (MEMORY.md) planted in its Mneme bank when a browser run starts, through the same
// Daimon memory tools the profile uses. A starting memory is planted once: a later run leaves the memories edited or
// forgotten since alone, and plants again only when the profile's starting memory changes.
import { memoryEntries } from "@noopolis/model";
import { firstMemories, rememberLater, storedMemories, storeMemory } from "./society-memory.ts";
import type { SocietyModule } from "./society-payload.ts";

/** The starting memory planted last in each agent's bank, by agent id. */
export interface SeedMarks {
  get(agentId: string): Promise<string | undefined>;
  set(agentId: string, seed: string): Promise<void>;
}

/** Plants the agent's starting memory unless that same text was planted before; returns how many memories it added. */
export async function plantSeed(mind: SocietyModule, agentId: string, seed: string, marks: SeedMarks): Promise<number> {
  // Profile edits can start another mind run while the first one is still planting.
  const plant = (): Promise<number> => plantMissing(mind, agentId, seed, marks);
  return globalThis.navigator?.locks ? navigator.locks.request("noopolis-seed:" + agentId, plant) : plant();
}

async function plantMissing(mind: SocietyModule, agentId: string, seed: string, marks: SeedMarks): Promise<number> {
  if ((await marks.get(agentId)) === seed) return 0;
  const known = new Set((await storedMemories(mind, agentId)).map((memory) => memory.text.trim()));
  const fresh = memoryEntries(seed).filter((entry) => !known.has(entry));
  for (const entry of fresh) await storeMemory(mind, agentId, entry);
  await marks.set(agentId, seed);
  return fresh.length;
}

/** Marks kept for this page only, where IndexedDB is missing (tests in Node). */
export function pageMarks(): SeedMarks {
  const planted = new Map<string, string>();
  return { get: async (agentId) => planted.get(agentId), set: async (agentId, seed) => { planted.set(agentId, seed); } };
}

const request = <T>(run: IDBRequest<T>): Promise<T> =>
  new Promise((resolve, reject) => { run.onsuccess = () => resolve(run.result); run.onerror = () => reject(run.error ?? Error("IndexedDB failed")); });

/** Marks in this browser's IndexedDB beside the Mneme ledgers, so a reload does not plant a starting memory again. */
export function browserMarks(): SeedMarks {
  if (typeof indexedDB === "undefined") return pageMarks();
  let db: Promise<IDBDatabase> | undefined;
  const open = (): Promise<IDBDatabase> => {
    if (!db) {
      const opening = indexedDB.open("noopolis-starting-memory", 1);
      opening.onupgradeneeded = () => opening.result.createObjectStore("planted");
      db = request(opening);
    }
    return db;
  };
  const store = async (mode: IDBTransactionMode): Promise<IDBObjectStore> => (await open()).transaction("planted", mode).objectStore("planted");
  return {
    get: async (agentId) => {
      const value: unknown = await request((await store("readonly")).get(agentId));
      return typeof value === "string" ? value : undefined;
    },
    set: async (agentId, seed) => { await request((await store("readwrite")).put(seed, agentId)); },
  };
}

/** Plants the starting memory of everybody with a model now. Anybody else gets it when the bank is needed. */
export async function seedPeople(mind: SocietyModule, options: { marks?: SeedMarks; seeds?: Record<string, string>; models: Readonly<Record<string, unknown>> }, state: (note: string) => void, scrub: (error: unknown) => string) {
  const marks = options.marks ?? browserMarks();
  for (const [agentId, seed] of Object.entries(options.seeds ?? {})) {
    rememberLater(agentId, async () => { try { await plantSeed(mind, agentId, seed, marks); } catch (error) { state(scrub(error)); } });
    if (options.models[agentId]) await firstMemories(agentId);
  }
}
