// Fetches a city's open street survey (Berlin: Straßenbefahrung, WFS) for the baked street surfaces:
// one GeoJSON file per layer, paged, one request at a time with a pause between requests, and what only the open map knows.
// Caches in .local/survey/<cityId>/ (gitignored) unless a folder is given.
// Usage:
//   node --conditions=noopolis-source packages/builder/scripts/city-map-bake-survey-fetch.ts berlin [folder] [--bbox south,west,north,east]
import { existsSync } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { cityProjection, parseCityDefinition } from "@noopolis/model";
import { decodeCityMap } from "../src/worlds/engines/street/layout/city-map-data.ts";
import { CITY_UNIT, type CityMapFile } from "../src/worlds/engines/street/layout/city-map-format.ts";
import type { SettledMap } from "../src/worlds/engines/street/layout/city-map-settled.ts";
import { fetchYards } from "./city-map-bake-survey-fetch-yards.ts";
import { surfaceFeatures, SURFACE_QUERY, type OpenWay } from "./city-map-bake-survey-surfaces.ts";
import { DRIVABLE_WAYS, wayHalfWidth } from "../src/worlds/engines/street/layout/city-map-way-width.ts";

const SERVICE = "https://gdi.berlin.de/services/wfs/";
const OPEN_MAP = ["https://overpass-api.de/api/interpreter", "https://overpass.private.coffee/api/interpreter", "https://maps.mail.ru/osm/tools/overpass/api/interpreter"];
const PAGE = 2000, PAUSE_MS = 600;
const OWN_SERVICE: Readonly<Record<string, string>> = { beleuchtung: "beleuchtung", gruenanlagen: "gruenanlagen", gebaeude: "alkis_gebaeude" };

/** The survey layers the bake reads, surfaces first. */
export const SURVEY_LAYERS = [
  "cm_fahrbahn", "cl_gehweg", "by_gehwegueberfahrt", "ck_parkflaeche", "bz_gleiskoerper_strab", "ch_radweg",
  "cf_trennstreifen", "ce_gruenflaeche", "cj_fussgaengerzone", "ci_oeffentlicher_platz", "cb_haltestellenwartebereich", "ca_haltebereich_bus",
  "bn_baumscheibe", "bd_bordstein", "be_fahrbahnmarkierunglinie", "bp_fahrbahnmarkierung_flaeche", "an_fahrbahnmarkierung_piktogramm",
  "av_poller", "as_mast", "at_mast_lsa", "aa_verkehrszeichen", "ag_werbesaeule", "bq_fahrradstaender", "bj_sitzbank",
  "ar_kanaldeckel", "ax_strassensinkkasten", "ah_abfallbehaelter_muellbox", "ar1_kabelkasten", "br_fahrgastunterstand", "cc_treppe", "bm_zugangsbauwerk",
  // The street lamps have a service of their own, with each lamp's kind and the way its arm points.
  "beleuchtung",
] as const;
export type SurveyLayer = (typeof SURVEY_LAYERS)[number];

interface Page { features: unknown[]; numberMatched?: number }

const pause = (ms: number): Promise<void> => new Promise((done) => { setTimeout(done, ms); });

async function every(layer: string, bbox: string): Promise<unknown[]> {
  const features: unknown[] = [];
  for (;;) {
    const got = await page(layer, bbox, features.length);
    features.push(...got.features);
    await pause(PAUSE_MS);
    if (got.features.length < PAGE) return features;
  }
}

async function page(layer: string, bbox: string, start: number): Promise<Page> {
  const service = OWN_SERVICE[layer] ?? "strassenbefahrung";
  const url = `${SERVICE}${service}?service=WFS&version=2.0.0&request=GetFeature&outputFormat=application/json&srsName=EPSG:4326` +
    `&typeNames=${service}:${layer}&count=${PAGE}&startIndex=${start}&bbox=${bbox},urn:ogc:def:crs:EPSG::4326`;
  for (let attempt = 0; ; attempt++) {
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(90_000) });
      if (!response.ok) throw new Error(`HTTP ${response.status} for ${layer}`);
      return await response.json() as Page;
    } catch (error) {
      if (attempt === 4) throw error;
      await pause(2000 * (attempt + 1));
    }
  }
}

interface Found extends OpenWay { tags: Record<string, string>; lat?: number; lon?: number; center?: { lat: number; lon: number }; geometry?: { lat: number; lon: number }[] }
async function ask(bbox: string, query: string): Promise<Found[]> {
  const data = `[out:json][timeout:120][bbox:${bbox}];${query}`;
  for (const url of OPEN_MAP) {
    const response = await fetch(url, { method: "POST", body: new URLSearchParams({ data }), headers: { "User-Agent": "city-map-bake/1.0" }, signal: AbortSignal.timeout(150_000) });
    if (response.ok) return (await response.json() as { elements: Found[] }).elements;
  }
  throw new Error("The open map does not answer.");
}

// What the open map knows and the survey does not: cycle streets, bicycle stands with their places, glass containers.
async function openMap(bbox: string): Promise<unknown[]> {
  const found = await ask(bbox, `way["bicycle_road"="yes"];out tags geom;nwr["amenity"="bicycle_parking"];out tags center;nwr["amenity"="recycling"]["recycling:glass_bottles"="yes"];out tags center;`);
  return found.flatMap(({ tags, lat, lon, center, geometry }) => {
    const at = center ?? { lat, lon }, look = tags.bicycle_road ? "cycle-street" : tags.amenity === "recycling" ? "glass" : "racks";
    // Stands in houses and yards, and other kinds than the city's bows, are no part of the street.
    if (look === "racks" && (!/^(stands|wide_stands)$/.test(tags.bicycle_parking ?? "") || tags.indoor === "yes" || /^(private|no|customers)$/.test(tags.access ?? "")) || look === "glass" && tags.location === "underground") return [];
    return [{ type: "Feature", properties: { look, places: Number(tags.capacity) || 0 },
      geometry: geometry ? { type: "LineString", coordinates: geometry.map((p) => [p.lon, p.lat]) } : { type: "Point", coordinates: [at.lon, at.lat] } }];
  });
}

if (process.argv[1]?.endsWith("city-map-bake-survey-fetch.ts")) {
  const args = process.argv.slice(2), at = args.indexOf("--bbox"), given = at < 0 ? undefined : args.splice(at, 2)[1];
  const id = args[0] ?? "berlin", folder = resolve(args[1] ?? join(".local/survey", id));
  const city = parseCityDefinition(JSON.parse(await readFile(join("packages/registry/cities", id, "city.json"), "utf8")), id);
  const boxes = city.map.fetch;
  const bbox = given ?? [Math.min(...boxes.map((b) => b[0])), Math.min(...boxes.map((b) => b[1])),
    Math.max(...boxes.map((b) => b[2])), Math.max(...boxes.map((b) => b[3]))].join(",");
  await mkdir(folder, { recursive: true });
  for (const layer of SURVEY_LAYERS) {
    const file = join(folder, layer + ".json");
    if (existsSync(file)) continue;
    const features = await every(layer, bbox);
    await writeFile(file, JSON.stringify({ type: "FeatureCollection", features }));
    console.log(layer, features.length);
  }
  if (!existsSync(join(folder, "map_extras.json"))) {
    const features = await openMap(bbox);
    await writeFile(join(folder, "map_extras.json"), JSON.stringify({ type: "FeatureCollection", features }));
    console.log("map_extras", features.length);
  }
  if (!existsSync(join(folder, "map_surfaces.json"))) {
    const features = surfaceFeatures(await ask(bbox, SURFACE_QUERY));
    await writeFile(join(folder, "map_surfaces.json"), JSON.stringify({ type: "FeatureCollection", features }));
    console.log("map_surfaces", features.length);
  }
  // The map's own roads as a layer of the same folder: city-map-trace-photo.py looks at them where the survey has none.
  const plane = cityProjection(city.map.origin), read = async (name: string): Promise<unknown> => JSON.parse(await readFile(join("packages/registry/cities", id, name), "utf8"));
  const map = decodeCityMap(id, { map: await read("map.json") as CityMapFile, settled: await read("settled.json") as SettledMap }, "kept");
  const roads = map.ways.filter(({ kind, points }) => DRIVABLE_WAYS.has(kind) && points.length > 1).map((way) => ({
    type: "Feature", properties: { half: +(wayHalfWidth(way) * CITY_UNIT).toFixed(2) },
    geometry: { type: "LineString", coordinates: way.points.map(([x, z]) => plane.unproject(x, z).reverse()) },
  }));
  await writeFile(join(folder, "map_roads.json"), JSON.stringify({ type: "FeatureCollection", features: roads }));
  await fetchYards({ folder, map, unproject: (x, z) => { const [lat, lon] = plane.unproject(x, z); return [lon, lat]; }, ask: (query) => ask(bbox, query), parks: () => every("gruenanlagen", bbox), houses: () => every("gebaeude", bbox) });
}
