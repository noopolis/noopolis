/** Only the state a person carries from one decision to the next. No access
 * to the world, transport, file system or another person's private data. */
export interface Checkpoint {
  save(): string;
  load(saved: string): void;
}

type Collection = ReadonlyMap<unknown, unknown> | ReadonlySet<unknown> | unknown[];

export function checkpoint<T>(collections: Record<string, Collection>, get: () => T, set: (state: T) => void): Checkpoint {
  return {
    save() {
      const entries = Object.entries(collections).map(([name, values]) => [name, [...values]]);
      return JSON.stringify([get(), Object.fromEntries(entries)], (_, v) =>
        typeof v === "number" && !Number.isFinite(v) ? { clockLimit: v > 0 ? 1 : -1 } : v);
    },
    load(saved) {
      const [state, entries] = JSON.parse(saved, (key, v) =>
        typeof v==="string" && (key==="line" || key==="source" || key==="mealSource") && /^line-\d+$/.test(v) ? "before/"+v :
        v && typeof v === "object" && Object.keys(v).length === 1 && (v.clockLimit === 1 || v.clockLimit === -1) ? v.clockLimit * Infinity : v);
      for (const [name, values] of Object.entries(collections)) {
        const rows = entries[name];
        if (!Array.isArray(rows)) throw Error("Missing morning state for " + name);
        if (name==="delays") for (const pair of rows) pair[0]="before/"+pair[0];
        if (name==="used") for (let i=0;i<rows.length;i++) rows[i]="before/"+rows[i];
        if (Array.isArray(values)) values.splice(0, values.length, ...rows);
        else if (values instanceof Map) {
          values.clear();
          for (const [k,v] of rows) values.set(k, v);
        } else if (values instanceof Set) {
          values.clear();
          for (const v of rows) values.add(v);
        }
      }
      set(state);
    },
  };
}

export function sections(parts: Record<string, Checkpoint | undefined>): Checkpoint {
  const active = Object.entries(parts).filter((entry): entry is [string, Checkpoint] => !!entry[1]);
  return {
    save: () => JSON.stringify(Object.fromEntries(active.map(([name, c]) => [name, c.save()]))),
    load(value) {
      const data = JSON.parse(value);
      // A morning is sealed, so a part it lacks is newer than the morning and keeps its starting state.
      for (const [name, c] of active) if (data[name] !== undefined) c.load(data[name]);
    },
  };
}
