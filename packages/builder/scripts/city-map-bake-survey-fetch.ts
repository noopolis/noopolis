// Fetches a city's open street survey (Berlin: Straßenbefahrung, WFS) for the baked street surfaces:
// one GeoJSON file per layer, paged, one request at a time with a pause between requests.
// Caches in .local/survey/<cityId>/ (gitignored) unless a folder is given.
// Usage:
//   node --conditions=noopolis-source packages/builder/scripts/city-map-bake-survey-fetch.ts berlin [folder] [--bbox south,west,north,east]
import { existsSync } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { parseCityDefinition } from "@noopolis/model";

const SERVICE = "https://gdi.berlin.de/services/wfs/";
const PAGE = 2000, PAUSE_MS = 600;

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

async function page(layer: string, bbox: string, start: number): Promise<Page> {
  const service = layer === "beleuchtung" ? layer : "strassenbefahrung";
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
    const features: unknown[] = [];
    for (;;) {
      const got = await page(layer, bbox, features.length);
      features.push(...got.features);
      await pause(PAUSE_MS);
      if (got.features.length < PAGE) break;
    }
    await writeFile(file, JSON.stringify({ type: "FeatureCollection", features }));
    console.log(layer, features.length);
  }
}
