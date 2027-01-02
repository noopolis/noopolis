// The real cities the street engine lays worlds out on (docs/cities.md): each city's configuration and areas from its
// registry folder, read once on first use. A city's baked map comes separately (#city-maps), a chunk of its own in
// browsers. Adding a city is a line here and one in each of city-maps-node.ts and city-maps-browser.ts.
import {
  cityProjection, parseCityAreas, parseCityDefinition, projectAreas, sceneLayout,
  type CityArea, type CityDefinition, type CityProjection, type Society,
} from "@noopolis/model";
import amsterdamCity from "@noopolis/registry/cities/amsterdam/city.json" with { type: "json" };
import amsterdamAreas from "@noopolis/registry/cities/amsterdam/areas.geo.json" with { type: "json" };
import florenceCity from "@noopolis/registry/cities/florence/city.json" with { type: "json" };
import florenceAreas from "@noopolis/registry/cities/florence/areas.geo.json" with { type: "json" };
import parisCity from "@noopolis/registry/cities/paris/city.json" with { type: "json" };
import parisAreas from "@noopolis/registry/cities/paris/areas.geo.json" with { type: "json" };
import berlinCity from "@noopolis/registry/cities/berlin/city.json" with { type: "json" };
import berlinAreas from "@noopolis/registry/cities/berlin/areas.geo.json" with { type: "json" };
import tokyoCity from "@noopolis/registry/cities/tokyo/city.json" with { type: "json" };
import tokyoAreas from "@noopolis/registry/cities/tokyo/areas.geo.json" with { type: "json" };
import romeCity from "@noopolis/registry/cities/rome/city.json" with { type: "json" };
import romeAreas from "@noopolis/registry/cities/rome/areas.geo.json" with { type: "json" };
import athensCity from "@noopolis/registry/cities/athens/city.json" with { type: "json" };
import athensAreas from "@noopolis/registry/cities/athens/areas.geo.json" with { type: "json" };
import pompeiiCity from "@noopolis/registry/cities/pompeii/city.json" with { type: "json" };
import pompeiiAreas from "@noopolis/registry/cities/pompeii/areas.geo.json" with { type: "json" };
import evianCity from "@noopolis/registry/cities/evian/city.json" with { type: "json" };
import evianAreas from "@noopolis/registry/cities/evian/areas.geo.json" with { type: "json" };
import doralCity from "@noopolis/registry/cities/doral/city.json" with { type: "json" };
import doralAreas from "@noopolis/registry/cities/doral/areas.geo.json" with { type: "json" };
import newYorkCity from "@noopolis/registry/cities/new-york/city.json" with { type: "json" };
import newYorkAreas from "@noopolis/registry/cities/new-york/areas.geo.json" with { type: "json" };
import berlinZehlendorfCity from "@noopolis/registry/cities/berlin-zehlendorf/city.json" with { type: "json" };
import berlinZehlendorfAreas from "@noopolis/registry/cities/berlin-zehlendorf/areas.geo.json" with { type: "json" };
import amsterdamNdsmCity from "@noopolis/registry/cities/amsterdam-ndsm/city.json" with { type: "json" };
import amsterdamNdsmAreas from "@noopolis/registry/cities/amsterdam-ndsm/areas.geo.json" with { type: "json" };
import buenosAiresAlmagroCity from "@noopolis/registry/cities/buenos-aires-almagro/city.json" with { type: "json" };
import buenosAiresAlmagroAreas from "@noopolis/registry/cities/buenos-aires-almagro/areas.geo.json" with { type: "json" };
import buenosAiresCity from "@noopolis/registry/cities/buenos-aires/city.json" with { type: "json" };
import buenosAiresAreas from "@noopolis/registry/cities/buenos-aires/areas.geo.json" with { type: "json" };
import { cityFolder, measuredCity } from "./city-data-choice.ts";
import type { Point2 } from "./street-path-types.ts";

const sources: Readonly<Record<string, readonly [config: unknown, areas: unknown]>> = {
  amsterdam: [amsterdamCity, amsterdamAreas],
  florence: [florenceCity, florenceAreas],
  paris: [parisCity, parisAreas],
  berlin: [berlinCity, berlinAreas],
  tokyo: [tokyoCity, tokyoAreas],
  rome: [romeCity, romeAreas],
  athens: [athensCity, athensAreas],
  pompeii: [pompeiiCity, pompeiiAreas],
  evian: [evianCity, evianAreas],
  doral: [doralCity, doralAreas],
  "new-york": [newYorkCity, newYorkAreas],
  "berlin-zehlendorf": [berlinZehlendorfCity, berlinZehlendorfAreas],
  "amsterdam-ndsm": [amsterdamNdsmCity, amsterdamNdsmAreas],
  "buenos-aires-almagro": [buenosAiresAlmagroCity, buenosAiresAlmagroAreas],
  "buenos-aires": [buenosAiresCity, buenosAiresAreas],
};

/** A city ready for laying out: its configuration, projection, areas and configured points in scene units. */
export interface City {
  id: string;
  definition: CityDefinition;
  projection: CityProjection;
  areas: readonly CityArea[];
  // Where visitors arrive and where house numbers start.
  arrival: Point2;
  numbering: Point2;
  // Where districts with no area of their own settle, in order.
  quarters: Point2[];
  // Mapped names a visitor would not look for.
  skipLabel: RegExp;
}

const parsed = new Map<string, City>();
const layoutToId = new Map<string, string>();
for (const [id, [config]] of Object.entries(sources)) {
  const layout = config && typeof config === "object" && "layout" in config ? (config as { layout?: unknown }).layout : undefined;
  if (typeof layout === "string") layoutToId.set(layout, id);
}

function load(id: string): City | undefined {
  const measured = measuredCity(id), key = measured ? cityFolder(id) : id, cached = parsed.get(key);
  if (cached) return cached;
  const source = measured ? [measured.config, measured.areas] as const : sources[id];
  if (!source) return undefined;
  const [config, areas] = source;
  const own = parseCityDefinition(config, id), projection = cityProjection(own.map.origin);
  // A city on the same ground as another (Buenos Aires around Almagro) takes that one's landmarks too: their areas,
  // where none of its own has the id, and their builders, so a landmark built for one shows in both.
  const lenders = (own.landmarksFrom ?? []).flatMap((other) => sources[other] ? [other] : []);
  const borrowed = lenders.map((other) => {
    const [otherConfig, otherAreas] = sources[other]!;
    return { definition: parseCityDefinition(otherConfig, other), areas: parseCityAreas(otherAreas) };
  });
  const definition = { ...own, landmarks: Object.assign({}, ...borrowed.map((each) => each.definition.landmarks), own.landmarks) };
  const parsedAreas = parseCityAreas(areas), ids = new Set(parsedAreas.features.map((f) => f.id));
  const extra = borrowed.flatMap((each) => each.areas.features.filter((f) => f.properties.role === "landmark" && !ids.has(f.id)));
  const city: City = {
    id, definition, projection, areas: projectAreas({ ...parsedAreas, features: [...parsedAreas.features, ...extra] }, projection),
    arrival: projection.point(definition.arrival), numbering: projection.point(definition.numbering),
    quarters: definition.quarters.map((point) => projection.point(point)),
    skipLabel: new RegExp(definition.labels.skip, "i"),
  };
  parsed.set(key, city);
  return city;
}

/** Every city's id. */
export const cityIds = (): string[] => Object.keys(sources);

/** A city by id, or undefined when not registered. */
export const findCityById = (id: string): City | undefined => load(id);

/** A city by id; throws for one not registered. */
export function cityById(id: string): City {
  const city = load(id);
  if (!city) throw Error("No real city " + id + ": register it in city-registry.ts.");
  return city;
}

/** The city whose map a layout runs on, if any. */
export const cityOfLayout = (layout: string | null | undefined): City | undefined => {
  if (!layout) return undefined;
  const id = layoutToId.get(layout);
  return id ? load(id) : undefined;
};

/** The city a design's world is laid out on, if it runs on a real map. */
export const cityOfProject = (project: Society): City | undefined => cityOfLayout(sceneLayout(project));

/** Local calendar rules need the city and zone, never the map or render state. */
export function calendarPlace(project: Society) {
  const city = project.liveSession?.date && cityOfProject(project);
  return city ? { city: city.id, timeZone: city.definition.timeZone } : undefined;
}
