import type { Person, Society, Team } from "@noopolis/model";
import { isRecord, type AuthoredPopulation, type PopulationRecords } from "./world-types.ts";

// A saved baseline is the original JSON design object. Authored changes or references
// keep an item in place when the user later asks for a smaller population.
function baseline(project: Society): PopulationRecords {
  const saved = project.worldPopulation;
  if (!isRecord(saved) || saved.version !== 1) return {};
  const { agents, teams, facilities, ...rest } = saved;
  return { ...rest, version: 1, ...(isRecord(agents) && { agents }), ...(isRecord(teams) && { teams }),
    ...(isRecord(facilities) && { facilities }) };
}

const isObject = (value: unknown): value is Record<string, unknown> => !!value && typeof value === "object";
// A copy of an object without the named fields.
const omit = (value: object, keys: string[]) => Object.fromEntries(Object.entries(value).filter(([key]) => !keys.includes(key)));

// Project JSON may be pretty-printed or reordered by an external editor.
export function sameFields(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (!isObject(a) || !isObject(b) || Array.isArray(a) !== Array.isArray(b)) return false;
  const keys = Object.keys(a);
  return keys.length === Object.keys(b).length && keys.every(key => Object.hasOwn(b, key) && sameFields(a[key], b[key]));
}

export function authoredPopulation(project: Society): AuthoredPopulation {
  const records = baseline(project);
  const candidates = new Map<string, Team | Person>();
  const fixed: (Team | Person)[] = [];
  const lists: [(Team | Person)[], Record<string, unknown> | undefined][] = [[project.teams, records.teams], [project.people, records.agents]];
  for (const [list, saved] of lists) {
    for (const node of list) {
      if (saved && Object.hasOwn(saved, node.id) && sameFields(node, saved[node.id])) candidates.set(node.id, node);
      else fixed.push(node);
    }
  }
  if (!candidates.size) return { mutable: candidates, records };

  const aliases = new Map<string, string[]>();
  for (const [id, node] of candidates) {
    for (const name of [id, node.name.toLowerCase()]) {
      const ids = aliases.get(name) ?? [];
      ids.push(id);
      aliases.set(name, ids);
    }
  }
  const escape = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const pattern = [...aliases.keys()].sort((a, b) => b.length - a.length).map(escape).join("|");
  const refs = new RegExp("(?<![a-z0-9_-])(?:" + pattern + ")(?![a-z0-9_-])", "gi");
  function inspect(value: unknown): void {
    if (typeof value === "string") {
      for (const match of value.matchAll(refs)) {
        for (const id of aliases.get(match[0].toLowerCase()) || []) {
          const node = candidates.get(id);
          if (node) {
            candidates.delete(id);
            fixed.push(node);
          }
        }
      }
    } else if (isObject(value)) {
      for (const [key, child] of Object.entries(value)) {
        if (!Array.isArray(value)) inspect(key);
        inspect(child);
      }
    }
  }
  inspect(omit(project, ["teams", "people", "worldPopulation", "worldActivities"]));
  // Dependencies of a newly protected resident, room or organization are protected too.
  for (const node of fixed) inspect(node);
  return { mutable: candidates, records };
}

export function sealWorldPopulation(project: Society, agentIds: readonly string[] | undefined, beforeProject?: Society): Society {
  const records = baseline(project);
  const ids = new Set(agentIds || []);
  const saved = records.agents;
  if (!ids.size || !saved) return project;
  const prior = beforeProject && new Map(beforeProject.people.map(person => [person.id, person]));
  let agents: Record<string, unknown> | undefined;
  for (const person of project.people) {
    const original = Object.hasOwn(saved, person.id) ? saved[person.id] : undefined;
    if (!ids.has(person.id) || !isObject(original) || sameFields(original, person)) continue;
    const savedTrips = original.trips;
    if (prior ? !sameFields(prior.get(person.id), original) : (Array.isArray(savedTrips) && savedTrips.length) || !person.trips?.length) continue;
    if (!sameFields(omit(original, ["trips"]), omit(person, ["trips"]))) continue;
    agents ??= { ...saved };
    agents[person.id] = structuredClone(person);
  }
  return agents ? { ...project, worldPopulation: { ...records, agents } } : project;
}

export function savePopulationRecords(project: Society, previous: PopulationRecords, addedPeople: Person[], addedTeams: Team[],
  installed: Record<string, string>): void {
  const keep = (nodes: { id: string }[], records: Record<string, unknown> | undefined): Record<string, unknown> =>
    Object.fromEntries(nodes.filter(node => records && Object.hasOwn(records, node.id)).map(node => [node.id, records?.[node.id]]));
  const agents = keep(project.people, previous.agents), teams = keep(project.teams, previous.teams);
  for (const person of addedPeople) agents[person.id] = structuredClone(person);
  for (const group of addedTeams) teams[group.id] = structuredClone(group);
  const facilities: Record<string, unknown> = { ...previous.facilities, ...installed };
  if (!project.teams.some(team => team.id === facilities.school)) delete facilities.school;
  if (!project.outdoorPlaces?.some(place => place.id === facilities.park)) delete facilities.park;
  for (const key of ["mall", "restaurant", "cafe", "cinema", "gym", "clinic", "grocery"])
    if (!project.teams.some(team => team.id === facilities[key])) delete facilities[key];
  const hasFacilities = Object.keys(facilities).length > 0;
  if (Object.keys(agents).length || Object.keys(teams).length || hasFacilities)
    project.worldPopulation = { version: 1, agents, teams, ...(hasFacilities && { facilities }) };
  else delete project.worldPopulation;
}
