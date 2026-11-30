import type { RoadChange } from "./schema.ts";
import type { SimNavigation, SimWorld } from "./simfile.ts";

export function roadSections(navigation: SimNavigation | undefined): string[] {
  return [...new Set((navigation?.links || []).map(link => link[2]).filter((id): id is string => typeof id === "string"))].sort();
}

export function validRoadChange(change: Partial<RoadChange> | null | undefined): change is RoadChange {
  return Number.isSafeInteger(change?.tick) && Number(change?.tick) >= 0 &&
    typeof change?.section === "string" && change.section.length > 0 && typeof change.closed === "boolean" &&
    Object.keys(change).length === 3;
}

// A second edit at the same boundary replaces the first, even on a later pass through the day.
export function mergeRoadChanges(existing: unknown[] = [], edits: unknown[] = []): RoadChange[] {
  const ticks = new Map<number, Map<string, RoadChange>>();
  for (const change of [...existing, ...edits] as Partial<RoadChange>[]) {
    if (!validRoadChange(change)) throw Error("A closure needs a tick, a street or walkway section and an open or closed state.");
    const sections = ticks.get(change.tick) ?? new Map<string, RoadChange>();
    ticks.set(change.tick, sections);
    sections.set(change.section, change);
  }
  return [...ticks.values()].flatMap(sections => [...sections.values()]).sort((a, b) =>
    a.tick - b.tick || (a.section < b.section ? -1 : a.section > b.section ? 1 : 0));
}

export function installRoadChanges(world: SimWorld, session: { warnings: string[] }, changes: RoadChange[] | undefined): boolean {
  if (!changes?.length) return false;
  const known = new Set(roadSections(world.navigation));
  const missing = new Set<string>(), edits: RoadChange[] = [];
  for (const change of changes) {
    if (known.has(change.section)) edits.push(change);
    else missing.add(change.section);
  }
  if (missing.size) session.warnings.push("The current map has no street or walkway matching " + [...missing].join(", ") + ".");
  if (!edits.length) return false;
  const navigation = world.navigation as SimNavigation;
  navigation.changes = mergeRoadChanges(navigation.changes, edits);
  return true;
}
