// Canal Ward's civic center: a city hall on its square with the courts, police, fire station and post office
// around it, and a theater and museum for the evenings. One resident who walks or cycles to work moves to each
// new place as its staff; everyone else keeps their routine. The registry turns it on with `civic: true`.
import { civicPlaces, teamFields, type CivicPlaceKind, type Person, type Society } from "@noopolis/model";

const center: [id: string, name: string, use: CivicPlaceKind, description: string][] = [
  ["ward-hall", "Canal Ward City Hall", "city-hall", "The ward council meets here and residents come with their errands."],
  ["lock-square", "Lock Square", "plaza", "The square in front of City Hall, with its fountain and band kiosk."],
  ["ward-court", "Ward Courthouse", "courthouse", "Where the ward's disputes are heard."],
  ["ward-police", "Switchyard Police Station", "police-station", "The ward's police post, open day and night."],
  ["ward-fire", "Canal Fire Station", "fire-station", "The engine house that answers every call in the ward."],
  ["ward-post", "Ward Post Office", "post-office", "Letters, parcels and the ward's notices."],
  ["ward-theater", "Canal Playhouse", "theater", "Evening plays and concerts by the canal."],
  ["ward-museum", "Ward Museum", "museum", "The ward's history, from the first locks to the trams."],
];

// Working adults who walk or cycle, so no platform or bus changes who waits where.
const movable = (person: Person): boolean => person.householdRole !== "child" && !person.seed &&
  !["Teacher", "Community volunteer", "Student"].includes(person.role) && person.trips?.length === 2 &&
  person.trips.every((trip) => trip.mode === "Walk" || trip.mode === "Bicycle");

/** Adds the civic center to a Canal Ward project, in its most central district, each place with one staff member. */
export function addCivicCenter(project: Society): void {
  const district = project.teams.find((team) => team.id === "switchyard") ?? project.teams.find((team) => !team.parentId);
  const parent = project.teams.some((team) => team.id === "civic-life") ? "civic-life" : null;
  const candidates = project.people.filter(movable);
  for (const [index, [id, name, use, description]] of center.entries()) {
    const staff = candidates[Math.floor(index * candidates.length / center.length)];
    const [out, back] = staff?.trips ?? [];
    if (!staff || !out || !back) continue;
    project.teams.push({ ...teamFields(id, name, parent, "gold"), groupType: "Organization", description,
      dynamics: "Staff and visitors meet during opening hours.", mapSymbol: "office", buildingUse: use,
      ...district ? { cityDistrict: district.id } : {} });
    const [home = "", work = ""] = staff.teamIds;
    const before = project.teams.find((team) => team.id === work)?.name ?? out.to;
    staff.teamIds = [home, id];
    staff.role = civicPlaces[use].staff;
    staff.instructions = staff.instructions.replace(before, name);
    staff.story = staff.story.replace(/\.$/, ". " + staff.name + " works at " + name + ".");
    staff.trips = [{ ...out, to: name }, { ...back, from: name }];
  }
}
