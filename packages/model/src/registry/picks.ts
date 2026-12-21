// Our picks: the registry entries the home page and the New simulation picker show first, each with one plain line.
import { entryRef, type RegistryEntry } from "./entries.ts";

/** One pick: the entry it opens (its reference and Library template id), its name and its line. */
export interface RegistryPick {
  readonly ref: string;
  readonly id: string;
  readonly name: string;
  readonly line: string;
}

/** The Library template id of a project entry: what starts it and names its committed cover. */
export function entryTemplateId(entry: RegistryEntry): string | undefined {
  if (entry.kind === "society") return "society-" + entry.slug;
  if (entry.kind === "organization") return (entry.world ? "society-" : "preset-") + entry.slug;
  if (entry.kind === "team") return "preset-" + entry.slug;
  return undefined;
}

/** The picked entries, first pick first. */
export function registryPicks(entries: readonly RegistryEntry[]): RegistryPick[] {
  const picked: [order: number, pick: RegistryPick][] = [];
  for (const entry of entries) {
    const id = entryTemplateId(entry);
    if ((entry.kind === "society" || entry.kind === "organization") && entry.pick && id)
      picked.push([entry.pick.order, { ref: entryRef(entry), id, name: entry.name, line: entry.pick.line }]);
  }
  return picked.sort((a, b) => a[0] - b[0]).map(([, pick]) => pick);
}
