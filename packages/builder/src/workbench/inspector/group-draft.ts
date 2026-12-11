// A new group, set up live. Starting one puts it in the project at once with a type, name and purpose fitting the city
// and the people it starts with, so the map and the canvas show it while the sidebar sets it up. A new type renames an
// untouched name and purpose and remakes its people; cancelling takes the group and its people out again.
import {
  COLORS, groupPurpose, isHousehold, isSimulation, nthFace, isPlace, isSchool, livesAt, sceneLayout, suggestGroupName, suggestMemberName, teamFields, uid, worksAt,
  type Person, type Society, type Team,
} from "@noopolis/model";
import { mapBuildingChoice, streetOnMap } from "../../worlds/contract/index.ts";
import { fitRoles, type DraftReturn, type GroupDraft, type Moved, type Placing } from "../shared/index.ts";
import { placeMode } from "./GroupPlace.tsx";

/** The type a new group starts as: a department inside an organization, a household in a world people live in, else a
 *  team. */
export const firstGroupType = (s: Society, parent?: Team): string =>
  parent?.groupType === "Organization" ? "Team" : s.projectType === "society" || streetOnMap(s) ? "Household" : "Team";

// How many people a new group of each type starts with.
export const startingCount: Readonly<Record<string, number>> = { Household: 2, Organization: 3, Team: 3, Circle: 3 };
export const MAX_PEOPLE = 12;

/** The people a new group starts with, named to fit the city (a household's family name); their roles follow from
 *  `fitRoles` once they are in. */
export function startingPeople(s: Society, group: Team, count: number, from = 0): Person[] {
  const taken = s.people.map((p) => p.name), people: Person[] = [];
  for (let i = from; i < from + count; i++) {
    const name = suggestMemberName([...taken, ...people.map((p) => p.name)], group.groupType === "Household" ? group.name : undefined, sceneLayout(s));
    // A simulation's people get a face of their own; an organization's agents start with initials.
    people.push({ id: uid(name), name, role: "", portrait: isSimulation(s) ? nthFace(s.people.length + i) : -1, traits: [], story: "", goal: "", instructions: "", tools: [],
      teamIds: [group.id], ...(group.groupType === "Household" && i >= 2 ? { householdRole: "child" } : {}) });
  }
  return people;
}

/** Where a group chooses its building on the map, if it does: on a real city's map, a home or a workplace. */
export function placingOf(s: Society, team: Team): Placing | null {
  const mode = placeMode(s, team);
  return mode.mode === "map" ? { id: team.id, want: mode.want } : null;
}

export interface GroupStart { parent: string | null; building?: number | undefined; type?: string | undefined; back: DraftReturn }

/** Adds a new group inside `parent` (into the map building `building`, when one was clicked; of `type`, when one was
 *  asked for) with its people. */
export function startGroup(s: Society, { parent, building, type: asked, back }: GroupStart): { team: Team; draft: GroupDraft } {
  const parentTeam = s.teams.find((team) => team.id === parent);
  const type = asked ?? (building !== undefined && mapBuildingChoice(s, building)?.use !== "house" ? "Organization" : firstGroupType(s, parentTeam));
  const name = suggestGroupName(type, s.teams.map((team) => team.name), sceneLayout(s));
  const team: Team = { ...teamFields(uid(name), name, parent ?? s.rootGroupId ?? null, COLORS[s.teams.length % COLORS.length]),
    groupType: type, description: groupPurpose(type), ...(building !== undefined ? { mapBuilding: building } : {}) };
  // A home for people who have none yet takes them in (not a machine, such as a café's espresso robot, which stays at
  // work); a department starts empty, for people from its organization.
  const homeless = type === "Household"
    ? s.people.filter((p) => !hasHome(s, p) && p.senses?.body !== "robot").slice(0, startingCount.Household) : [];
  s.teams.push(team);
  for (const p of homeless) joinGroup(s, p, team.id);
  const first = homeless[0];
  if (first && first.name.includes(" ")) team.name = fresh(s, first.name.slice(first.name.indexOf(" ") + 1) + " family", team);
  const count = parentTeam?.groupType === "Organization" ? 0 : Math.max(0, (startingCount[type] ?? 2) - homeless.length);
  const people = startingPeople(s, team, count);
  s.people.push(...people);
  fitRoles(s, team, people.map((p) => p.id));
  return { team, draft: { kind: "group", id: team.id, people: people.map((p) => p.id), named: false, described: false, stale: false, back } };
}

// Whether someone lives in a household already.
const hasHome = (s: Society, person: Person): boolean =>
  person.teamIds.some((id) => s.teams.find((team) => team.id === id)?.groupType === "Household");
// `name`, or `name 2` when another group has it.
function fresh(s: Society, name: string, self: Team): string {
  const taken = new Set(s.teams.filter((team) => team !== self).map((team) => team.name.toLowerCase()));
  for (let n = 1; ; n++) if (!taken.has((n === 1 ? name : name + " " + n).toLowerCase())) return n === 1 ? name : name + " " + n;
}

const draftTeam = (s: Society, draft: GroupDraft): Team => {
  const team = s.teams.find((group) => group.id === draft.id);
  if (!team) throw Error("This new group is no longer in the project.");
  return team;
};

/** Gives the new group another type: an untouched name, purpose and head count follow it, its people are made again
 *  for it, and a building that no longer suits it is let go. */
export function retypeGroup(s: Society, draft: GroupDraft, type: string): void {
  const team = draftTeam(s, draft), before = placingOf(s, team)?.want;
  const count = draft.people.length === startingCount[team.groupType ?? ""] ? startingCount[type] ?? draft.people.length : draft.people.length;
  team.groupType = type;
  if (!draft.named) team.name = suggestGroupName(type, s.teams.filter((group) => group !== team).map((group) => group.name), sceneLayout(s));
  if (!draft.described) team.description = groupPurpose(type);
  if (placingOf(s, team)?.want !== before) delete team.mapBuilding;
  s.people = s.people.filter((p) => !draft.people.includes(p.id));
  const people = startingPeople(s, team, count);
  s.people.push(...people);
  draft.people = people.map((p) => p.id);
  fitRoles(s, team, draft.people);
}

/** Changes how many people the new group starts with, adding or taking out the last ones. */
export function resizeGroup(s: Society, draft: GroupDraft, count: number): void {
  const team = draftTeam(s, draft), wanted = Math.max(0, Math.min(MAX_PEOPLE, Math.round(count)));
  if (wanted < draft.people.length) {
    const gone = draft.people.slice(wanted);
    s.people = s.people.filter((p) => !gone.includes(p.id));
    draft.people = draft.people.slice(0, wanted);
  } else if (wanted > draft.people.length) {
    const more = startingPeople(s, team, wanted - draft.people.length, draft.people.length);
    s.people.push(...more);
    draft.people = [...draft.people, ...more.map((p) => p.id)];
    fitRoles(s, team, draft.people);
  }
}

/** Puts someone already in the project into a group as well, keeping the groups they are in. A home they join is where
 *  they live from now on, and a workplace where they work (a child only changes school); a department is not a place of
 *  its own. Returns where they lived or worked before, when that changed. */
export function joinGroup(s: Society, person: Person, groupId: string): Moved | undefined {
  person.teamIds = [...person.teamIds.filter((id) => id !== s.rootGroupId && id !== groupId), groupId];
  const group = s.teams.find((team) => team.id === groupId);
  if (!group || !isPlace(group) || s.teams.find((team) => team.id === group.parentId)?.groupType === "Organization") return undefined;
  const home = isHousehold(group);
  if (!home && person.householdRole === "child" && !isSchool(group)) return undefined;
  if ((home ? livesAt(s, person) : worksAt(s, person))?.id === groupId) return undefined;
  const moved: Moved = { person: person.id, key: home ? "home" : "work", was: home ? person.home : person.work };
  if (home) person.home = groupId;
  else person.work = groupId;
  return moved;
}

/** Puts someone back where they lived or worked before they joined a group. */
export function moveBack(s: Society, { person: id, key, was }: Moved): void {
  const person = s.people.find((p) => p.id === id);
  if (!person) return;
  if (was === undefined) delete person[key];
  else if (key === "work") person.work = was;
  else if (was !== null) person.home = was;
}

/** Takes the new group and the people it started with out of the project; those who joined it keep their groups. */
export function dropGroup(s: Society, draft: GroupDraft): void {
  s.people = s.people.filter((p) => !draft.people.includes(p.id));
  for (const moved of draft.moved ?? []) moveBack(s, moved);
  // Someone who joined it from elsewhere goes back to the groups they were in.
  for (const p of s.people) {
    p.teamIds = p.teamIds.filter((id) => id !== draft.id);
    if (!p.teamIds.length && s.rootGroupId) p.teamIds = [s.rootGroupId];
  }
  s.relations = s.relations.filter((r) => r.from !== draft.id && r.to !== draft.id && !draft.people.includes(r.from) && !draft.people.includes(r.to));
  s.teams = s.teams.filter((team) => team.id !== draft.id);
}
