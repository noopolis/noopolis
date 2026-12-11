// Real cities: a folder of data per city (packages/registry/cities/<id>/), laid out by the street engine's general
// rules (docs/cities.md). This is the configuration's schema and the projection every city shares; the map itself is
// baked from OpenStreetMap beside it.
import { z } from "zod";
import { transitLineSpecSchema } from "../project/transit-lines.ts";
import { cityAirSchema } from "./city-air.ts";

export const CITY_FORMAT = "noopolis.city.v1";
// Metres per scene unit, the same in every street world: a lot of 6 to 8 metres is 2.5 to 3.3 units.
export const CITY_UNIT = 2.4;
// The baked map's grid: coordinates are kept to a tenth of a unit.
export const MAP_QUANTUM = 10;

const slug = z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "Use a lowercase, hyphenated slug.");
const ianaTimeZone = z.string().min(1).refine((tz) => {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}, "Use a valid IANA time zone.");
const latLon = z.tuple([z.number().min(-90).max(90), z.number().min(-180).max(180)]);
const box = z.tuple([z.number(), z.number(), z.number(), z.number()]);
export type LatLon = z.infer<typeof latLon>;

// A place's real site: a named building, an open space, a house number or the building standing on a point; a home
// may also name the storey its household lives on (0 is the ground floor), with neighbours' flats below.
const storey = { storey: z.number().int().min(0).optional() };
const anchorSchema = z.union([
  z.strictObject({ building: z.string().min(1), ...storey }),
  z.strictObject({ cover: z.string().min(1), ...storey }),
  z.strictObject({ street: z.string().min(1), number: z.number().int().positive(), ...storey }),
  z.strictObject({ at: latLon, ...storey }),
]);
export type CityAnchor = z.infer<typeof anchorSchema>;

// When a typology lays a home out: every condition given must hold.
const typologyWhen = z.strictObject({
  builtFrom: z.number().int().optional(),
  builtBefore: z.number().int().optional(),
  yearUnknown: z.boolean().optional(),
  // The footprint's short side, in metres, its long side over its short side, area in m^2, courtyard and height in m.
  minWidth: z.number().positive().optional(),
  maxWidth: z.number().positive().optional(),
  minDepthRatio: z.number().positive().optional(),
  maxDepthRatio: z.number().positive().optional(),
  minArea: z.number().positive().optional(),
  maxArea: z.number().positive().optional(),
  hasCourtyard: z.boolean().optional(),
  minHeight: z.number().positive().optional(),
  maxHeight: z.number().positive().optional(),
  uses: z.array(z.string().min(1)).optional(),
  districts: z.array(slug).optional(),
});
export const homePrograms = ["narrow-house", "flats", "palazzo", "tower-house", "row-house", "palazzina", "atrium-domus", "insula", "courtyard-house"] as const;
export const roofStyles = ["flat", "gabled", "hipped", "berliner-dach", "mansard"] as const;
export type RoofStyle = typeof roofStyles[number];
export const typologySchema = z.strictObject({
  id: slug,
  program: z.enum(homePrograms),
  // A shower room in each flat as well as the WC.
  shower: z.boolean().optional(),
  // Default roof style for buildings matching this typology when OSM roof shape is unknown.
  roof: z.enum(roofStyles).optional(),
  // What the home is, as a visitor is told.
  what: z.string().min(1).optional(),
  when: typologyWhen,
});
export type CityTypology = z.infer<typeof typologySchema>;

const roofsSchema = z.strictObject({
  // Default roof styles by mapped building use when OSM roof shape is unknown.
  byUse: z.record(z.string(), z.enum(roofStyles)).optional(),
  // Mapped building uses that inherit their roof style from the first matching typology when OSM roof shape is unknown.
  typologyUses: z.array(z.string().min(1)).optional(),
  // Optional pre-era threshold: historic buildings built before this year default to historicRoof when roof is unknown.
  historicBefore: z.number().int().optional(),
  historicRoof: z.enum(roofStyles).optional(),
});
export type CityRoofs = z.infer<typeof roofsSchema>;

const viaductShopSchema = z.strictObject({
  id: slug,
  // Geographic bounding box [southLat, westLon, northLat, eastLon] projected via the city's projection.
  bounds: box,
});
export type CityViaductShop = z.infer<typeof viaductShopSchema>;

const streetscapeSchema = z.strictObject({
  // District ids (from areas.geo.json) controlling building zoning, cable burial and quiet exclusion zones.
  corporateDistricts: z.array(slug).optional(),
  commercialDistricts: z.array(slug).optional(),
  backstreetDistricts: z.array(slug).optional(),
  quietDistricts: z.array(slug).optional(),
  buriedCableDistricts: z.array(slug).optional(),
  // Extra geographic boxes [southLat, westLon, northLat, eastLon] where overhead cables are buried.
  buriedCableBoxes: z.array(box).optional(),
  // Architectural dressing preset and culling margins for rooftop clutter and projecting signs.
  buildingDressing: z.enum(["zakkyo", "classical-masonry"]).optional(),
  rooftopHeadroom: z.number().min(0).optional(),
  overhangPad: z.number().min(0).optional(),
  // Use modern curtain-wall / punched glazing on towers and commercial mid-rises instead of mullions.
  modernFacades: z.boolean().optional(),
  // Station platform shed style: arched glass-and-steel vault (default) or narrow island-platform butterfly canopies.
  shedStyle: z.enum(["vault", "butterfly"]).optional(),
  // Street-level detail features enabled on near-camera detail tiles.
  utilityPoles: z.boolean().optional(),
  vendingMachines: z.boolean().optional(),
  lanternAlleys: z.boolean().optional(),
  guardrails: z.boolean().optional(),
  bicycleClusters: z.boolean().optional(),
  noRoadPaint: z.boolean().optional(),
  wheelRuts: z.boolean().optional(),
  streetFountains: z.boolean().optional(),
  shopCounters: z.boolean().optional(),
  electionNotices: z.boolean().optional(),
  viaductShops: z.array(viaductShopSchema).optional(),
  // Río de la Plata dressing on backdrop houses: the water tank on each flat roof, the roof terrace's parapet and
  // washing, balconies on each storey of a block's fronts and canvas awnings under the shop signs of the avenues.
  rooftopTanks: z.boolean().optional(),
  roofTerraces: z.boolean().optional(),
  balconies: z.boolean().optional(),
  shopAwnings: z.boolean().optional(),
  // Berlin's Gruenderzeit dressing: stucco window surrounds, hoods and string courses on house and shop fronts, stacked
  // balconies with iron railings and a projecting main cornice on Altbau fronts, and loggia stacks on Plattenbau slabs.
  altbauFronts: z.boolean().optional(),
  // Berlin's pavement: Litfass advertising columns at street corners and U-Bahn entrances (stairs, railings and the
  // blue U sign) on the pavement beside each mapped metro station.
  litfassColumns: z.boolean().optional(),
  metroEntrances: z.boolean().optional(),
  // Free-standing monuments OpenStreetMap maps as no building (a fountain on a square): where each stands and the
  // builder that draws it on the street detail tiles.
  monuments: z.array(z.strictObject({ id: slug, at: latLon, builder: z.string().min(1) })).optional(),
});
export type CityStreetscape = z.infer<typeof streetscapeSchema>;

const hexColor = z.string().regex(/^#[0-9a-f]{6}$/i, "Use a #rrggbb hex colour.");
const hexList = z.array(hexColor).min(1);
const cityGroundPaletteSchema = z.strictObject({
  land: hexColor,
  water: hexColor,
  quayShadow: hexColor,
  coping: hexColor,
  cover: z.strictObject({
    square: hexColor, parking: hexColor, grass: hexColor, garden: hexColor, trees: hexColor,
    flowerbed: hexColor, playground: hexColor, pitch: hexColor, platform: hexColor, pier: hexColor,
    bridge: hexColor, construction: hexColor,
  }),
  sidewalk: hexColor, kerb: hexColor, footway: hexColor, parkPath: hexColor, steps: hexColor, cycle: hexColor,
  clinker: hexColor, service: hexColor, pedestrian: hexColor, asphalt: hexColor, busway: hexColor, deck: hexColor,
  tramBed: hexColor, ballast: hexColor, pit: hexColor, paint: hexColor,
  // Optional surface overrides for cities whose squares or carriageways use beaten earth, polygonal basalt or ashlar flagstones.
  squareSurface: z.enum(["slabs", "setts", "gravel", "ashlar"]).optional(),
  roadSurface: z.enum(["asphalt", "setts", "gravel", "basalt"]).optional(),
});
const cityDetailPaletteSchema = z.strictObject({
  style: z.enum(["amsterdam", "tokyo", "classical"]),
  bollard: hexColor, bollardCap: hexColor, wood: hexColor, iron: hexColor, bin: hexColor, binLid: hexColor,
  hoop: hexColor, signalPole: hexColor, signalHead: hexColor, fence: hexColor, railing: hexColor,
  wall: hexColor, wallCap: hexColor, kerb: hexColor, kerbFace: hexColor, coping: hexColor,
  quayWall: hexColor, quayBollards: z.boolean(), platform: hexColor, platformSide: hexColor, tactile: hexColor,
});
const cityPaletteSchema = z.strictObject({
  ground: cityGroundPaletteSchema,
  parapet: hexColor,
  trunk: hexColor,
  trees: hexList,
  cypress: hexList.optional(),
  treeStyle: z.enum(["broad", "mediterranean"]).optional(),
  walls: z.strictObject({
    brick: hexList, plaster: hexList, stone: hexList, marble: hexList, ruin: hexList, trim: hexColor,
    // The share of houses and shops in bare brick (the rest plaster); unset keeps three in five houses and half the shops.
    brickShare: z.number().min(0).max(1).optional(),
  }),
  roofs: z.strictObject({
    pitched: hexList, flat: hexList, temple: hexList.optional(), lowPitch: z.boolean().optional(), pitchAreaLimit: z.number().positive().optional(),
  }),
  lampStyle: z.enum(["torch", "brazier"]).optional(),
  crossingStyle: z.enum(["zebra", "stepping-stones"]).optional(),
  detail: cityDetailPaletteSchema,
});
export type CityPaletteConfig = z.infer<typeof cityPaletteSchema>;

// Generic terrain-shaping features declared in city.json so steep natural outcrops, plateaus, and cliffs
// (smoothed away by 30 m DEM grids) are shaped deterministically from mapped outlines (e.g. OSM natural=cliff or fortifications).
const terrainPlateauSchema = z.strictObject({
  // Closed polygon ring in [lat, lon] coordinates defining the flat-topped plateau rim.
  ring: z.array(latLon).min(3),
  // Target elevation of the plateau surface in metres above the city's DEM base datum.
  elevationM: z.number(),
  // Optional outer slope/cliff transition width in metres (defaults to 6 m for near-vertical rock cliffs).
  cliffWidthM: z.number().positive().optional(),
});
export type TerrainPlateau = z.infer<typeof terrainPlateauSchema>;

const terrainStyleSchema = z.strictObject({
  baseColor: hexColor.optional(),
  midColor: hexColor.optional(),
  rockColor: hexColor.optional(),
  // Slope tangent threshold above which ground faces show exposed bedrock/cliff colouring.
  cliffSlope: z.number().positive().optional(),
});
export type TerrainStyle = z.infer<typeof terrainStyleSchema>;

const cityTerrainSchema = z.strictObject({
  // Flat-topped rock plateaus and cliffs shaped from mapped outlines (e.g. OSM natural=cliff / fortification wall line).
  plateaus: z.array(terrainPlateauSchema).optional(),
  // Optional terrain surface shading and exposed rock slope thresholds.
  style: terrainStyleSchema.optional(),
  // Optional sampling step in scene units for dense terrain mesh around landmarks (defaults to 4).
  landmarkStep: z.number().positive().optional(),
});
export type CityTerrainConfig = z.infer<typeof cityTerrainSchema>;

const streetLightSchema = z.strictObject({
  excludeDistricts: z.array(slug).optional(),
  neonDistricts: z.array(slug).optional(),
  avenueSpacing: z.number().positive().optional(),
  alleySpacing: z.number().positive().optional(),
  lampReach: z.number().positive().optional(),
  neonReach: z.number().positive().optional(),
});
export type CityStreetLight = z.infer<typeof streetLightSchema>;

// A stretch of a street: north of where cross streets meet it, or between two cross streets on their side.
const stretchSchema = z.union([
  z.strictObject({ street: z.string().min(1), northOf: z.array(z.string().min(1)).min(1) }),
  z.strictObject({ street: z.string().min(1), between: z.tuple([z.string().min(1), z.string().min(1)]), side: z.number().positive() }),
]);
export type CityStretch = z.infer<typeof stretchSchema>;

const roadVehicleStyleSchema = z.strictObject({
  carForm: z.enum(["kei", "hatchback", "compact-hatchback", "sedan"]),
  carPalette: z.array(hexColor).min(1),
  van: z.strictObject({
    main: hexColor,
    stripe: hexColor,
    trim: hexColor,
    cabOver: z.boolean().optional(),
  }),
  taxi: z.strictObject({
    body: hexColor,
    sign: hexColor,
    stripe: hexColor.optional(),
    tall: z.boolean().optional(),
  }),
});
export type RoadVehicleStyle = z.infer<typeof roadVehicleStyleSchema>;

// The share of trips people ride by bike, from a cited public travel survey, and the riders' cruising speed.
const cityCyclingSchema = z.strictObject({
  share: z.number().min(0).max(0.6),
  speedKmh: z.number().min(8).max(30).optional(),
  // Riders may ride against the traffic on one-way residential streets, as the city's rules generally allow.
  contraflow: z.boolean().optional(),
  source: z.strictObject({ title: z.string().min(1), url: z.string().url(), year: z.number().int().min(1990) }),
});
export type CityCyclingConfig = z.infer<typeof cityCyclingSchema>;

const cityTrafficSchema = z.strictObject({
  driveSide: z.enum(["left", "right"]).optional(),
  preferArterial: z.boolean().optional(),
  carShare: z.number().min(0).max(0.6).optional(),
  speedKmh: z.number().min(10).max(60).optional(),
  walkSpeedMs: z.number().positive().optional(),
  vanCount: z.number().int().min(0).optional(),
  taxiCount: z.number().int().min(0).optional(),
  maxParkingPlaces: z.number().int().positive().optional(),
  maxTaxiRanks: z.number().int().min(0).optional(),
  maxDepots: z.number().int().min(0).optional(),
  signalCycleTicks: z.number().int().min(4).optional(),
  signalOpenTicks: z.number().int().min(1).optional(),
  kerbRadiusM: z.number().min(1).max(15).optional(),
  mergeTaperRatio: z.number().min(1.5).max(12).optional(),
  vehicles: roadVehicleStyleSchema.optional(),
  cycling: cityCyclingSchema.optional(),
});
export type CityTrafficConfig = z.infer<typeof cityTrafficSchema>;

const mapImportSchema = z.discriminatedUnion("kind", [
  z.strictObject({
    kind: z.literal("buildings"), url: z.url(), file: z.string().regex(/\.shp$/), height: z.string().min(1),
    lot: z.string().min(1).optional(), attribution: z.string().min(1),
  }),
  z.strictObject({
    kind: z.literal("trees"), url: z.url(), file: z.string().regex(/\.csv$/), lon: z.string().min(1), lat: z.string().min(1),
    species: z.string().min(1).optional(), attribution: z.string().min(1),
  }),
  // The city's blocks (a cadastral GeoJSON of block outlines): a paged city's overview draws one mass per block.
  z.strictObject({ kind: z.literal("blocks"), url: z.url(), file: z.string().regex(/\.geojson$/), attribution: z.string().min(1) }),
]);
export type CityMapImport = z.infer<typeof mapImportSchema>;

export const cityDefinitionSchema = z.strictObject({
  format: z.literal(CITY_FORMAT),
  id: slug,
  name: z.string().min(1),
  // The layout whose worlds run on this map, and the skin and behavior the city is checked against.
  layout: slug,
  skin: slug,
  behavior: slug,
  climate: slug,
  era: z.enum(["ancient", "modern"]).optional(),
  timeZone: ianaTimeZone.optional(),
  map: z.strictObject({
    origin: latLon,
    fetch: z.array(box).min(1),
    clip: z.union([
      z.literal("extent"),
      z.strictObject({ hull: z.strictObject({ waterways: z.array(z.string().min(1)), points: z.array(latLon), grow: z.number().min(0) }) }),
    ]),
    maxBytes: z.number().int().positive(),
    // Open data the bake takes beside OpenStreetMap where it maps little: building volumes from a cadastral
    // shapefile (height in metres per volume, volumes of one lot joined by storey) and street trees from a CSV.
    imports: z.array(mapImportSchema).optional(),
    // An open tree register with species and height per tree that gives each baked tree its species and height
    // (scripts/city-trees-fetch.ts, city-map-bake-trees.ts): a DSO-style GeoJSON API (Amsterdam, the default) or an
    // OGC WFS whose `layers` (Berlin's street and park trees) give the botanical name and the height in metres.
    treeRegister: z.strictObject({
      url: z.url(), attribution: z.string().min(1),
      format: z.enum(["dso", "wfs"]).optional(), layers: z.array(z.string().min(1)).min(1).optional(),
    }).optional(),
    // A city too large for one file bakes into square pages of `size` units on a grid from the extent's near left
    // corner, each under `maxBytes`, with a whole-city overview under `overviewBytes` (docs/cities.md, "Paged cities").
    pages: z.strictObject({
      size: z.number().int().positive().multipleOf(192),
      maxBytes: z.number().int().positive(),
      overviewBytes: z.number().int().positive(),
    }).optional(),
  }),
  arrival: latLon,
  numbering: latLon,
  // Where a society's districts settle, in the order they are met, when the city has no area of their id.
  quarters: z.array(latLon).min(1),
  labels: z.strictObject({ aliases: z.record(z.string(), z.string()), skip: z.string() }),
  anchors: z.record(z.string(), anchorSchema),
  typologies: z.array(typologySchema),
  roofs: roofsSchema.optional(),
  streetscape: streetscapeSchema.optional(),
  terrain: cityTerrainSchema.optional(),
  // Canals cut below the street: how far, in metres, the water lies under the quay's top.
  canals: z.strictObject({ quayDropM: z.number().min(0).max(5) }).optional(),
  palette: cityPaletteSchema.optional(),
  air: cityAirSchema.optional(),
  landmarks: z.record(slug, z.string().regex(/^[a-z0-9-]+\/[a-z0-9-]+$/, "Name a builder as city/name.")),
  // Cities on the same ground (a district's own map) whose landmarks, as their areas and builders, this city takes too.
  landmarksFrom: z.array(slug).optional(),
  transport: z.strictObject({
    tram: z.boolean(),
    bus: z.boolean(),
    // Cars drive the streets between every place's door (a summit's motorcades), not only the bus circuit.
    drive: z.boolean().optional(),
    lines: z.array(transitLineSpecSchema).optional(),
    // Where people from beyond the map enter it: a named stop the crowd's population groups can start or end at.
    portals: z.array(z.strictObject({ id: slug, name: z.string().min(1), stop: z.string().min(1) })).optional(),
    trains: z.strictObject({
      from: latLon, to: latLon, count: z.number().int().positive(), headway: z.number().positive(),
      terminus: z.boolean().optional(),
      rotations: z.array(z.array(z.enum(["intercity", "sprinter", "high-speed"])).min(1)).min(1),
    }).optional(),
  }),
  night: z.strictObject({
    windows: z.array(z.strictObject({
      streets: z.array(z.string().min(1)),
      stretches: z.array(stretchSchema).optional(),
      uses: z.array(z.string().min(1)).min(1),
      frontReach: z.number().positive().optional(),
    })),
    // Stacked lit screens and billboards on the facades facing the named open spaces (Times Square's plazas) within
    // `reach` units, from the shopfronts up to `rise` units over the ground floor.
    screens: z.array(z.strictObject({
      covers: z.array(z.string().min(1)).min(1),
      reach: z.number().positive(),
      rise: z.number().positive(),
    })).optional(),
    accent: z.tuple([z.number(), z.number(), z.number()]).optional(),
    streetLight: streetLightSchema.optional(),
  }),
  traffic: cityTrafficSchema.optional(),
});
export type CityDefinition = z.infer<typeof cityDefinitionSchema>;

/** A projection from latitude and longitude to scene units about an origin: x east, z south. */
export interface CityProjection {
  project(lat: number, lon: number): [x: number, z: number];
  unproject(x: number, z: number): [lat: number, lon: number];
  // A configuration point on the map's grid of tenths of a unit.
  point(at: readonly [number, number]): [x: number, z: number];
}

export function cityProjection(origin: readonly [number, number]): CityProjection {
  const [lat0, lon0] = origin;
  const perLat = 111_132.954 - 559.822 * Math.cos(2 * lat0 * Math.PI / 180), perLon = 111_412.84 * Math.cos(lat0 * Math.PI / 180);
  const project = (lat: number, lon: number): [number, number] => [(lon - lon0) * perLon / CITY_UNIT, -(lat - lat0) * perLat / CITY_UNIT];
  const snap = (v: number): number => Math.round(v * MAP_QUANTUM) / MAP_QUANTUM;
  return {
    project,
    unproject: (x, z) => [lat0 - z * CITY_UNIT / perLat, lon0 + x * CITY_UNIT / perLon],
    point: ([lat, lon]) => {
      const [x, z] = project(lat, lon);
      return [snap(x), snap(z)];
    },
  };
}

/** Parses a city's configuration, read as unknown, and checks it names its own folder. */
export function parseCityDefinition(input: unknown, folder?: string): CityDefinition {
  const city = cityDefinitionSchema.parse(input);
  if (folder !== undefined && city.id !== folder) throw Error("cities/" + folder + "/city.json declares id " + city.id + ".");
  return city;
}
