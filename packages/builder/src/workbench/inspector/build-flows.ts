// The presets the V33 Build flows start from (Design-Board v33-desktop-addperson, addhome and addshop): each one is a
// real change to the draft, a resident's job at a place of the city, a home's household size, a shop's kind and staff.
import { isHousehold, workHours, workPlaces, type Person, type Society, type Team } from "@noopolis/model";
import { timeText } from "../shared/index.ts";
import { placeKindOf } from "./place-kind.ts";

/** A picture from the design's city set, framed as the design frames it. */
export interface PresetArt { art: "home" | "third" | "walk" | "pivot" | "bank" | "stadhuis" | "lobby"; pos: string; size: string }

export interface ResidentPreset extends PresetArt { id: string; role: string; shift: string; work: Team | null }

const residentPicks = [
  { id: "baker", role: "Baker", kind: "bakery", art: "home", pos: "48% 58%", size: "160%" },
  { id: "nurse", role: "Nurse", kind: "clinic", art: "third", pos: "32% 45%", size: "120%" },
  { id: "student", role: "Student", kind: "school", art: "walk", pos: "14% 56%", size: "210%" },
  { id: "retiree", role: "Retiree", kind: null, art: "pivot", pos: "28% 42%", size: "140%" },
] as const;

const hours = (team: Team): string => {
  const { start, end } = workHours(team);
  return timeText(start) + " to " + timeText(end);
};

/** The resident presets this city can staff: a job needs a place of its kind; a retiree needs none. */
export function residentPresets(s: Society): ResidentPreset[] {
  const places = workPlaces(s);
  return residentPicks.flatMap(({ kind, ...pick }): ResidentPreset[] => {
    if (!kind) return [{ ...pick, shift: "Flexible day", work: null }];
    const work = places.find((team) => placeKindOf(team) === kind);
    return work ? [{ ...pick, shift: hours(work), work }] : [];
  });
}

/** Gives the new resident a preset's job and place (a retiree works nowhere). */
export function applyResidentPreset(person: Person, preset: ResidentPreset): void {
  person.role = preset.role;
  person.work = preset.work?.id ?? null;
}

/** Starts the new resident from an empty profile: no job and the city's choice of place. */
export function blankResident(person: Person): void {
  person.role = "";
  delete person.work;
}

/** Copies who `from` is into the new resident, keeping its own name and face. */
export function copyResident(person: Person, from: Person): void {
  Object.assign(person, {
    role: from.role, traits: [...(from.traits ?? [])], goal: from.goal, story: from.story, instructions: from.instructions,
  });
  for (const key of ["bodyLook", "work", "home", "hours", "mind", "householdRole"] as const) {
    if (from[key] === undefined) delete person[key];
    else Object.assign(person, { [key]: structuredClone(from[key]) });
  }
}

/** The residents a new one can be copied from, the draft itself left out. */
export const copyableResidents = (s: Society, draftId: string): Person[] => s.people.filter((p) => p.id !== draftId);

export interface PlacePreset extends PresetArt { id: string; label: string; people: number; kind?: string; meta: string }

const homePicks: readonly PlacePreset[] = [
  { id: "canal", label: "Canal house", people: 4, meta: "4 residents", art: "home", pos: "50% 55%", size: "160%" },
  { id: "flat", label: "Courtyard flat", people: 2, meta: "2 residents", art: "third", pos: "32% 45%", size: "125%" },
  { id: "row", label: "Row house", people: 5, meta: "5 residents", art: "walk", pos: "16% 56%", size: "200%" },
  { id: "loft", label: "Studio loft", people: 1, meta: "1 resident", art: "lobby", pos: "50% 50%", size: "150%" },
];

const shopPicks = [
  { id: "market", label: "Shop", people: 2, art: "bank", pos: "86% 56%", size: "220%" },
  { id: "bakery", label: "Bakery", people: 2, art: "home", pos: "48% 58%", size: "165%" },
  { id: "workshop", label: "Workshop", people: 3, art: "walk", pos: "16% 56%", size: "210%" },
  { id: "cafe", label: "Cafe", people: 3, art: "stadhuis", pos: "50% 62%", size: "170%" },
] as const;

export const homePresets = (): readonly PlacePreset[] => homePicks;

/** Shop kinds with the hours a place of that kind keeps. */
export const shopPresets = (): PlacePreset[] => shopPicks.map((pick) => ({
  ...pick, kind: pick.id, meta: hours({ id: "", name: pick.label, buildingUse: pick.id } as Team),
}));

/** The existing place a new one of this flow can copy: the first home, or the first shop of a listed kind. */
export function copyablePlace(s: Society, flow: "home" | "shop", draftId: string): Team | undefined {
  const shops = new Set<string>(shopPicks.map((pick) => pick.id));
  return s.teams.find((team) => team.id !== draftId && team.id !== s.rootGroupId
    && (flow === "home" ? isHousehold(team) : !isHousehold(team) && shops.has(placeKindOf(team))));
}

/** How many people live or work at `team`. */
export const peopleAt = (s: Society, team: Team): number => s.people.filter((p) => p.teamIds.includes(team.id)).length;
