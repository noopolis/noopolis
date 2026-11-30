// The imported libraries and saved agents in the workspace: import from a link or file, refresh, remove,
// and resolve an entry's definition, fetching and caching it when the index only links to it.
import { agentDefinition, libraryUrl, readDefinition, readLibrary, uid, type LibraryDefinition, type LibraryIndex, type Person } from "@noopolis/model";
import type { LibraryWorkspace, SavedAgent, SavedLibrary } from "../../simulation/catalog/index.ts";

// Reads a JSON document over HTTP without credentials, with messages a person can act on.
async function fetchLibraryJson(url: string, signal?: AbortSignal): Promise<{ json: unknown; url: string }> {
  let response: Response;
  try {
    response = await fetch(url, { credentials: "omit", referrerPolicy: "no-referrer", cache: "no-cache", signal: signal ?? null });
  } catch (error) {
    if (error instanceof Error && error.name === "AbortError") throw error;
    throw Error("Could not read that link. Check the address and that its host allows browser access (CORS).");
  }
  if (!response.ok) throw Error("Could not read the JSON file (HTTP " + response.status + ").");
  let json: unknown;
  try { json = await response.json(); }
  catch (error) {
    if (error instanceof Error && error.name === "AbortError") throw error;
    throw Error("That link did not return a JSON file.");
  }
  return { json, url: response.url || url };
}

// The saved agent a form was opened on, to detect edits made elsewhere meanwhile.
export interface SavedEntry { id: string; definition?: unknown }

export interface LibraryStore {
  saveProfile(profile: Person, original: SavedEntry | null): string;
  fromUrl(input: string, signal?: AbortSignal, expected?: SavedLibrary): Promise<string>;
  fromFile(json: unknown): string;
  refresh(library: SavedLibrary, signal?: AbortSignal): Promise<string>;
  remove(id: string): void;
  resolve(ref: string, signal?: AbortSignal): Promise<LibraryDefinition>;
}

export function createLibraryStore(get: () => LibraryWorkspace, commit: (next: LibraryWorkspace) => void): LibraryStore {
  function replace(library: SavedLibrary): void {
    const data = get();
    const libraries = [...data.libraries.filter((item) => item.id !== library.id), library];
    commit({ ...data, libraries });
  }
  function save(index: LibraryIndex, url: string | null, expected?: SavedLibrary): string {
    const id = url || "file:" + index.id;
    const prior = get().libraries.find((item) => item.id === id);
    if (expected && prior?.revision !== expected.revision) throw Error("The library changed. Open it again.");
    replace({ id, key: prior?.key || uid("library"), url, name: index.name, entries: index.entries,
      revision: crypto.randomUUID() });
    return id;
  }
  async function fromUrl(input: string, signal?: AbortSignal, expected?: SavedLibrary): Promise<string> {
    const url = libraryUrl(input);
    const result = await fetchLibraryJson(url, signal);
    signal?.throwIfAborted();
    return save(readLibrary(result.json, result.url), url, expected);
  }
  return {
    saveProfile(profile, original) {
      const data = get();
      const current = original && data.savedAgents.find((item) => item.id === original.id);
      if (original && (!current || JSON.stringify(current.definition) !== JSON.stringify(original.definition)))
        throw Error("This agent changed in My library. Reopen it to edit the current version.");
      const definition = readDefinition("agent", agentDefinition(profile));
      if (!("agent" in definition)) throw Error("The definition does not match the listed kind (agent).");
      const item: SavedAgent = { ...current, id: current?.id || uid("profile"), kind: "agent",
        name: profile.name, description: profile.role, definition };
      const savedAgents = current ? data.savedAgents.map((a) => (a.id === item.id ? item : a)) : [...data.savedAgents, item];
      commit({ ...data, savedAgents });
      return item.id;
    },
    fromUrl,
    fromFile: (json) => save(readLibrary(json), null),
    async refresh(library, signal) {
      return fromUrl(library.url ?? "", signal, library);
    },
    remove(id) {
      const data = get();
      commit({ ...data, libraries: data.libraries.filter((library) => library.id !== id) });
    },
    async resolve(ref, signal) {
      const [key, id] = ref.split(":");
      const find = (): SavedLibrary | undefined => get().libraries.find((library) => library.key === key);
      const library = find();
      const entry = library?.entries.find((item) => item.id === id);
      if (!library || !entry) throw Error("This entry is no longer in your library.");
      const known = entry.definition || entry.cached;
      if (known) return structuredClone(known);
      if (!entry.url) throw Error("This entry is no longer in your library.");
      const { json } = await fetchLibraryJson(entry.url, signal);
      signal?.throwIfAborted();
      const definition = readDefinition(entry.kind, json);
      const latest = find();
      if (!latest || latest.revision !== library.revision) throw Error("The library changed. Select the entry again.");
      replace({ ...latest, entries: latest.entries.map((e) => (e.id === id ? { ...e, cached: definition } : e)) });
      return structuredClone(definition);
    },
  };
}
