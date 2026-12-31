// Compiled session inputs kept in the browser (IndexedDB), so a second visit to a design plays without compiling
// it again. An entry's key hashes the compiler's own code with the design, so any other build or any edit misses.
// Only a built worker caches: under a dev server the worker's code is one module of many, and its hash would
// miss changes to the files it imports. A few designs are kept (a design with a crowd keeps two inputs, with and
// without it); the oldest go first.
import type { Society } from "@noopolis/model";
import { cityDataSet } from "../../worlds/contract/index.ts";
import type { PreparedInput } from "./session-compile.ts";

const database = "noopolis-session-cache", store = "inputs", keep = 12;

interface Entry { key: string; at: number; prepared: PreparedInput }

const request = <T>(r: IDBRequest<T>): Promise<T> => new Promise((done, fail) => {
  r.onsuccess = () => done(r.result);
  r.onerror = () => fail(r.error ?? Error("IndexedDB request failed"));
});

let opened: Promise<IDBDatabase | null> | null = null;
function open(): Promise<IDBDatabase | null> {
  opened ??= (async () => {
    if (typeof indexedDB === "undefined") return null;
    const r = indexedDB.open(database, 1);
    r.onupgradeneeded = () => { r.result.createObjectStore(store, { keyPath: "key" }).createIndex("at", "at"); };
    return request(r);
  })().catch(() => null);
  return opened;
}

let codeHash: Promise<string | null> | null = null;
// The hash of the running compiler's code: a built worker file or the offline file's blob.
function compilerVersion(): Promise<string | null> {
  codeHash ??= (async () => {
    const href = globalThis.location?.href ?? "";
    if (!href || /\.ts(\?|$)/.test(href) || !globalThis.crypto?.subtle) return null;
    const code = await (await fetch(href)).arrayBuffer();
    return hex(await crypto.subtle.digest("SHA-256", code));
  })().catch(() => null);
  return codeHash;
}

const hex = (buffer: ArrayBuffer): string => Array.from(new Uint8Array(buffer), (b) => b.toString(16).padStart(2, "0")).join("");

/** The cache key of a design under this compiler, or null when this worker does not cache. */
export async function sessionCacheKey(project: Society): Promise<string | null> {
  const version = await compilerVersion();
  if (!version) return null;
  const design = new TextEncoder().encode(version + "\n" + cityDataSet(project) + JSON.stringify(project));
  return hex(await crypto.subtle.digest("SHA-256", design));
}

export async function cachedSession(key: string): Promise<PreparedInput | null> {
  const db = await open();
  if (!db) return null;
  try {
    const entry = await request(db.transaction(store).objectStore(store).get(key)) as Entry | undefined;
    return entry?.prepared ?? null;
  } catch { return null; }
}

/** Find a previously cached session input across builds by matching the SHA-256 stamp of its session key. */
export async function findCachedSessionBySource(source: string): Promise<PreparedInput | null> {
  if (!source || !globalThis.crypto?.subtle) return null;
  const db = await open();
  if (!db) return null;
  try {
    const entries = await request(db.transaction(store).objectStore(store).getAll()) as Entry[];
    for (const entry of entries) {
      const key = entry?.prepared?.key;
      if (!key || !entry.prepared.input || entry.prepared.crowdLater) continue;
      const stamp = hex(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(key)));
      if (stamp === source) return entry.prepared;
    }
    return null;
  } catch { return null; }
}

export async function cacheSession(key: string, prepared: PreparedInput): Promise<void> {
  const db = await open();
  if (!db || !prepared.input) return;
  try {
    const tx = db.transaction(store, "readwrite"), entries = tx.objectStore(store);
    // A successful put can precede both eviction and the commit. The worker must survive the transaction.
    const committed = new Promise<void>(done => { tx.oncomplete = tx.onabort = () => done(); });
    await request(entries.put({ key, at: Date.now(), prepared } satisfies Entry));
    let extra = await request(entries.count()) - keep;
    if (extra <= 0) return committed;
    // Oldest first, reading keys only.
    const cursor = entries.index("at").openKeyCursor();
    cursor.onsuccess = () => {
      const at = cursor.result;
      if (!at || extra-- <= 0) return;
      entries.delete(at.primaryKey);
      at.continue();
    };
    await committed;
  } catch { /* storage full or blocked: the next visit compiles again */ }
}
