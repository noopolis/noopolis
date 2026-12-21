// Sensible homes and workplaces for people just added to a simulation, so what a user builds lives a day at once:
// a household's adults take a job near home and its children a school; a team's members get a home near work.
import { isSimulation } from "./agent-body.ts";
import { isMinor } from "./age.ts";
import { teamFields } from "./model.ts";
import type { Person, Society, Team } from "./schema.ts";
import { isPlace, isSchool, isStationary, livesAt, workPlaces, worksAt } from "./whereabouts.ts";
import { isHousehold } from "../skins/renderers.ts";

const hash = (text: string): number => {
  let h = 2166136261;
  for (let i = 0; i < text.length; i += 1) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return h >>> 0;
};

/** The district a place stands in: its own city district, else the district group it sits inside. */
function districtOf(s: Society, team: Team): { parentId: string | null; cityDistrict?: string } {
  const byId = new Map(s.teams.map((group) => [group.id, group]));
  for (let at = byId.get(team.parentId ?? ""), hops = 0; at && hops < 64; at = byId.get(at.parentId ?? ""), hops++)
    if (at.mapSymbol === "district") return { parentId: at.id, ...(team.cityDistrict && { cityDistrict: team.cityDistrict }) };
  return { parentId: null, ...(team.cityDistrict && { cityDistrict: team.cityDistrict }) };
}

/** The outermost place a workplace belongs to (the company a team is part of), below any district. */
function premises(s: Society, team: Team): Team {
  const byId = new Map(s.teams.map((group) => [group.id, group]));
  let top = team;
  for (let at = byId.get(team.parentId ?? ""), hops = 0; at && isPlace(at) && !isHousehold(at) && hops < 64; at = byId.get(at.parentId ?? ""), hops++) top = at;
  return top;
}

/** A place in the same district as `from` when there is one, picked the same way every time for `key`. */
function nearby(s: Society, from: Team, choices: Team[], key: string): Team | undefined {
  const here = districtOf(s, from);
  const close = choices.filter((team) => {
    const there = districtOf(s, team);
    return there.parentId === here.parentId && there.cityDistrict === here.cityDistrict;
  });
  const pool = close.length ? close : choices;
  return pool[hash(key) % Math.max(1, pool.length)];
}

const staffHomeId = (workplace: Team): string => (workplace.id.slice(0, 58) + "-homes").replace(/^-+/u, "");

/** The workplace a household was made for as its staff's shared home ("Bakery homes"), or none for a home people made.
 *  Lists of groups fold these under their workplace instead of listing them beside real homes. */
export function staffHomeOf(s: Society, team: Team): Team | undefined {
  if (!isHousehold(team) || !team.id.endsWith("-homes")) return undefined;
  return s.teams.find((work) => work !== team && isPlace(work) && !isHousehold(work) && staffHomeId(work) === team.id);
}

/** The shared home of a workplace's staff who have none: one household beside the company, made on first use. */
function staffHome(s: Society, work: Team): Team {
  const top = premises(s, work);
  const id = staffHomeId(top);
  const existing = s.teams.find((team) => team.id === id);
  if (existing) return existing;
  const { parentId, cityDistrict } = districtOf(s, top);
  const home: Team = { ...teamFields(id, top.name + " homes", parentId, "gold"), groupType: "Household", mapSymbol: "house",
    description: "Where the people of " + top.name + " live.", ...(cityDistrict && { cityDistrict }) };
  s.teams.push(home);
  return home;
}

/** A home of its own for someone in no group: a household named for them. */
function ownHome(s: Society, person: Person): Team {
  const id = (person.id.slice(0, 59) + "-home").replace(/^-+/u, "");
  const existing = s.teams.find((team) => team.id === id);
  if (existing) return existing;
  const first = person.name.trim().split(/\s+/u)[0] || person.name;
  const home: Team = { ...teamFields(id, first + "'s home", null, "gold"), groupType: "Household", mapSymbol: "house",
    description: "Where " + person.name + " lives." };
  s.teams.push(home);
  return home;
}

/**
 * Gives each of `people` (just added) a home and a workplace when it has neither of its own and no daily trips:
 * adults in a household work at a place near home, children study at a school near home, and members of a team or
 * organization live in a home near their workplace; someone in no group gets a home of their own and a job. Only
 * simulations do this; organizations have no city. Returns what changed.
 */
export interface Settled { people: number; homes: Team[]; jobs: { person: Person; place: Team }[] }

export function settleWhereabouts(s: Society, people: readonly Person[]): Settled {
  const result: Settled = { people: 0, homes: [], jobs: [] };
  if (!isSimulation(s)) return result;
  for (const person of people) {
    // A stationary body lives at its post: it gets no home to walk back to.
    if (person.trips?.length || isStationary(person)) continue;
    let home = livesAt(s, person);
    const work = worksAt(s, person);
    if (!home && !work && person.home === undefined && !person.teamIds.some((id) => s.teams.some((team) => team.id === id && isPlace(team)))) {
      // Someone added on their own: a home of their own, then a job near it below.
      home = ownHome(s, person);
      result.homes.push(home);
      person.teamIds = [home.id, ...person.teamIds];
      delete person.position;
    }
    if (home && !work && person.work === undefined) {
      const child = isMinor(person);
      const pool = workPlaces(s).filter((team) => team.id !== s.rootGroupId && (child ? isSchool(team) : !isSchool(team)));
      const picked = nearby(s, home, pool, person.id);
      if (picked) {
        person.work = picked.id;
        result.people++;
        result.jobs.push({ person, place: picked });
      }
    } else if (!home && work && person.home === undefined) {
      const before = s.teams.length;
      const shared = staffHome(s, work);
      if (s.teams.length > before) result.homes.push(shared);
      if (!person.teamIds.includes(shared.id)) person.teamIds = [...person.teamIds, shared.id];
      result.people++;
    }
  }
  return result;
}

/** Who a design had, as of its last save. */
export interface SettledState { people: ReadonlySet<string> }

export const settledState = (s: Society): SettledState => ({ people: new Set(s.people.map((person) => person.id)) });

/** Settles the people added since `before`: each gets a home and a workplace. People already there stay where they are,
 *  even when a new workplace or school opens: `lookingForWork` lists them so the user can ask them over. */
export const settleSince = (s: Society, before: SettledState): Settled =>
  settleWhereabouts(s, s.people.filter((person) => !before.people.has(person.id)));

/** The people with a home and no work or school yet (and who never chose none) who could take one at `place`: children
 *  at a school, adults anywhere else. A machine, such as a cafe's espresso robot, looks for nothing. */
export function lookingForWork(s: Society, place: Team): Person[] {
  if (!isPlace(place) || isHousehold(place)) return [];
  const school = isSchool(place);
  return s.people.filter((person) => person.work === undefined && !person.teamIds.includes(place.id) && person.senses?.body !== "robot"
    && (person.householdRole === "child") === school && !worksAt(s, person) && !!livesAt(s, person));
}

const listed = (names: readonly string[]): string =>
  names.length < 2 ? names.join("") : names.slice(0, -1).join(", ") + " and " + names[names.length - 1];

/** What settling made, in plain words for a note after the edit: the homes it built and where people now go each day;
 *  empty when it made nothing. */
export function settledNote(settled: Settled): string {
  const lines: string[] = [];
  if (settled.homes.length) lines.push("Made " + listed(settled.homes.map((home) => home.name)) + " so new people have a home.");
  const byPlace = new Map<Team, Person[]>();
  for (const job of settled.jobs) byPlace.set(job.place, [...byPlace.get(job.place) ?? [], job.person]);
  for (const [place, who] of byPlace) {
    const school = who.every((person) => isMinor(person));
    lines.push(listed(who.map((person) => person.name)) + (school ? " now go" + (who.length === 1 ? "es" : "") + " to school at "
      : " now work" + (who.length === 1 ? "s" : "") + " at ") + place.name + (/[.!?]$/u.test(place.name) ? "" : "."));
  }
  return lines.join(" ");
}
