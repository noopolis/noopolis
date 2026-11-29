export function roadSections(navigation) {
  return [...new Set((navigation?.links || []).map(link => link[2]).filter(id => typeof id === "string"))].sort();
}

export function validRoadChange(change) {
  return Number.isSafeInteger(change?.tick) && change.tick >= 0 &&
    typeof change.section === "string" && change.section.length > 0 && typeof change.closed === "boolean" &&
    Object.keys(change).length === 3;
}

// A second edit at the same boundary replaces the first, even on a later pass through the day.
export function mergeRoadChanges(existing = [], edits = []) {
  const ticks = new Map();
  for (const change of [...existing, ...edits]) {
    if (!validRoadChange(change)) throw Error("A closure needs a tick, a street or walkway section and an open or closed state.");
    if (!ticks.has(change.tick)) ticks.set(change.tick, new Map());
    ticks.get(change.tick).set(change.section, change);
  }
  return [...ticks.values()].flatMap(sections => [...sections.values()]).sort((a, b) =>
    a.tick - b.tick || (a.section < b.section ? -1 : a.section > b.section ? 1 : 0));
}

export function installRoadChanges(world, session, changes) {
  if (!changes?.length) return false;
  const known = new Set(roadSections(world.navigation));
  const missing = new Set(), edits = [];
  for (const change of changes) {
    if (known.has(change.section)) edits.push(change);
    else missing.add(change.section);
  }
  if (missing.size) session.warnings.push("The current map has no street or walkway matching " + [...missing].join(", ") + ".");
  if (!edits.length) return false;
  world.navigation.changes = mergeRoadChanges(world.navigation.changes, edits);
  return true;
}
