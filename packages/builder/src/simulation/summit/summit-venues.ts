// Building blocks of the real-map 2026 summits: districts, venues, staff, households and the delegations of a
// summitWorld roster placed in real venues.
import { teamFields, type Person, type Society, type Team, type Trip } from "@noopolis/model";

export const trip = (id: string, from: string, to: string, departure: string, minutes: number, mode: string): Trip => ({
  id,
  from,
  to,
  departure,
  minutes,
  mode,
  channels: [],
});

export const district = (id: string, name: string, color: string, description: string): Team => ({
  ...teamFields(id, name, null, color),
  groupType: "Circle",
  mapSymbol: "district",
  description,
});

export const venue = (id: string, name: string, parentId: string, color: string, buildingUse: string, description: string): Team => ({
  ...teamFields(id, name, parentId, color),
  groupType: "Organization",
  mapSymbol: "office",
  buildingUse,
  description,
});

export const staffTeam = (id: string, name: string, parentId: string, color: string, description: string): Team => ({
  ...teamFields(id, name, parentId, color),
  groupType: "Team",
  description,
});

export const household = (id: string, name: string, parentId: string, color: string, description: string): Team => ({
  ...teamFields(id, name, parentId, color),
  groupType: "Household",
  mapSymbol: "house",
  description,
});

export function staffMember(
  id: string,
  name: string,
  role: string,
  teamIds: string[],
  story: string,
  goal: string,
  trips: Trip[],
  householdRole?: "adult" | "child",
): Person {
  return {
    id,
    name,
    role,
    teamIds,
    tools: [],
    story,
    goal,
    instructions: "Carry out your role during the summit day while staying within local streets and venues.",
    trips,
    ...(householdRole && { householdRole }),
  };
}

// Places a summitWorld roster's delegations in real venues, keeping every delegation id, officeholder name, role
// and source note. Each delegation keeps its own room. Neighbouring delegations pair up for a bilateral at 09:00 in
// the meeting venue (a city interior seats only a room's own members, so a visitor cannot sit in a host's room),
// then each follows its day between the venues.
export function attachDelegations(
  base: Society,
  venueOf: (index: number) => string,
  meeting: { place: string; minutes: number; mode: string },
  dayOf: (delegationId: string, index: number) => Trip[],
): { teams: Team[]; people: Person[] } {
  const teams = base.teams.map((t, i): Team => ({ ...t, groupType: "Team", parentId: venueOf(i) }));
  const index = new Map(base.teams.map((t, i) => [t.id, i]));
  const people = base.people.map((p): Person => {
    const id = p.teamIds[0] ?? "", i = index.get(id) ?? 0, paired = !!base.teams[i % 2 === 0 ? i + 1 : i - 1];
    const bilateral = paired
      ? [trip("bilateral", id, meeting.place, "09:00", meeting.minutes, meeting.mode), trip("bilateral-back", meeting.place, id, "10:00", meeting.minutes, meeting.mode)]
      : [];
    return { ...p, trips: [...bilateral, ...dayOf(id, i)] };
  });
  return { teams, people };
}
