// Residents a mind steers (an LLM or custom code body in a profile run): Simfile agents that move only by their own
// `affordance:go` acts, with no scripted trips. Mechanical bodies keep the routine the world already runs.
import { tripSites, worldUnitsPerMeter, type Society } from "@noopolis/model";
import type { LiveWorld } from "./live-routines.ts";

const STEERED_ACCESS = "mind-steered";

/** The project with its steered residents' trips taken out: each starts at home and waits for its mind. */
export function withoutSteeredTrips(project: Society): Society {
  const steered = new Set(project.liveSession?.agents);
  if (!steered.size) return project;
  return { ...project, people: project.people.map((person) => steered.has(person.id) ? { ...person, trips: [] } : person) };
}

/**
 * Declares the steered residents as agents granted `affordance:go`, walking at a person's pace (1.34 m/s) along the
 * network to any place, and every place they may walk to.
 */
export function installSteeredAgents(project: Society, world: LiveWorld, residentScale = 1): boolean {
  const people = new Set(project.people.map((person) => person.id));
  const steered = (project.liveSession?.agents ?? []).filter((id) => people.has(id));
  if (!steered.length) return false;
  world.access = { ...world.access, [STEERED_ACCESS]: { senses: ["sense:here"], affordances: ["affordance:go"] } };
  world.actors ??= {};
  const walkSpeed = Math.min(3, Math.max(0.3, Math.round(1.34 * worldUnitsPerMeter(residentScale) * 1000) / 1000));
  for (const id of steered) world.actors[id] = { ...world.actors[id], policy: "agent", access: STEERED_ACCESS, walk_speed: walkSpeed };
  world.places ??= {};
  for (const site of tripSites(project)) {
    if (site.id === project.rootGroupId || world.places[site.id]) continue;
    world.places[site.id] = { label: site.name, ...("kind" in site && site.kind === "park" && { kind: "square" }) };
  }
  return true;
}
