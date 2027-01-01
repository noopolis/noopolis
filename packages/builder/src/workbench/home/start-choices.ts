// The New simulation picker's groups, DOM-free: our picks first, then real cities, one card per city, preseeded by
// default with each city's standard mechanical population (with other ready-made starts on its map beside it); then
// the made-up worlds; then any ready-made simulations on no city's map. A map that is part of a larger one (Almagro
// of Buenos Aires) has no card of its own: what runs on it starts the whole city's card.
import { blueprintRegistry, layoutRegistry, ownLayout, type Society } from "@noopolis/model";
import { isPlaceStart, libraryKind, pickedPresets, placeStarts, presetCoverId, projectFromTemplate, projectTemplates, type LibraryWorkspace, type Template } from "../../simulation/catalog/index.ts";
import { blueprints, skins } from "../../worlds/contract/index.ts";

export const TEMPLATE = "template:";

export interface WorldOption { id: string; name: string; description: string; tags: readonly string[]; layout: string | undefined }
export interface PresetOption { id: string; name: string; description: string; layout: string | undefined; people: number; design?: Society; coverId?: string | undefined }
export interface CityCard extends WorldOption { defaultStart?: PresetOption | undefined; starts: PresetOption[] }

const layoutPartOf = (layout: string | undefined): string | undefined => layoutRegistry.get(layout)?.partOf;

function standardCityStart(city: WorldOption, candidates: readonly PresetOption[]): PresetOption | undefined {
  const canonical = candidates.find((each) => each.id === TEMPLATE + "society-" + city.id || each.id === "society-" + city.id);
  if (canonical) return canonical;
  const nonScene = candidates.filter((each) => !each.id.includes("scene-") && !each.design?.worldFocus);
  return [...nonScene].sort((a, b) => b.people - a.people)[0] ?? candidates[0];
}

/** All ready-made starts offered for a city card, with its default preseeded population first. */
export function cityStarts(card: CityCard): PresetOption[] {
  return [...(card.defaultStart ? [card.defaultStart] : []), ...card.starts.filter((start) => start.id !== card.defaultStart?.id)];
}

/** Each city once, in order, with the presets laid out on its map or a part of it; presets on no city's map stay apart. */
export function groupStarts(
  cities: readonly WorldOption[],
  presets: readonly PresetOption[],
  partOf = layoutPartOf,
  defaults: readonly PresetOption[] = presets,
): { cities: CityCard[]; rest: PresetOption[] } {
  const whole = (layout: string | undefined): string | undefined => partOf(layout) ?? layout;
  const cards = cities.filter((city) => !partOf(city.layout))
    .map((city): CityCard => {
      const starts = presets.filter((preset) => whole(preset.layout) === city.layout);
      const defaultStart = standardCityStart(city, defaults.filter((preset) => whole(preset.layout) === city.layout));
      return { ...city, ...(defaultStart ? { defaultStart } : {}), starts };
    });
  const placed = new Set(cards.flatMap((card) => card.starts.map((start) => start.id)));
  return { cities: cards, rest: presets.filter((preset) => !placed.has(preset.id)) };
}

// The world presets that are not a real city's map.
const madeUp = new Set(["city", "metropolis"]);
// Non-blueprint skins offered under Made-up worlds (Hierarchy, World Summit and Office building are excluded).
const madeUpSkins = new Set(["mind"]);
// A made-up world's one short line, by the engine that draws it.
const engineLine: Record<string, string> = {
  street: "Made-up streets", building: "Rooms in one building",
};
// The starts that open in a place of the empty town, by their picker id.
const placeLine: Record<string, string> = { mind: "A robot in an office" };

export interface StartGroups { picks: PresetOption[]; cities: CityCard[]; blank: WorldOption[]; rest: PresetOption[] }

/** The picker's choices from the registry and the workspace's own ready-made simulations. */
export function startGroups(data: LibraryWorkspace, templates = projectTemplates({ ...data, societies: [] })): StartGroups {
  const option = (p: Template, description?: string): PresetOption => {
    const design = p.societyPreset ?? projectFromTemplate(p);
    return { id: TEMPLATE + p.id, name: p.name, description: description ?? design.description ?? "", layout: ownLayout(design, design), people: design.people.length, design, coverId: presetCoverId(p) };
  };
  const picks = pickedPresets().map(({ template, line }) => option(template, line));
  const picked = new Set(picks.map((pick) => pick.id));
  const allPresets = templates.filter((p) => !p.id.startsWith("project:") && libraryKind(p) === "society")
    .map((p) => option(p));
  const presets = allPresets.filter((preset) => !picked.has(preset.id));
  const world = (each: { id: string; name: string; description: string; tags?: readonly string[] }): WorldOption =>
    ({ id: each.id, name: each.name, description: each.description, tags: each.tags ?? [], layout: blueprintRegistry.get(each.id)?.layout });
  const { cities, rest } = groupStarts(blueprints.all.filter((each) => !madeUp.has(each.id)).map(world), presets, layoutPartOf, allPresets);
  const blank = [
    ...blueprints.all.filter((each) => madeUp.has(each.id) && each.id !== "city").map(world),
    ...skins.all.filter((each) => madeUpSkins.has(each.id))
      .map((each) => world(isPlaceStart(each.id) ? { ...each, description: placeStarts[each.id].detail } : each)),
  ];
  return { picks, cities, blank, rest };
}

/** A made-up world's short card line. */
export const worldLine = (id: string): string => placeLine[id] ?? engineLine[skins.get(blueprintRegistry.get(id)?.skin ?? id)?.engine ?? ""] ?? "Made-up world";

export const peopleWord = (count: number): string => count + (count === 1 ? " person" : " people");

/** A city card's one short line: its preseeded population and any extra starts. */
export function cityLine(card: CityCard): string {
  const primary = card.defaultStart ?? card.starts[0];
  if (!primary) return "Real city map";
  const extra = card.starts.filter((start) => start.id !== primary.id).length;
  return extra ? peopleWord(primary.people) + " · +" + extra : peopleWord(primary.people);
}

/** A ready-made start's label in the city's start choice. */
export const startLabel = (preset: PresetOption): string => preset.name + " · " + peopleWord(preset.people);

/** The default name of a new simulation: a preset keeps its name, a city or a world gets "<name> society". */
export function defaultName(world: string | undefined, preset: string | undefined): string {
  if (preset) return preset;
  return world ? world + " society" : "Untitled simulation";
}
