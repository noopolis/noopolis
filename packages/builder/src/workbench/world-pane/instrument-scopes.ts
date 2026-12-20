// Where an instrument reads: one place, one district of the city, or the whole city. All three sum readings the live
// frames already give per place, so no new data or contract is involved.
import type { Society } from "@noopolis/model";
import type { PlaceReadings, PlaceReadingStore, Reading } from "./instrument-readings.ts";

export interface Scope { value: string; label: string; ids: string[]; kind: "city" | "district" | "place" }

export const CITY_SCOPE = "scope:city";
const DISTRICT = "district:";

/** Every scope the project offers: the whole city, each district that places name, then each place. */
export function scopesOf(project: Society): Scope[] {
  const places = project.teams.filter((team) => team.id !== project.rootGroupId);
  const names = new Map(project.teams.map((team) => [team.id, team.name]));
  const byDistrict = new Map<string, string[]>();
  for (const team of places) {
    if (team.cityDistrict && team.cityDistrict !== team.id) byDistrict.set(team.cityDistrict, [...(byDistrict.get(team.cityDistrict) ?? []), team.id]);
  }
  const districts = [...byDistrict.entries()]
    .filter(([, ids]) => ids.length > 1)
    .map(([id, ids]): Scope => ({ value: DISTRICT + id, label: names.get(id) ?? id, ids, kind: "district" }));
  return [
    { value: CITY_SCOPE, label: `Across ${project.name}`, ids: places.map((t) => t.id), kind: "city" },
    ...districts,
    ...places.map((t): Scope => ({ value: t.id, label: t.name, ids: [t.id], kind: "place" })),
  ];
}

/** The scopes a saved choice still names, in order; an unknown value is dropped. */
export function resolveScopes(project: Society, values: readonly string[]): Scope[] {
  const all = scopesOf(project);
  return values.flatMap((value) => all.find((scope) => scope.value === value) ?? []);
}

const union = (sets: readonly ReadonlySet<string>[]): Set<string> => new Set(sets.flatMap((set) => [...set]));

const sumSeries = (lists: readonly (readonly Reading[])[]): Reading[] => {
  const byTick = new Map<number, Reading>();
  for (const list of lists) {
    for (const r of list) {
      const have = byTick.get(r.tick);
      byTick.set(r.tick, have ? { ...have, value: have.value + r.value, ...(r.weight !== undefined && { weight: (have.weight ?? 0) + r.weight }) } : { ...r });
    }
  }
  return [...byTick.values()].sort((a, b) => a.tick - b.tick);
};

// Averages (mood, health) combine by the people each place averaged over, so a crowded place counts for more than an empty one.
const averageSeries = (lists: readonly (readonly Reading[])[]): Reading[] => {
  const byTick = new Map<number, { time: string; total: number; weight: number }>();
  for (const list of lists) {
    for (const r of list) {
      const w = r.weight ?? 1;
      const have = byTick.get(r.tick) ?? { time: r.time, total: 0, weight: 0 };
      byTick.set(r.tick, { time: have.time, total: have.total + r.value * w, weight: have.weight + w });
    }
  }
  return [...byTick.entries()].sort(([a], [b]) => a - b).map(([tick, v]) => ({ tick, time: v.time, value: v.total / v.weight, weight: v.weight }));
};

/** The readings of a scope: one place's own, or the places' series added tick by tick. Undefined until a frame has been seen. */
export function scopeReadings(store: PlaceReadingStore, scope: Scope): PlaceReadings | undefined {
  const parts = scope.ids.flatMap((id) => store.of(id) ?? []);
  if (parts.length === 0) return undefined;
  if (scope.ids.length === 1) return parts[0];
  const people = new Set<string>();
  for (const part of parts) for (const id of part.people) people.add(id);
  return {
    queue: sumSeries(parts.map((p) => p.queue)),
    visitSeries: sumSeries(parts.map((p) => p.visitSeries)),
    mood: averageSeries(parts.map((p) => p.mood)),
    health: averageSeries(parts.map((p) => p.health)),
    visits: parts.reduce((n, p) => n + p.visits, 0),
    low: { 30: sumSeries(parts.map((p) => p.low[30])), 44: sumSeries(parts.map((p) => p.low[44])), 60: sumSeries(parts.map((p) => p.low[60])) },
    lowPeople: { 30: union(parts.map((p) => p.lowPeople[30])), 44: union(parts.map((p) => p.lowPeople[44])), 60: union(parts.map((p) => p.lowPeople[60])) },
    sampled: union(parts.map((p) => p.sampled)),
    hidden: parts.reduce((n, p) => n + p.hidden, 0),
    people,
  };
}

export type ScopeArt = "bank" | "hall" | "home";

/**
 * A real picture of the place, only where the local picture shows that kind of place: the bank and the city hall by what the
 * place is, the De Vries house by name. Every other scope has no picture and the row keeps its icon.
 */
export function scopeArt(project: Society, scope: Scope | undefined): ScopeArt | undefined {
  if (!scope || scope.kind !== "place") return undefined;
  const team = project.teams.find((t) => t.id === scope.ids[0]);
  if (!team) return undefined;
  if (team.buildingUse === "bank") return "bank";
  if (team.buildingUse === "city-hall") return "hall";
  return /de vries/i.test(team.name) ? "home" : undefined;
}
