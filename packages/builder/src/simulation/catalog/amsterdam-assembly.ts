// Amsterdam Civic Assembly: scripted residents from Amsterdam's five central districts rehearsing a public hearing
// on the Magere Brug restoration. Built directly from the real Amsterdam society.
import { commonArea, teamFields } from "@noopolis/model";
import type { Person, Society, Team } from "@noopolis/model";
import { amsterdamSociety } from "./amsterdam-society.ts";

const requests: Record<string, string> = {
  Walk: "Post a map of the walking detour at both canal approaches.",
  Bicycle: "Mark the cycle detour before the bridge ramps.",
  Bus: "Put the temporary stop on the GVB bus shelter timetable.",
  Tram: "Show the rerouted tram line on the stop display.",
};

export function amsterdamAssembly(districtCount = 5): Society {
  const city = amsterdamSociety();
  const allDistricts = city.teams.filter((t) => !t.parentId);
  if (!Number.isSafeInteger(districtCount) || districtCount < 1 || districtCount > allDistricts.length)
    throw Error("Choose between 1 and " + allDistricts.length + " Amsterdam districts.");
  const keptDistricts = allDistricts.slice(0, districtCount);
  const keptIds = new Set(keptDistricts.map((d) => d.id));
  const groups = new Map(city.teams.map((t) => [t.id, t]));
  const placeName = (id: string): string => groups.get(id)?.name ?? id;

  const people: Person[] = [];
  for (const resident of city.people) {
    const home = groups.get(resident.teamIds[0] ?? ""), trip = resident.trips?.[0];
    if (!home?.parentId || !keptIds.has(home.parentId) || !trip) continue;
    const modeRequest = requests[trip.mode] ?? requests["Walk"]!;
    const person: Person = {
      ...resident,
      teamIds: [home.parentId],
      instructions: "Read your testimony and your proposal in the two rounds of the bridge hearing.",
      runtime: {
        name: "scripted-voice",
        options: {
          lines: [
            "I leave " + placeName(trip.from) + " at " + trip.departure + " for " + placeName(trip.to) + ". My usual trip takes " + trip.minutes + " minutes.",
            modeRequest + " We need it posted before " + trip.departure + ".",
          ],
        },
      },
    };
    delete person.trips;
    people.push(person);
  }

  const root: Team = {
    ...teamFields("amsterdam-assembly", "Amsterdam Civic Assembly", null, "gold"),
    groupType: "Organization",
    description: people.length + " scripted Amsterdam residents rehearse a public hearing on the Magere Brug restoration.",
    dynamics: "District panels give testimony in the first round and propose a change in the second.",
  };
  const teams: Team[] = [
    root,
    ...keptDistricts.map((district): Team => ({
      ...teamFields(district.id, district.name, root.id, district.color),
      groupType: "Team",
      description: "Residents speaking for " + district.name + " at the bridge hearing.",
    })),
  ];

  for (const panel of teams.slice(1)) {
    const speaker = people.find((p) => p.teamIds.includes(panel.id));
    if (!speaker) continue;
    const lectern = commonArea(panel.id);
    speaker.trips = [
      ...(speaker.trips ?? []),
      { id: "hear-testimony", from: panel.id, to: lectern, departure: "10:00", minutes: 10, mode: "Walk", channels: [] },
      { id: "return-from-hearing", from: lectern, to: panel.id, departure: "10:40", minutes: 10, mode: "Walk", channels: [] },
    ];
  }

  const keptPeople = new Set(people.map((p) => p.id));
  return {
    id: "amsterdam-hearing",
    name: root.name,
    description: root.description,
    projectType: "organization",
    rootGroupId: root.id,
    teams,
    people,
    relations: city.relations.filter((r) => keptPeople.has(r.from) && keptPeople.has(r.to)),
  };
}
