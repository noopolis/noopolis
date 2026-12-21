// New simulations that start in a place rather than an empty world: the town with an office standing in its street,
// opened from the street, and that office with a robot at work whose inner mind holds the Jungian parts. Both are the
// empty town's world, so the first view is a world, and the office and the robot are ordinary groups and agents. A new
// organization stands in that town too, as its own office building.
import {
  groupPurpose, setAgentMind, setSkin, jungianParts, sceneLayout, setInnerParts, suggestMemberName, teamFields, uid, type Person, type Society, type Team,
} from "@noopolis/model";

// The New simulation choices that start in a place, by the id the picker gives them.
export const placeStarts = {
  building: { detail: "An office building in its street. Open it to see its people at work inside." },
  mind: { detail: "A robot at work in an office. Open its profile to shape its inner voices." },
} as const;
export type PlaceStart = keyof typeof placeStarts;
export const isPlaceStart = (id: string): id is PlaceStart => Object.hasOwn(placeStarts, id);

const asOffice = (team: Team): Team => Object.assign(team, { mapSymbol: "office", buildingUse: "office" });

function office(s: Society): Team {
  const team = asOffice({ ...teamFields(uid("Head Office"), "Head Office", s.rootGroupId ?? null, "blue"), groupType: "Organization",
    description: groupPurpose("Organization") });
  s.teams.push(team);
  return team;
}

// The people at work in the office, so its open floor has someone at each desk.
const staffRoles = ["Office manager", "Designer", "Engineer"];
function staff(s: Society, work: Team): Person[] {
  return staffRoles.map((role) => {
    const name = suggestMemberName(s.people.map((p) => p.name), undefined, sceneLayout(s));
    const person: Person = { id: uid(name), name, role, portrait: -1, traits: [], tools: [], story: "", goal: "", instructions: "",
      teamIds: [work.id], work: work.id };
    s.people.push(person);
    return person;
  });
}

function robot(s: Society, work: Team): Person {
  const person: Person = { id: uid("Unit 7"), name: "Unit 7", role: "Office assistant", portrait: -1, traits: [], tools: [],
    story: "A robot built to help in the office. Before it speaks, its inner voices talk it over.",
    goal: "Keep the office running and answer the people who work in it.", instructions: "",
    teamIds: [work.id], work: work.id, bodyLook: "android", senses: { body: "robot" } };
  setInnerParts(person, jungianParts("anima"));
  setAgentMind(person, { body: "llm" });
  s.people.push(person);
  return person;
}

/**
 * Fills a new simulation with the place it starts in: an office with its staff, or for a mind with its robot. A new
 * organization is that office itself, drawn in the town's street rather than as a floor of its own.
 */
export function startInPlace(s: Society, start: PlaceStart): void {
  const root = s.teams.find((team) => team.id === s.rootGroupId && team.groupType === "Organization");
  if (root) setSkin(s, s, "city");
  const work = root ? asOffice(root) : office(s);
  if (start === "mind") robot(s, work);
  else staff(s, work);
}

// Where the New simulation's "Start an organization" begins: its office building standing in the town.
export const organizationStart: PlaceStart = "building";
