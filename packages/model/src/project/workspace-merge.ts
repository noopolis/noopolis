// Three-way merge of the browser workspace: apply just this tab's edits to the most recently saved one.
import type { Workspace } from "./model.ts";
import { mergeRoadChanges } from "./street-road-changes.ts";
import type { RoadChange } from "./schema.ts";

type Record_ = Record<string, unknown>;
interface Identified extends Record_ { id: string }

const equal = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b);
const record = (v: unknown): v is Record_ => v != null && typeof v === "object" && !Array.isArray(v);
const identified = (v: unknown): v is Identified[] => Array.isArray(v) && v.every((n) => record(n) && typeof n.id === "string");
const roadChanges = (v: unknown): v is RoadChange[] => Array.isArray(v);

function mergeValue(base: unknown, edited: unknown, latest: unknown, field?: string): unknown {
  if (equal(base, edited)) return latest;
  if (equal(base, latest) || equal(edited, latest)) return edited;
  if (field === "liveSession" && base === undefined && record(edited) && record(latest)) base = {};
  const oldChanges = base ?? [];
  if (field === "roadChanges" && roadChanges(oldChanges) && roadChanges(edited) && roadChanges(latest)) {
    const byBoundary = (changes: RoadChange[]): Record_ => Object.fromEntries(changes.map((c) => [JSON.stringify([c.tick, c.section]), c]));
    const merged = mergeValue(byBoundary(oldChanges), byBoundary(edited), byBoundary(latest));
    return mergeRoadChanges([], record(merged) ? Object.values(merged) : []);
  }
  if (identified(base) && identified(edited) && identified(latest)) {
    const oldById = new Map(base.map((n) => [n.id, n]));
    const newById = new Map(edited.map((n) => [n.id, n]));
    const remoteById = new Map(latest.map((n) => [n.id, n]));
    const ids = new Set([...latest, ...edited].map((n) => n.id));
    return [...ids]
      .filter((id) => !["societies", "libraries"].includes(field ?? "") || !oldById.has(id) || (newById.has(id) && remoteById.has(id)))
      .map((id) => mergeValue(oldById.get(id), newById.get(id), remoteById.get(id)))
      .filter((v) => v !== undefined);
  }
  if (record(base) && record(edited) && record(latest)) {
    const keys = new Set([...Object.keys(latest), ...Object.keys(edited), ...Object.keys(base)]);
    return Object.fromEntries(
      [...keys]
        .map((key) => [key, mergeValue(base[key], edited[key], latest[key], key)] as const)
        .filter(([, v]) => v !== undefined),
    );
  }
  return edited;
}

const isWorkspace = (v: unknown): v is Workspace => record(v) && Array.isArray(v.societies);

export function mergeWorkspace(base: Workspace, edited: Workspace, latest: Workspace): Workspace {
  const merged = mergeValue(base, edited, latest);
  const next = isWorkspace(merged) ? merged : edited;
  if (next.societies.some((p) => p.id === next.active)) return next;
  return { ...next, active: next.societies.at(-1)?.id || null };
}

// A folder the workspace was opened from: its key and the project read from it.
export interface FolderLink { key: string; society?: { id: string } | null }

export function withoutProject(data: Workspace, id: string, folder?: FolderLink | null): Workspace {
  const societies = data.societies.filter((p) => p.id !== id);
  const next: Workspace = { ...data, societies, active: data.active === id ? societies.at(-1)?.id || null : data.active };
  if (folder?.society?.id === id)
    next.dismissedFolders = { ...data.dismissedFolders, [folder.key]: id };
  return next;
}
