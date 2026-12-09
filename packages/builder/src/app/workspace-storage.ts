// The workspace saved in this browser. Writes merge this tab's edits into whatever another tab saved last.
import { emptyWorkspace, mergeWorkspace, STORAGE, validateSociety, withoutRetiredWorldAxes, type Society,
  type Workspace } from "@noopolis/model";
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

// Designs that still fail after dropping retired world presets move here, so leaving them out loses nothing.
const SET_ASIDE = STORAGE + ".set-aside";
const UNREADABLE = "Saved work in this browser could not be read, so Noopolis opened empty and will not save over it. " +
  "Export anything you make now to keep it.";

// A design opens as saved, or on the default world when it names a layout, skin or blueprint that was removed.
function openSociety(input: unknown): Society | null {
  try { return validateSociety(input); } catch { /* retry without retired world presets */ }
  try { return validateSociety(withoutRetiredWorldAxes(input)); } catch { return null; }
}

function setAside(designs: unknown[]): boolean {
  let kept: unknown[] = [];
  try { const saved: unknown = JSON.parse(readStorageItem(SET_ASIDE) ?? "[]"); if (Array.isArray(saved)) kept = saved; } catch { /* start over */ }
  return writeStorageItem(SET_ASIDE, JSON.stringify([...kept, ...designs]));
}

const designName = (design: unknown): string =>
  design && typeof design === "object" && "name" in design && typeof design.name === "string" ? design.name : "untitled";

// One design that no longer opens never hides the rest: it is left out and named, and the others open.
function parseWorkspace(): { data: LibraryWorkspace; rejected: unknown[] } {
  const raw = localStorage.getItem(STORAGE);
  if (!raw) return { data: libraryWorkspace(emptyWorkspace()), rejected: [] };
  const data: unknown = JSON.parse(raw);
  if (!data || typeof data !== "object") throw new Error(UNREADABLE);
  const saved: Partial<Record<keyof Workspace, unknown>> = data;
  if (saved.version !== 1 || !Array.isArray(saved.societies) || !Array.isArray(saved.favourites)) throw new Error(UNREADABLE);
  const societies: Society[] = [], rejected: unknown[] = [];
  for (const design of saved.societies) {
    const society = openSociety(design);
    if (society) societies.push(society);
    else rejected.push(design);
  }
  const libraries = saved.libraries ?? [], savedAgents = saved.savedAgents ?? [];
  if (!Array.isArray(libraries) || !Array.isArray(savedAgents)) throw Error(UNREADABLE);
  const active = typeof saved.active === "string" ? saved.active : null;
  return { rejected, data: libraryWorkspace(Object.assign(data, { version: 1 as const, societies,
    favourites: saved.favourites, libraries, savedAgents, toolBundles: Array.isArray(saved.toolBundles) ? saved.toolBundles : [], active })) };
}

export function readWorkspace(): LibraryWorkspace {
  return parseWorkspace().data;
}

const leftOutNotice = (names: string[]): string => !names.length ? "" : names.length === 1
  ? `The saved design "${names[0] ?? ""}" could not be opened, so it was left out. Your other designs are restored.`
  : `${names.length} saved designs could not be opened, so they were left out: ${names.join(", ")}. Your other designs are restored.`;

/** The saved workspace, a reason it could not be read (writes stay off so it is never overwritten) and a notice. */
export function openWorkspaceData(): { data: LibraryWorkspace; readError: string; notice: string } {
  try {
    const { data, rejected } = parseWorkspace();
    // Saved without them once moved aside, so the notice shows on this open only.
    if (rejected.length && setAside(rejected)) writeStorageItem(STORAGE, JSON.stringify(data));
    return { data, readError: "", notice: leftOutNotice(rejected.map(designName)) };
  } catch {
    return { data: libraryWorkspace(emptyWorkspace()), readError: UNREADABLE, notice: "" };
  }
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
