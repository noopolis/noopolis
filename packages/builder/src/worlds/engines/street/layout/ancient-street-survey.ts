import type { CityMap } from "./city-map-data.ts";
import { locateStreetSite, type StreetSurvey } from "./ancient-street-sites.ts";
import { pompeiiStreetData } from "./pompeii-street-sites.ts";

const cache = new WeakMap<CityMap, StreetSurvey>();

// Resolve once per baked map, including cropped maps. A city without street records
// keeps its existing renderer. A missing junction on a crop has no fallback location.
export function streetSurvey(map: CityMap): StreetSurvey | undefined {
  const data = map.city === "pompeii" ? pompeiiStreetData : undefined;
  if (!data) return;
  let survey = cache.get(map);
  if (!survey) {
    const sites = data.records().flatMap(record => locateStreetSite(map, record) ?? []);
    const rows = sites.filter(site => site.kind === "crossing");
    const waterworks = sites.filter(site => site.kind === "tower" || site.kind.endsWith("lacus"));
    survey = { sites, rows, waterworks, lines: data.lines(map), gauge: data.gauge, kerbs: data.kerbs };
    cache.set(map, survey);
  }
  return survey;
}
