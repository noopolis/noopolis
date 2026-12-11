// The New simulation picker's groups, DOM-free: our picks first, then real cities, one card per city, with the other
// ready-made simulations on that city's map as ways to start it; then the made-up worlds; then the ready-made
// simulations on no city's map. A pick shows only among the picks, so each story has one way in. A map that is part of
// a larger one (Almagro of Buenos Aires) has no card of its own: what runs on it starts the whole city's card.
import { blueprintRegistry, layoutRegistry, ownLayout, type Society } from "@noopolis/model";
import { isPlaceStart, libraryKind, pickedPresets, placeStarts, presetCoverId, projectFromTemplate, projectTemplates, type LibraryWorkspace, type Template } from "../../simulation/catalog/index.ts";
import { blueprints, skins } from "../../worlds/contract/index.ts";

export const TEMPLATE = "template:";

export interface WorldOption { id: string; name: string; description: string; tags: readonly string[]; layout: string | undefined }
export interface PresetOption { id: string; name: string; description: string; layout: string | undefined; people: number; design?: Society; coverId?: string | undefined }
export interface CityCard extends WorldOption { starts: PresetOption[] }

const layoutPartOf = (layout: string | undefined): string | undefined => layoutRegistry.get(layout)?.partOf;

/** Each city once, in order, with the presets laid out on its map or a part of it; presets on no city's map stay apart. */
export function groupStarts(cities: readonly WorldOption[], presets: readonly PresetOption[], partOf = layoutPartOf): { cities: CityCard[]; rest: PresetOption[] } {
  const whole = (layout: string | undefined): string | undefined => partOf(layout) ?? layout;
  const cards = cities.filter((city) => !partOf(city.layout))
    .map((city): CityCard => ({ ...city, starts: presets.filter((preset) => whole(preset.layout) === city.layout) }));
  const placed = new Set(cards.flatMap((card) => card.starts.map((start) => start.id)));
  return { cities: cards, rest: presets.filter((preset) => !placed.has(preset.id)) };
}

// The world presets that are not a real city's map.
const madeUp = new Set(["city", "metropolis"]);
// A made-up world's one short line, by the engine that draws it.
const engineLine: Record<string, string> = {
  street: "Made-up streets", building: "Rooms in one building", hierarchy: "Groups as a graph",
};
// The starts that open in a place of the empty town, by their picker id.
const placeLine: Record<string, string> = { building: "An office in a street", mind: "A robot in an office" };

export interface StartGroups { picks: PresetOption[]; cities: CityCard[]; blank: WorldOption[]; rest: PresetOption[] }

/** The picker's choices from the registry and the workspace's own ready-made simulations. */
export function startGroups(data: LibraryWorkspace): StartGroups {
  const option = (p: Template, description?: string): PresetOption => {
    const design = p.societyPreset ?? projectFromTemplate(p);
    return { id: TEMPLATE + p.id, name: p.name, description: description ?? design.description ?? "", layout: ownLayout(design, design), people: design.people.length, design, coverId: presetCoverId(p) };
  };
  const picks = pickedPresets().map(({ template, line }) => option(template, line));
  const picked = new Set(picks.map((pick) => pick.id));
  const presets = projectTemplates(data).filter((p) => !p.id.startsWith("project:") && libraryKind(p) === "society")
    .map((p) => option(p)).filter((preset) => !picked.has(preset.id));
  const world = (each: { id: string; name: string; description: string; tags?: readonly string[] }): WorldOption =>
    ({ id: each.id, name: each.name, description: each.description, tags: each.tags ?? [], layout: blueprintRegistry.get(each.id)?.layout });
  const { cities, rest } = groupStarts(blueprints.all.filter((each) => !madeUp.has(each.id)).map(world), presets);
  const blank = [
    ...blueprints.all.filter((each) => madeUp.has(each.id) && each.id !== "city").map(world),
    ...skins.all.filter((each) => !blueprintRegistry.get(each.id))
      .map((each) => world(isPlaceStart(each.id) ? { ...each, description: placeStarts[each.id].detail } : each)),
  ];
  return { picks, cities, blank, rest };
}

/** A made-up world's short card line. */
export const worldLine = (id: string): string => placeLine[id] ?? engineLine[skins.get(blueprintRegistry.get(id)?.skin ?? id)?.engine ?? ""] ?? "Made-up world";

export const peopleWord = (count: number): string => count + (count === 1 ? " person" : " people");

/** A city card's one short line: how it can start. */
export const cityLine = (card: CityCard): string =>
  card.starts.length ? "Empty, or " + card.starts.length + " ready-made" : "Empty, add your people";

/** A ready-made start's label in the city's start choice. */
export const startLabel = (preset: PresetOption): string => preset.name + " · " + peopleWord(preset.people);

/** The default name of a new simulation: a preset keeps its name, a city or a world gets "<name> society". */
export function defaultName(world: string | undefined, preset: string | undefined): string {
  if (preset) return preset;
  return world ? world + " society" : "Untitled simulation";
}
