import { agentDefinition, fetchLibraryJson, libraryUrl, readDefinition, readLibrary } from "./library-format.js";
import { uid } from "../core/index.js";

export const entryRef = (library, entry) => library.key + ":" + entry.id;

export function createLibraryStore(get, commit) {
  function replace(library) {
    const data = get();
    const libraries = [...data.libraries.filter((item) => item.id !== library.id), library];
    commit({ ...data, libraries });
  }
  function save(index, url, expected) {
    const id = url || "file:" + index.id;
    const prior = get().libraries.find((item) => item.id === id);
    if (expected && prior?.revision !== expected.revision) throw Error("The library changed. Open it again.");
    replace({ id, key: prior?.key || uid("library"), url, name: index.name, entries: index.entries,
      revision: crypto.randomUUID() });
    return id;
  }
  async function fromUrl(input, signal, expected) {
    const url = libraryUrl(input);
    const result = await fetchLibraryJson(url, signal);
    signal?.throwIfAborted();
    return save(readLibrary(result.json, result.url), url, expected);
  }
  return {
    saveProfile(profile, original) {
      const data = get();
      const current = original && data.savedAgents.find(item => item.id === original.id);
      if (original && (!current || JSON.stringify(current.definition) !== JSON.stringify(original.definition)))
        throw Error("This agent changed in My library. Reopen it to edit the current version.");
      const definition = readDefinition("agent", agentDefinition(profile));
      const item = { ...current, id: current?.id || uid("profile"), kind: "agent",
        name: profile.name, description: profile.role, definition };
      const savedAgents = current ? data.savedAgents.map(a => a.id === item.id ? item : a) : [...data.savedAgents, item];
      commit({ ...data, savedAgents });
      return item.id;
    },
    fromUrl,
    fromFile: (json) => save(readLibrary(json), null),
    refresh(library, signal) { return fromUrl(library.url, signal, library); },
    remove(id) {
      const data = get();
      commit({ ...data, libraries: data.libraries.filter((library) => library.id !== id) });
    },
    async resolve(ref, signal) {
      const [key, id] = ref.split(":");
      const find = () => get().libraries.find((library) => library.key === key);
      const library = find();
      const entry = library?.entries.find((item) => item.id === id);
      if (!entry) throw Error("This entry is no longer in your library.");
      if (entry.definition || entry.cached) return structuredClone(entry.definition || entry.cached);
      const { json } = await fetchLibraryJson(entry.url, signal);
      signal?.throwIfAborted();
      const definition = readDefinition(entry.kind, json);
      const latest = find();
      if (latest?.revision !== library.revision) throw Error("The library changed. Select the entry again.");
      replace({ ...latest, entries: latest.entries.map((e) => e.id === id ? { ...e, cached: definition } : e) });
      return structuredClone(definition);
    },
  };
}
