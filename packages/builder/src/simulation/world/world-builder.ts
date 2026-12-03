import type { Person, Society } from "@noopolis/model";
import { applyDailyRoutines, routineCandidates } from "./daily-routines.ts";
import { applyWorldActivities, type ActivityChoices } from "./world-activities.ts";
import { resizeWorldPopulation, sealWorldPopulation } from "./world-population.ts";
import { applyWorldTransport, type TransportPatch } from "./world-transport.ts";
import type { FacilityChoices, PopulationInfo } from "./world-types.ts";
import { plottedLandGrounded, streetContext, transitCapacity } from "../../worlds/contract/index.ts";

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

export interface ExpandedStreetLayout {
  houses: number;
  agents: number;
  maxBuses: number;
}

// Expands the street layout by adding houses and residents until the street grid has enough
// bus bays and stops for targetBuses, returning null when the project size ceiling is reached
// or when the city has no grounded plotted land to expand onto.
export function expandStreetLayoutForBuses(
  project: Society,
  info: PopulationInfo,
  current: { houses: number; agents: number },
  targetBuses: number,
  facilities: FacilityChoices = {},
): ExpandedStreetLayout | null {
  if (!info.supportsHouses || targetBuses <= 0) return null;
  const baseStreets = streetContext(project)();
  if (!baseStreets || !plottedLandGrounded(baseStreets.city)) return null;
  const maxAdd = Math.min(info.maxHouses - current.houses, info.maxAgents - current.agents);
  if (maxAdd <= 0) return null;
  const probe = (add: number): number => {
    const draft = sizeWorldDraft(
      project,
      { houses: current.houses + add, agents: current.agents + add },
      info,
      facilities,
    );
    const streets = streetContext(draft)();
    if (!streets || !plottedLandGrounded(streets.city)) return 0;
    return transitCapacity(draft, streets).maxBuses;
  };
  let lo = 0;
  let hi = 0;
  let step = 16;
  let hitMax = 0;
  while (hi < maxAdd) {
    hi = Math.min(maxAdd, hi + step);
    const maxBuses = probe(hi);
    if (maxBuses >= targetBuses) {
      hitMax = maxBuses;
      break;
    }
    lo = hi;
    step = Math.min(step * 2, 128);
  }
  if (hitMax < targetBuses) return null;
  let best = hi;
  let bestMax = hitMax;
  while (best - lo > 8) {
    const mid = Math.floor((lo + best) / 2);
    const maxBuses = probe(mid);
    if (maxBuses >= targetBuses) {
      best = mid;
      bestMax = maxBuses;
    } else {
      lo = mid;
    }
  }
  return { houses: current.houses + best, agents: current.agents + best, maxBuses: bestMax };
}
