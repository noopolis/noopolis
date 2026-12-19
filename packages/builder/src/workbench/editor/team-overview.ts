// The V33 Team graph overview: the society as one hub, the places its first household leans on above it and that
// household with its members below it. Read from the design only: no counts, names or roles are made up.
import { isHousehold, workPlaces, type Person, type Society, type Team } from "@noopolis/model";
import { count } from "@noopolis/ui";

export type OverviewArt = "bank" | "hall" | "work";

export interface OverviewPlace { id: string; name: string; detail: string; art: OverviewArt }
export interface OverviewMember { id: string; name: string; role: string; person: Person }
export interface TeamOverviewModel {
  hub: { id: string; name: string; detail: string };
  places: OverviewPlace[];
  household: { id: string; name: string; members: OverviewMember[] };
}

const FEATURED = 3, MEMBERS = 4;
const artOf = (team: Team): OverviewArt => team.buildingUse === "bank" ? "bank" : team.buildingUse === "city-hall" ? "hall" : "work";
const firstName = (name: string): string => name.split(/\s+/)[0] || name;

/** The overview of a society, or null when it has no household with members and no place to show. */
export function teamOverview(s: Society): TeamOverviewModel | null {
  const staffOf = (team: Team): number => s.people.filter((p) => p.teamIds.includes(team.id)).length;
  const home = s.teams.find((team) => isHousehold(team) && s.people.some((p) => p.teamIds.includes(team.id)));
  const places = workPlaces(s);
  if (!home || !places.length) return null;
  const residents = s.people.filter((p) => p.teamIds.includes(home.id));
  // The bank and the city hall first, then where the household works or studies, then the busiest places.
  const used = new Set(residents.flatMap((p) => p.teamIds));
  const busiest = (list: Team[]): Team[] => [...list].sort((a, b) => staffOf(b) - staffOf(a));
  const ranked = [
    ...places.filter((t) => t.buildingUse === "bank").slice(0, 1),
    ...places.filter((t) => t.buildingUse === "city-hall").slice(0, 1),
    ...busiest(places.filter((t) => used.has(t.id))),
    ...busiest(places),
  ];
  const featured = [...new Map(ranked.map((t) => [t.id, t])).values()].slice(0, FEATURED);
  return {
    hub: { id: s.id, name: s.name, detail: [count(s.people.length, "person", "people"), count(places.length, "place")].join(" · ") },
    places: featured.map((t) => ({ id: t.id, name: t.name, detail: count(staffOf(t), "staff", "staff"), art: artOf(t) })),
    household: {
      id: home.id, name: home.name,
      members: residents.slice(0, MEMBERS).map((p) => ({ id: p.id, name: firstName(p.name), role: p.role || "Resident", person: p })),
    },
  };
}
