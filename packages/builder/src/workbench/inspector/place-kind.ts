// What kind of place a workplace is: an office, a school, a bakery, a cafe, a shop, a clinic and the other kinds the
// world furnishes inside. The kind sets its interior (a school by its map symbol, the others by their building's use),
// and with it the roles its people take; a name and purpose the user never typed follow it too.
import { BUILDING_USES, sceneLayout, suggestPlaceName, type Society, type Team } from "@noopolis/model";
import type { IconName } from "@noopolis/ui";

export interface PlaceKind { id: string; label: string; icon: IconName; purpose: string }

export const placeKinds: readonly PlaceKind[] = [
  { id: "office", label: "Office", icon: "desk", purpose: "An office. Its people come here each day to work together." },
  { id: "school", label: "School", icon: "book", purpose: "A school. Children come here to learn and teachers to teach." },
  { id: "bakery", label: "Bakery", icon: "meal", purpose: "A bakery. Bakers make bread at dawn and sell it over the counter." },
  { id: "cafe", label: "Cafe", icon: "meal", purpose: "A cafe. People drop in for coffee and a chat." },
  { id: "restaurant", label: "Restaurant", icon: "meal", purpose: "A restaurant. Cooks make meals and guests sit down to eat." },
  { id: "bar", label: "Bar", icon: "moon", purpose: "A bar. People meet here for a drink in the evening." },
  { id: "market", label: "Shop", icon: "bag", purpose: "A shop. People come in to buy what they need." },
  { id: "grocery", label: "Grocery", icon: "bag", purpose: "A grocery. Neighbours buy their food here." },
  { id: "pharmacy", label: "Pharmacy", icon: "vitals", purpose: "A pharmacy. People pick up medicine and advice." },
  { id: "clinic", label: "Clinic", icon: "vitals", purpose: "A clinic. Doctors and nurses see patients here." },
  { id: "library", label: "Library", icon: "library", purpose: "A library. People read, study and borrow books." },
  { id: "gym", label: "Gym", icon: "footsteps", purpose: "A gym. People come here to train." },
  { id: "cinema", label: "Cinema", icon: "ticket", purpose: "A cinema. People come to watch films." },
  { id: "community-centre", label: "Community centre", icon: "people", purpose: "A community centre. Neighbours meet for classes and events." },
  { id: "workshop", label: "Workshop", icon: "cog", purpose: "A workshop. People make and mend things here." },
];

const kindById = new Map(placeKinds.map((kind) => [kind.id, kind]));

/** The kind of place `team` is: a school by its map symbol, else its building's use; an office when it has neither. */
export const placeKindOf = (team: Team): string => team.mapSymbol === "school" ? "school" : team.buildingUse || "office";

/** Whether `team` is drawn as one of the kinds above (not a civic place or a kind of its own). */
export const isListedKind = (team: Team): boolean => kindById.has(placeKindOf(team));

/** The label of a kind of place: "Bakery", "School". */
export const placeKindLabel = (id: string): string | undefined => kindById.get(id)?.label;

/** A group's kind in a word, for its panel's header: a workplace's kind of place ("Bakery", "School"), else its type. */
export function groupKindTitle(team: Team): string {
  const type = team.groupType || "Team";
  if (type !== "Organization" || (!team.buildingUse && team.mapSymbol !== "school")) return type;
  const kind = placeKindOf(team);
  return placeKindLabel(kind) ?? BUILDING_USES[kind] ?? type;
}

/** Makes `team` a place of kind `id`: its interior follows, and its name and purpose too unless the user typed them. */
export function setPlaceKind(s: Society, team: Team, id: string, typed: { named: boolean; described: boolean }): void {
  const kind = kindById.get(id), before = kindById.get(placeKindOf(team));
  if (!kind) return;
  if (id === "school") {
    team.mapSymbol = "school";
    delete team.buildingUse;
  } else {
    if (team.mapSymbol === "school") delete team.mapSymbol;
    team.buildingUse = id;
  }
  if (!typed.named) team.name = suggestPlaceName(kind.label, s.teams.filter((other) => other !== team).map((other) => other.name), sceneLayout(s));
  // A purpose the user never touched follows the kind; so does one that still reads as the last kind's.
  if (!typed.described || team.description === before?.purpose) team.description = kind.purpose;
}
