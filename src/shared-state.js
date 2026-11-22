// Apply just this tab's edits to the most recently saved workspace.
const equal = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const record = (v) => v != null && typeof v === "object" && !Array.isArray(v);
const identified = (v) => Array.isArray(v) && v.every((n) => record(n) && typeof n.id === "string");
export function mergeWorkspace(base, edited, latest) {
  if (equal(base, edited)) return latest;
  if (equal(base, latest) || equal(edited, latest)) return edited;
  if ([base, edited, latest].every(identified)) {
    const oldById = new Map(base.map((n) => [n.id, n]));
    const newById = new Map(edited.map((n) => [n.id, n]));
    const remoteById = new Map(latest.map((n) => [n.id, n]));
    const ids = new Set([...latest, ...edited].map((n) => n.id));
    return [...ids]
      .map((id) => mergeWorkspace(oldById.get(id), newById.get(id), remoteById.get(id)))
      .filter((v) => v !== undefined);
  }
  if ([base, edited, latest].every(record)) {
    const keys = new Set([...Object.keys(latest), ...Object.keys(edited), ...Object.keys(base)]);
    return Object.fromEntries(
      [...keys]
        .map((key) => [key, mergeWorkspace(base[key], edited[key], latest[key])])
        .filter(([, v]) => v !== undefined),
    );
  }
  return edited;
}
