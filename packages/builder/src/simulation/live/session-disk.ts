// The live run belongs to its project. Frames use compound keys so another project's history is never scanned.
let opened: Promise<IDBDatabase | null> | undefined;
export function sessionDisk(): Promise<IDBDatabase | null> {
  if (!opened) opened = new Promise<IDBDatabase | null>((resolve, reject) => {
    if (typeof indexedDB === "undefined") return resolve(null);
    const request = indexedDB.open("noopolis-saved-runs", 1);
    request.onupgradeneeded = () => {
      for (const name of ["lines", "frames", "checkpoint", "profiles", "holdings", "mindFeed"]) request.result.createObjectStore(name);
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  return opened;
}
export async function savedRunValue<T>(store: string, key: IDBValidKey): Promise<T | undefined> {
  const db = await sessionDisk();
  if (!db) return;
  return new Promise((resolve, reject) => {
    const read = db.transaction(store).objectStore(store).get(key);
    read.onsuccess = () => resolve(read.result as T | undefined);
    read.onerror = () => reject(read.error);
  });
}
export async function putRunValue<T>(store: string, key: IDBValidKey, value: T): Promise<void> {
  const db = await sessionDisk();
  if (!db) return;
  return new Promise((resolve, reject) => {
    const tx = db.transaction(store, "readwrite");
    tx.objectStore(store).put(value, key);
    tx.oncomplete = () => resolve();
    tx.onerror = tx.onabort = () => reject(tx.error);
  });
}
export async function forgetRun(project: string): Promise<void> {
  const db = await sessionDisk();
  if (!db) return;
  const stores = Array.from(db.objectStoreNames), tx = db.transaction(stores, "readwrite");
  for (const name of stores) {
    const store = tx.objectStore(name);
    store.delete(project);
    store.delete(IDBKeyRange.bound([project], [project, []]));
  }
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onabort = () => reject(tx.error);
  });
}
