import { parseDocument } from "yaml";

// Explicit Simfiles own all routes. Appended actors can still start at real places
// without inferring a journey, moving existing residents or changing authored rules.
export function addPopulationPresence(project, world) {
  const generated = project.worldPopulation?.version === 1 && project.worldPopulation.agents;
  if (!generated) return;
  const teams = new Map(project.teams.map(team => [team.id, team]));
  const mapped = new Map();
  for (const [id, place] of Object.entries(world.places || {})) {
    mapped.set(id, id);
    const anchor = project.liveSession?.anchors?.[id]?.split("/")[0];
    if (anchor && !mapped.has(anchor)) mapped.set(anchor, id);
    if (place.label && !mapped.has(place.label.toLowerCase())) mapped.set(place.label.toLowerCase(), id);
  }
  const added = { places: {}, presence: {} };
  for (const person of project.people) {
    if (!Object.hasOwn(generated, person.id) || Object.hasOwn(world.presence || {}, person.id)) continue;
    const team = teams.get(person.teamIds[0]);
    let place;
    for (let parent = team; parent && !place; parent = teams.get(parent.parentId))
      place = mapped.get(parent.id) || mapped.get(parent.name.toLowerCase());
    if (!place) {
      place = team?.id || project.id;
      if (!Object.hasOwn(world.places || {}, place)) {
        const definition = { label: team?.name || project.name };
        added.places[place] = definition;
        (world.places ??= {})[place] = definition;
      }
    }
    (world.presence ??= {})[person.id] = place;
    added.presence[person.id] = place;
  }
  if (Object.keys(added.presence).length) return added;
}

// When these are the only additions to an authored file, keep its comments and YAML nodes.
export function sourceWithPopulation(source, additions) {
  const doc = parseDocument(source);
  for (const [section, entries] of Object.entries(additions)) {
    for (const [id, value] of Object.entries(entries)) doc.setIn([section, id], value);
  }
  return doc.toString({ lineWidth: 0 });
}
