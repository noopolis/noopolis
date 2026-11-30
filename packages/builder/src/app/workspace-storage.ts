// The workspace saved in this browser. Writes merge this tab's edits into whatever another tab saved last.
import { emptyWorkspace, mergeWorkspace, STORAGE, validateSociety, type Workspace } from "@noopolis/model";

export function readWorkspace(): Workspace {
  const raw = localStorage.getItem(STORAGE);
  if (!raw) return emptyWorkspace();
  const data: unknown = JSON.parse(raw);
  if (!data || typeof data !== "object") throw new Error("Could not read the saved workspace.");
  const saved: Partial<Record<keyof Workspace, unknown>> = data;
  if (saved.version !== 1 || !Array.isArray(saved.societies) || !Array.isArray(saved.favourites))
    throw new Error("Could not read the saved workspace.");
  const societies = saved.societies.map(validateSociety);
  const libraries = saved.libraries ?? [], savedAgents = saved.savedAgents ?? [];
  if (!Array.isArray(libraries) || !Array.isArray(savedAgents)) throw Error("Invalid saved library.");
  const active = typeof saved.active === "string" ? saved.active : null;
  return Object.assign(data, { version: 1 as const, societies, favourites: saved.favourites, libraries, savedAgents,
    toolBundles: Array.isArray(saved.toolBundles) ? saved.toolBundles : [], active });
}

export function openWorkspaceData(): { data: Workspace; readError: string } {
  try { return { data: readWorkspace(), readError: "" }; }
  catch { return { data: emptyWorkspace(), readError: "Saved workspace could not be opened. Export a design to keep this session." }; }
}

export interface WorkspaceStorage { read(): Workspace; write(edited: Workspace): Workspace }

export function workspaceStorage(initial: Workspace, onRemove: (id: string) => void): WorkspaceStorage {
  let previous = structuredClone(initial);
  function accept(next: Workspace): Workspace {
    const ids = new Set(next.societies.map((p) => p.id));
    for (const p of previous.societies) if (!ids.has(p.id)) onRemove(p.id);
    previous = structuredClone(next);
    return next;
  }
  return {
    read: () => accept(readWorkspace()),
    write(edited) {
      const next = mergeWorkspace(previous, edited, readWorkspace());
      localStorage.setItem(STORAGE, JSON.stringify(next));
      return accept(next);
    },
  };
}
