import type { Person, Society } from "@noopolis/model";
import { applyDailyRoutines, routineCandidates } from "./daily-routines.ts";
import { applyWorldActivities, type ActivityChoices } from "./world-activities.ts";
import { resizeWorldPopulation, sealWorldPopulation } from "./world-population.ts";
import { applyWorldTransport, type TransportPatch } from "./world-transport.ts";
import type { FacilityChoices, PopulationInfo } from "./world-types.ts";

// The totals typed into the world builder: whole numbers as text or numbers, absent when untouched.
export interface WorldTotals { houses?: unknown; agents?: unknown }

export function sizeWorldDraft(project: Society, totals: WorldTotals, info: PopulationInfo, facilities: FacilityChoices = {}): Society {
  const size: { houses?: number; agents?: number } = {};
  const fields = info.supportsHouses ? (["houses", "agents"] as const) : (["agents"] as const);
  for (const field of fields) {
    if (totals[field] === undefined) continue;
    const value = String(totals[field]).trim();
    if (!/^\d+$/.test(value) || !Number.isSafeInteger(Number(value)))
      throw Error("Enter a whole number of " + field + ".");
    size[field] = Number(value);
  }
  if (!Object.values(facilities).some(Boolean) && fields.every(key => size[key] === undefined || info[key] === size[key])) return project;
  return resizeWorldPopulation(project, { ...size, facilities, routines: false });
}

export function planWorldDraft(original: Society, populated: Society, transport: TransportPatch, fillExisting = false,
  activities: ActivityChoices = {}): Society {
  const configured = applyWorldTransport(populated, transport);
  if (!fillExisting && configured === original && !Object.keys(activities).length) return original;
  const previous = new Map(original.people.map(person => [person.id, person]));
  const movedOrNew = (person: Person) => {
    const old = previous.get(person.id);
    return !old || (!!old.trips?.length && !person.trips?.length && old.teamIds.join("/") !== person.teamIds.join("/"));
  };
  const candidates = routineCandidates(configured, fillExisting ? configured.people : configured.people.filter(movedOrNew));
  let draft = configured;
  if (candidates.length) {
    draft = structuredClone(configured);
    const ids = new Set(candidates.map(person => person.id));
    applyDailyRoutines(draft, draft.people.filter(person => ids.has(person.id)));
  }
  draft = applyWorldActivities(draft, activities, { newRoutineIds: candidates.map(person => person.id) });
  return sealWorldPopulation(draft, draft.people.map(person => person.id), populated);
}
