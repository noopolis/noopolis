// A saved baseline is the original JSON design object. Authored changes or references
// keep an item in place when the user later asks for a smaller population.
const baseline = project => project.worldPopulation?.version === 1 ? project.worldPopulation : {};

// Project JSON may be pretty-printed or reordered by an external editor.
export function sameFields(a, b) {
  if (a === b) return true;
  if (!a || !b || typeof a !== "object" || typeof b !== "object" || Array.isArray(a) !== Array.isArray(b)) return false;
  const keys = Object.keys(a);
  return keys.length === Object.keys(b).length && keys.every(key => Object.hasOwn(b, key) && sameFields(a[key], b[key]));
}

export function authoredPopulation(project) {
  const records = baseline(project);
  const candidates = new Map();
  const fixed = [];
  for (const [list, saved] of [[project.teams, records.teams], [project.people, records.agents]]) {
    for (const node of list) {
      if (saved && Object.hasOwn(saved, node.id) && sameFields(node, saved[node.id])) candidates.set(node.id, node);
      else fixed.push(node);
    }
  }
  if (!candidates.size) return { mutable: candidates, records };

  const aliases = new Map();
  for (const [id, node] of candidates) {
    for (const name of [id, node.name.toLowerCase()]) {
      if (!aliases.has(name)) aliases.set(name, []);
      aliases.get(name).push(id);
    }
  }
  const escape = value => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const pattern = [...aliases.keys()].sort((a, b) => b.length - a.length).map(escape).join("|");
  const refs = new RegExp("(?<![a-z0-9_-])(?:" + pattern + ")(?![a-z0-9_-])", "gi");
  function inspect(value) {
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
    } else if (value && typeof value === "object") {
      for (const [key, child] of Object.entries(value)) {
        if (!Array.isArray(value)) inspect(key);
        inspect(child);
      }
    }
  }
  const { teams, people, worldPopulation, worldActivities, ...other } = project;
  inspect(other);
  // Dependencies of a newly protected resident, room or organization are protected too.
  for (const node of fixed) inspect(node);
  return { mutable: candidates, records };
}

export function sealWorldPopulation(project, agentIds, beforeProject) {
  const records = baseline(project);
  const ids = new Set(agentIds || []);
  if (!ids.size || !records.agents) return project;
  const prior = beforeProject && new Map(beforeProject.people.map(person => [person.id, person]));
  let agents;
  for (const person of project.people) {
    const original = Object.hasOwn(records.agents, person.id) && records.agents[person.id];
    if (!ids.has(person.id) || !original || sameFields(original, person)) continue;
    if (prior ? !sameFields(prior.get(person.id), original) : original.trips?.length || !person.trips?.length) continue;
    const { trips: ignored, ...withoutTrips } = person;
    const { trips, ...before } = original;
    if (!sameFields(before, withoutTrips)) continue;
    agents ??= { ...records.agents };
    agents[person.id] = structuredClone(person);
  }
  return agents ? { ...project, worldPopulation: { ...records, agents } } : project;
}

export function savePopulationRecords(project, previous, addedPeople, addedTeams, installed) {
  const keep = (nodes, records) => Object.fromEntries(nodes.filter(node => records && Object.hasOwn(records, node.id))
    .map(node => [node.id, records[node.id]]));
  const agents = keep(project.people, previous.agents), teams = keep(project.teams, previous.teams);
  for (const person of addedPeople) agents[person.id] = structuredClone(person);
  for (const group of addedTeams) teams[group.id] = structuredClone(group);
  const facilities = { ...previous.facilities, ...installed };
  if (!project.teams.some(team => team.id === facilities.school)) delete facilities.school;
  if (!project.outdoorPlaces?.some(place => place.id === facilities.park)) delete facilities.park;
  for (const key of ["mall", "restaurant"]) if (!project.teams.some(team => team.id === facilities[key])) delete facilities[key];
  const hasFacilities = Object.keys(facilities).length > 0;
  if (Object.keys(agents).length || Object.keys(teams).length || hasFacilities)
    project.worldPopulation = { version: 1, agents, teams, ...(hasFacilities && { facilities }) };
  else delete project.worldPopulation;
}
