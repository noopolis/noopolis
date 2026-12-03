import { transportCity, isHousehold, type Person, type Society } from "@noopolis/model";
import { applyDailyRoutines } from "./daily-routines.ts";
import { installCityFacilities, installedCityFacilities, requestedCityFacilities, VENUE_FACILITIES } from "./world-population-facilities.ts";
import { fillPopulation, identities } from "./world-population-placement.ts";
import { authoredPopulation, savePopulationRecords } from "./world-population-records.ts";
import { isRecord, type AuthoredPopulation, type PopulationInfo, type PopulationSeats } from "./world-types.ts";
export { sealWorldPopulation } from "./world-population-records.ts";

// The Spawnfile browser compiler accepts at most 512 distinct actors per project.
const actorLimit = 512;
function protectedSeats(project: Society, { mutable, records }: AuthoredPopulation): PopulationSeats {
  const fixed = project.people.filter(person => !mutable.has(person.id));
  const occupied = new Set(fixed.flatMap(person => person.teamIds));
  const parents = new Set(project.teams.map(group => group.parentId));
  // A placed school or venue keeps one staff seat, so the world cannot shrink below its staff.
  const opened = ["school", ...VENUE_FACILITIES].map(key => records.facilities?.[key]);
  const empty = project.teams.filter(group => (opened.includes(group.id) ||
    records.teams && Object.hasOwn(records.teams, group.id)) &&
    !mutable.has(group.id) && !occupied.has(group.id) && !parents.has(group.id));
  return { people: fixed.length, homes: empty.filter(isHousehold).map(group => group.id),
    work: empty.filter(group => !isHousehold(group)).map(group => group.id) };
}
function describe(project: Society, { mutable }: AuthoredPopulation, seats: PopulationSeats): PopulationInfo {
  const homes = project.teams.filter(isHousehold);
  return {
    kind: project.projectType || "society", houses: homes.length, agents: project.people.length,
    minHouses: homes.filter(group => !mutable.has(group.id)).length,
    minAgents: seats.people + Math.max(seats.homes.length, seats.work.length),
    supportsHouses: transportCity(project), maxHouses: Math.min(actorLimit, 8000 - (project.teams.length - homes.length)),
    maxAgents: actorLimit, facilities: installedCityFacilities(project, transportCity(project)),
  };
}
export function populationInfo(project: Society): PopulationInfo {
  const records = authoredPopulation(project);
  return describe(project, records, protectedSeats(project, records));
}

function wholeNumber(key: string, value: unknown): number {
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < 0) throw Error("Choose a whole number of " + key + " at least zero.");
  return value;
}

function target(key: string, value: number, min: number, max: number): void {
  if (value < min) throw Error("Keep at least " + min + " " + (min === 1 ? key.slice(0, -1) : key) +
    " to preserve authored or referenced members and places.");
  if (value > max) throw Error("The project supports at most " + max + " " + key + ".");
}

// options holds houses and agents (whole numbers), facilities ({ school: true, ... }) and routines (false skips trips).
export function resizeWorldPopulation(project: Society, options: unknown = {}): Society {
  if (!isRecord(options)) throw Error("Choose a population for this project.");
  const records = authoredPopulation(project);
  const seats = protectedSeats(project, records), info = describe(project, records, seats);
  if (options.houses !== undefined && !info.supportsHouses && options.houses !== info.houses)
    throw Error("Houses belong to a society with a city view.");
  let houses = options.houses === undefined ? info.houses : wholeNumber("houses", options.houses);
  const asked = options.agents;
  if (options.houses === undefined && info.supportsHouses && !houses && !info.agents && !project.teams.length &&
      typeof asked === "number" && Number.isSafeInteger(asked) && asked > 0) houses = Math.ceil(asked / 4);
  const requested = requestedCityFacilities(options.facilities, info);
  const staff = (["school", ...VENUE_FACILITIES] as const).filter(key => requested[key]).length;
  const needAgents = seats.people + Math.max(seats.homes.length + houses - info.minHouses, seats.work.length + staff);
  const agents = asked === undefined ? Math.max(info.agents + staff, needAgents) : wholeNumber("agents", asked);
  if (staff && agents < needAgents)
    throw Error((requested.school && staff === 1 ? "A school needs a teacher." : "Each new place needs staff.") +
      " Choose at least " + needAgents + " agents.");
  const resized = houses !== info.houses || agents !== info.agents + staff;
  if (!resized && !Object.values(requested).some(Boolean)) return project;
  if (resized) {
    target("houses", houses, info.minHouses, info.maxHouses);
    target("agents", agents, info.minAgents + staff, info.maxAgents);
  }
  if (info.supportsHouses && agents < needAgents)
    throw Error("Each new house needs a resident. Choose at least " + needAgents +
      " agents for " + houses + " houses.");

  const next = structuredClone(project);
  // Placing a facility alone keeps every existing resident and only adds a school's teacher.
  if (resized) {
    next.teams = next.teams.filter(node => !records.mutable.has(node.id));
    next.people = next.people.filter(node => !records.mutable.has(node.id));
  }
  const installed = installCityFacilities(next, requested, identities(next));
  const previous = new Map(project.people.filter(node => records.mutable.has(node.id)).map((node): [string, Person] => [node.id, node]));
  const { addedPeople, addedTeams } = fillPopulation(next, { houses, agents, city: info.supportsHouses, previous, seats });
  if (options.routines !== false) applyDailyRoutines(next, addedPeople);
  savePopulationRecords(next, records.records, addedPeople, addedTeams, installed);
  return next;
}
