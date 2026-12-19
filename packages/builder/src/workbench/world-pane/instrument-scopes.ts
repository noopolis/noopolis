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

const sumSeries = (lists: readonly (readonly Reading[])[]): Reading[] => {
  const byTick = new Map<number, Reading>();
  for (const list of lists) {
    for (const r of list) {
      const have = byTick.get(r.tick);
      byTick.set(r.tick, have ? { ...have, value: have.value + r.value } : { ...r });
    }
  }
  return [...byTick.values()].sort((a, b) => a.tick - b.tick);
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
    visits: parts.reduce((n, p) => n + p.visits, 0),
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
