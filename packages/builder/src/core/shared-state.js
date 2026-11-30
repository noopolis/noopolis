import { emptyWorkspace, mergeRoadChanges, STORAGE, validateSociety } from "@noopolis/model";

// Apply just this tab's edits to the most recently saved workspace.
const equal = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const record = (v) => v != null && typeof v === "object" && !Array.isArray(v);
const identified = (v) => Array.isArray(v) && v.every((n) => record(n) && typeof n.id === "string");

export function openWorkspaceData() {
  try { return { data: readWorkspace(), readError: "" }; }
  catch { return { data: emptyWorkspace(), readError: "Saved workspace could not be opened. Export a design to keep this session." }; }
}

function mergeValue(base, edited, latest, field) {
  if (equal(base, edited)) return latest;
  if (equal(base, latest) || equal(edited, latest)) return edited;
  if (field === "liveSession" && base === undefined && record(edited) && record(latest)) base = {};
  if (field === "roadChanges" && [base ?? [], edited, latest].every(Array.isArray)) {
    const byBoundary = changes => Object.fromEntries(changes.map(c => [JSON.stringify([c.tick, c.section]), c]));
    const merged = mergeValue(byBoundary(base ?? []), byBoundary(edited), byBoundary(latest));
    return mergeRoadChanges([], Object.values(merged));
  }
  if ([base, edited, latest].every(identified)) {
    const oldById = new Map(base.map((n) => [n.id, n]));
    const newById = new Map(edited.map((n) => [n.id, n]));
    const remoteById = new Map(latest.map((n) => [n.id, n]));
    const ids = new Set([...latest, ...edited].map((n) => n.id));
    return [...ids]
      .filter((id) => !["societies", "libraries"].includes(field) || !oldById.has(id) || (newById.has(id) && remoteById.has(id)))
      .map((id) => mergeValue(oldById.get(id), newById.get(id), remoteById.get(id)))
      .filter((v) => v !== undefined);
  }
  if ([base, edited, latest].every(record)) {
    const keys = new Set([...Object.keys(latest), ...Object.keys(edited), ...Object.keys(base)]);
    return Object.fromEntries(
      [...keys]
        .map((key) => [key, mergeValue(base[key], edited[key], latest[key], key)])
        .filter(([, v]) => v !== undefined),
    );
  }
  return edited;
}

export function mergeWorkspace(base, edited, latest) {
  const next = mergeValue(base, edited, latest);
  if (next.societies.some((p) => p.id === next.active)) return next;
  return { ...next, active: next.societies.at(-1)?.id || null };
}

export function withoutProject(data, id, folder) {
  const societies = data.societies.filter((p) => p.id !== id);
  const next = { ...data, societies, active: data.active === id ? societies.at(-1)?.id || null : data.active };
  if (folder?.society?.id === id)
    next.dismissedFolders = { ...data.dismissedFolders, [folder.key]: id };
  return next;
}

export function workspaceStorage(initial, onRemove) {
  let previous = structuredClone(initial);
  function accept(next) {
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

export function readWorkspace() {
  const raw = localStorage.getItem(STORAGE);
  if (raw) {
    const data = JSON.parse(raw);
    if (
      data.version !== 1 ||
      !Array.isArray(data.societies) ||
      !Array.isArray(data.favourites)
    )
      throw new Error("Could not read the saved workspace.");
    data.societies.forEach(validateSociety);
    data.toolBundles ||= [];
    data.libraries ??= [];
    data.savedAgents ??= [];
    if (!Array.isArray(data.libraries) || !Array.isArray(data.savedAgents)) throw Error("Invalid saved library.");
    return data;
  }
  return emptyWorkspace();
}
