// The workspace saved in this browser. Writes merge this tab's edits into whatever another tab saved last.
import { emptyWorkspace, mergeWorkspace, STORAGE, validateSociety, type Workspace } from "@noopolis/model";
import type { LibraryWorkspace, SavedAgent, SavedLibrary, Template } from "../simulation/catalog/index.ts";
import type { PreferenceStorage } from "../worlds/contract/index.ts";

// Safe wrappers around browser localStorage so callers work even when storage is blocked or unavailable.
export function readStorageItem(key: string): string | null {
  try {
    return globalThis.localStorage?.getItem(key) ?? null;
  } catch {
    return null;
  }
}

export function writeStorageItem(key: string, value: string): boolean {
  try {
    globalThis.localStorage?.setItem(key, value);
    return true;
  } catch {
    return false;
  }
}

export function removeStorageItem(key: string): boolean {
  try {
    globalThis.localStorage?.removeItem(key);
    return true;
  } catch {
    return false;
  }
}

export const browserPreferenceStorage: PreferenceStorage = {
  getItem(key) { return globalThis.localStorage.getItem(key); },
  setItem(key, value) { globalThis.localStorage.setItem(key, value); },
  removeItem(key) { globalThis.localStorage.removeItem(key); },
};

// The workspace with its Library fields typed. Only this app writes them, and readWorkspace checks they are lists.
function libraryWorkspace(workspace: Workspace): LibraryWorkspace {
  return {
    ...workspace,
    favourites: workspace.favourites as Template[],
    libraries: workspace.libraries as SavedLibrary[],
    savedAgents: workspace.savedAgents as SavedAgent[],
  };
}

export function readWorkspace(): LibraryWorkspace {
  const raw = localStorage.getItem(STORAGE);
  if (!raw) return libraryWorkspace(emptyWorkspace());
  const data: unknown = JSON.parse(raw);
  if (!data || typeof data !== "object") throw new Error("Could not read the saved workspace.");
  const saved: Partial<Record<keyof Workspace, unknown>> = data;
  if (saved.version !== 1 || !Array.isArray(saved.societies) || !Array.isArray(saved.favourites))
    throw new Error("Could not read the saved workspace.");
  const societies = saved.societies.map(validateSociety);
  const libraries = saved.libraries ?? [], savedAgents = saved.savedAgents ?? [];
  if (!Array.isArray(libraries) || !Array.isArray(savedAgents)) throw Error("Invalid saved library.");
  const active = typeof saved.active === "string" ? saved.active : null;
  return libraryWorkspace(Object.assign(data, { version: 1 as const, societies, favourites: saved.favourites, libraries, savedAgents,
    toolBundles: Array.isArray(saved.toolBundles) ? saved.toolBundles : [], active }));
}

export function openWorkspaceData(): { data: LibraryWorkspace; readError: string } {
  try { return { data: readWorkspace(), readError: "" }; }
  catch { return { data: libraryWorkspace(emptyWorkspace()), readError: "Saved workspace could not be opened. Export a design to keep this session." }; }
}

export interface WorkspaceStorage { read(): LibraryWorkspace; write(edited: Workspace): LibraryWorkspace }

export function workspaceStorage(initial: Workspace, onRemove: (id: string) => void): WorkspaceStorage {
  let previous = structuredClone(initial);
  function accept(next: LibraryWorkspace): LibraryWorkspace {
    const ids = new Set(next.societies.map((p) => p.id));
    for (const p of previous.societies) if (!ids.has(p.id)) onRemove(p.id);
    previous = structuredClone(next);
    return next;
  }
  return {
    read: () => accept(readWorkspace()),
    write(edited) {
      const next = libraryWorkspace(mergeWorkspace(previous, edited, readWorkspace()));
      localStorage.setItem(STORAGE, JSON.stringify(next));
      return accept(next);
    },
  };
}
