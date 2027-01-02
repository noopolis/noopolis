// What the people of a saved run lived, step by step: what each saw and a mark of what they did. A reopened run lives it
// again, so everybody remembers their own day. Rows sit with the run's other notes and go when the run is forgotten.
import { sessionDisk } from "./session-disk.ts";

const STORE = "mindFeed", NAME = "lived", CHUNK = 2000;

export interface LivedStore<Head, Row> {
  head(): Promise<Head | undefined>;
  /** Drops what was lived before and starts again with `head`. */
  begin(head: Head): Promise<void>;
  /** The rows before step `until`, in order. */
  rows(until: number): AsyncIterable<[tick: number, row: Row]>;
  put(tick: number, row: Row): Promise<void>;
  /** Drops step `from` and everything after it. */
  cut(from: number): Promise<void>;
}

const settled = (tx: IDBTransaction): Promise<void> => new Promise((resolve, reject) => {
  tx.oncomplete = () => resolve();
  tx.onerror = tx.onabort = () => reject(tx.error);
});

export function livedStore<Head, Row>(project: string): LivedStore<Head, Row> {
  const head = [project, NAME, "head"];
  return {
    async head() {
      const db = await sessionDisk();
      if (!db) return;
      const tx = db.transaction(STORE), read = tx.objectStore(STORE).get(head);
      await settled(tx);
      return read.result as Head | undefined;
    },
    async begin(next) {
      const db = await sessionDisk();
      if (!db) return;
      const tx = db.transaction(STORE, "readwrite"), store = tx.objectStore(STORE);
      store.delete(IDBKeyRange.bound([project, NAME], [project, NAME, []]));
      store.put(next, head);
      await settled(tx);
    },
    async *rows(until) {
      const db = await sessionDisk();
      for (let after = -1; db && after < until - 1;) {
        const tx = db.transaction(STORE), store = tx.objectStore(STORE);
        const range = IDBKeyRange.bound([project, NAME, after], [project, NAME, until], true, true);
        const keys = store.getAllKeys(range, CHUNK), rows = store.getAll(range, CHUNK);
        await settled(tx);
        for (const [index, key] of keys.result.entries()) {
          after = (key as [string, string, number])[2];
          yield [after, rows.result[index] as Row];
        }
        if (keys.result.length < CHUNK) return;
      }
    },
    async put(tick, row) {
      const db = await sessionDisk();
      if (!db) return;
      const tx = db.transaction(STORE, "readwrite");
      tx.objectStore(STORE).put(row, [project, NAME, tick]);
      await settled(tx);
    },
    async cut(from) {
      const db = await sessionDisk();
      if (!db) return;
      const tx = db.transaction(STORE, "readwrite");
      tx.objectStore(STORE).delete(IDBKeyRange.bound([project, NAME, from], [project, NAME, Infinity]));
      await settled(tx);
    },
  };
}
