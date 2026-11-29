import { applyDailyRoutines, routineCandidates } from "./daily-routines.js";
import { applyWorldActivities } from "./world-activities.js";
import { resizeWorldPopulation, sealWorldPopulation } from "./world-population.js";
import { applyWorldTransport } from "./world-transport.js";

export function sizeWorldDraft(project, totals, info, facilities = {}) {
  const size = {};
  for (const field of info.supportsHouses ? ["houses", "agents"] : ["agents"]) {
    if (totals[field] === undefined) continue;
    const value = String(totals[field]).trim();
    if (!/^\d+$/.test(value) || !Number.isSafeInteger(Number(value)))
      throw Error("Enter a whole number of " + field + ".");
    size[field] = Number(value);
  }
  if (!Object.values(facilities).some(Boolean) && Object.entries(size).every(([key, value]) => info[key] === value)) return project;
  return resizeWorldPopulation(project, { ...size, facilities, routines: false });
}

export function planWorldDraft(original, populated, transport, fillExisting = false, activities = {}) {
  const configured = applyWorldTransport(populated, transport);
  if (!fillExisting && configured === original && !Object.keys(activities).length) return original;
  const previous = new Map(original.people.map(person => [person.id, person]));
  const movedOrNew = person => {
    const old = previous.get(person.id);
    return !old || (old.trips?.length && !person.trips?.length && old.teamIds.join("/") !== person.teamIds.join("/"));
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
