// Civic places on a world's lots: a city hall, courthouse, temple and the rest. Each new place takes one resident as
// its staff: they keep their home, change workplace and role, and commute to the new place instead.
import { civicPlaces, isHousehold, teamFields, type CivicPlaceKind, type Person, type Society } from "@noopolis/model";
import { cityLayout } from "../../worlds/contract/index.ts";

export interface CivicSite { id: string; name: string; use: CivicPlaceKind; description?: string }
export interface CivicPlacement { parent?: string | null; district?: string }

// Working adults; walkers and cyclists first, so no platform or bus changes who waits where.
const working = (person: Person): boolean => person.householdRole !== "child" && !person.seed &&
  !["Teacher", "Community volunteer", "Student"].includes(person.role);
const walks = (person: Person): boolean => person.trips?.length === 2 &&
  person.trips.every((trip) => trip.mode === "Walk" || trip.mode === "Bicycle");

/** Adds each civic site as a staffed workplace. Throws when the world has too few working residents to staff them. */
export function installCivicPlaces(project: Society, sites: readonly CivicSite[], where: CivicPlacement = {}): void {
  const groups = new Map(project.teams.map((team) => [team.id, team]));
  const workplace = (person: Person) => person.teamIds.find((id) => { const team = groups.get(id); return !!team && !isHousehold(team); });
  const eligible = project.people.filter((person) => working(person) && workplace(person));
  const walkers = eligible.filter(walks);
  const candidates = walkers.length >= sites.length ? walkers : [...walkers, ...eligible.filter((person) => !walks(person))];
  if (candidates.length < sites.length) throw Error("Each civic place needs a resident to staff it. Add agents first.");
  for (const [index, site] of sites.entries()) {
    const staff = candidates[Math.floor(index * candidates.length / sites.length)];
    if (!staff) continue;
    const kind = civicPlaces[site.use];
    project.teams.push({ ...teamFields(site.id, site.name, where.parent ?? null, "gold"), groupType: "Organization",
      description: site.description ?? kind.visitors + " come to " + site.name + ".", dynamics: "Staff and visitors meet during opening hours.",
      mapSymbol: "office", buildingUse: site.use, ...where.district ? { cityDistrict: where.district } : {} });
    const work = workplace(staff), before = groups.get(work ?? "")?.name;
    staff.teamIds = staff.teamIds.map((id) => id === work ? site.id : id);
    staff.role = kind.staff;
    if (before) staff.instructions = staff.instructions.replace(before, site.name);
    staff.story = (staff.story ? staff.story.replace(/\.?$/, ". ") : "") + staff.name + " works at " + site.name + ".";
    const [out, back] = staff.trips ?? [];
    if (out && back && staff.trips?.length === 2) staff.trips = [{ ...out, to: site.name }, { ...back, from: site.name }];
  }
}

/** Places civic kinds in the district with the most homes, named in the given words (a skin's names). */
export function placeCivicPlaces(project: Society, kinds: readonly CivicPlaceKind[], names: Partial<Record<CivicPlaceKind, string>> = {}): Society {
  if (!kinds.length) return project;
  const next = structuredClone(project);
  const districts = [...cityLayout(next).districts.values()];
  const homes = (id: string) => districts.find((d) => d.id === id)?.places.filter((place) => place.kind === "house").length ?? 0;
  const district = districts.reduce<string | undefined>((best, d) => best === undefined || homes(d.id) > homes(best) ? d.id : best, undefined);
  const parent = next.teams.find((team) => team.id === district);
  const taken = new Set([next.id, ...next.teams.map((team) => team.id)]);
  const idFor = (use: string): string => { let id = use; for (let n = 2; taken.has(id); n++) id = use + "-" + n; taken.add(id); return id; };
  installCivicPlaces(next, kinds.map((use) => ({ id: idFor(use), name: (parent ? parent.name + " " : "") + (names[use] ?? civicPlaces[use].label), use })),
    { parent: parent?.id ?? next.rootGroupId ?? null, ...parent ? { district: parent.id } : {} });
  return next;
}
