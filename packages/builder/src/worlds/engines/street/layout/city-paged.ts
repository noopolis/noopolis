// A paged city (docs/cities.md, "Paged cities"): too large for one map, it is baked as square pages and an overview.
// A world is laid out on its working map, the pages its society needs joined into one: the pages under its map area,
// else under the areas its districts are named for, else under the area where visitors arrive. The rest of the city is
// the overview from afar and pages streamed in by the view as the camera comes near (three/city-paged-backdrop.ts).
import { insideRing, type Society } from "@noopolis/model";
import { cityMapFiles, loadCityOverviewFile, loadCityPageFiles, pagedText, providePagedText, setCityMapFiles } from "#city-maps";
import { decodeCityMapSliced, type CityMap } from "./city-map-data.ts";
import { clipPolygonPieces, signedArea } from "./city-map-clip.ts";
import { mergeCityMapFiles } from "./city-map-merge.ts";
import { decodeOverview, type CityOverview } from "./city-overview-format.ts";
import { pageBox, pagesInBox } from "./city-pages.ts";
import type { City } from "./city-registry.ts";
import type { Point2 } from "./street-path-types.ts";

// The most pages a working map joins (about 13 km²): a larger area keeps those nearest its middle.
export const MAX_WORKING_PAGES = 36;

export const isPaged = (city: City): boolean => !!city.definition.map.pages;

const overviews = new Map<string, CityOverview>(), overviewLoads = new Map<string, Promise<CityOverview>>();

/** A paged city's overview, once loaded. */
export const cityOverview = (id: string): CityOverview | undefined => overviews.get(id);

/** Loads and decodes a paged city's overview. */
export function loadCityOverview(id: string): Promise<CityOverview> {
  const known = overviews.get(id);
  if (known) return Promise.resolve(known);
  let loading = overviewLoads.get(id);
  if (!loading) {
    loading = loadCityOverviewFile(id).then((file) => {
      const overview = decodeOverview(file);
      overviews.set(id, overview);
      return overview;
    }).finally(() => overviewLoads.delete(id));
    overviewLoads.set(id, loading);
  }
  return loading;
}

/** The rings a design's world sits in on a paged city: its map area, its districts' areas, or the arrival's district. */
export function workingRings(city: City, project: Society): Point2[][] {
  const area = project.mapArea;
  if (area && "polygon" in area) return [area.polygon.map((point) => city.projection.point(point))];
  const byId = new Map(city.areas.filter((each) => each.ring.length >= 3 && each.role !== "extent").map((each) => [each.id, each.ring]));
  if (area) return byId.has(area.area) ? [byId.get(area.area)!] : [];
  const named = (project.districts ?? []).flatMap((district): Point2[][] => { const ring = byId.get(district.id); return ring ? [ring] : []; });
  if (named.length) return named;
  const home = city.areas.find((each) => each.role === "district" && each.ring.length >= 3 && insideRing(city.arrival, each.ring));
  return home ? [home.ring] : [];
}

const ringBox = (ring: readonly Point2[]): [number, number, number, number] => {
  let l = Infinity, r = -Infinity, n = Infinity, f = -Infinity;
  for (const [x, z] of ring) [l, r, n, f] = [Math.min(l, x), Math.max(r, x), Math.min(n, z), Math.max(f, z)];
  return [l, r, n, f];
};

/** The pages a design's working map joins, in reading order. */
export function workingPages(city: City, overview: CityOverview, project: Society): string[] {
  const present = new Set(overview.pages.keys()), keys = new Set<string>();
  const rings = workingRings(city, project);
  for (const ring of rings)
    for (const key of pagesInBox(overview.grid, present, ringBox(ring))) {
      const [column = 0, row = 0] = key.split("-").map(Number), [l, r, n, f] = pageBox(overview.grid, column, row);
      if (clipPolygonPieces(signedArea(ring) > 0 ? ring : [...ring].reverse(), [[l, n], [r, n], [r, f], [l, f]], true).length) keys.add(key);
    }
  if (!keys.size) for (const key of pagesInBox(overview.grid, present, ringBox([city.arrival]))) keys.add(key);
  const middle = rings.length ? ringBox(rings.flat()) : ringBox([city.arrival]);
  const [mx, mz] = [(middle[0] + middle[1]) / 2, (middle[2] + middle[3]) / 2];
  const distance = (key: string): number => {
    const [column = 0, row = 0] = key.split("-").map(Number), [l, r, n, f] = pageBox(overview.grid, column, row);
    return Math.hypot((l + r) / 2 - mx, (n + f) / 2 - mz);
  };
  const kept = [...keys].sort((a, b) => distance(a) - distance(b) || a.localeCompare(b)).slice(0, MAX_WORKING_PAGES);
  const order = (key: string): number => { const [column = 0, row = 0] = key.split("-").map(Number); return row * overview.grid.columns + column; };
  return kept.sort((a, b) => order(a) - order(b));
}

// The pages each paged city's working map now joins.
const working = new Map<string, string>();

/** The pages a paged city's working map joins now, or none. */
export const workingPageKeys = (id: string): readonly string[] => working.get(id)?.split(",") ?? [];

/** Whether a paged city's working map already joins the pages a design needs. */
export function workingReady(city: City, project: Society): boolean {
  const overview = overviews.get(city.id);
  return !!overview && working.get(city.id) === workingPages(city, overview, project).join(",");
}

/** Loads the pages a design needs and makes them the city's working map; await loadCityMap(id) after. */
export async function loadWorkingMap(city: City, project: Society): Promise<void> {
  const overview = await loadCityOverview(city.id);
  const keys = workingPages(city, overview, project), joined = keys.join(",");
  if (working.get(city.id) === joined) {
    if (cityMapFiles(city.id)) return;
    working.delete(city.id); // Another city opened meanwhile and let the files go (releaseCityMaps).
  }
  // A page the offline file leaves out is left out of the working map too.
  const loaded = await Promise.allSettled(keys.map((key) => loadCityPageFiles(city.id, key)));
  // The preview and layout share the page requests. Keep the first published map and its decoded geometry.
  if (working.get(city.id) === joined) return;
  const pages = loaded.flatMap((each) => each.status === "fulfilled" ? [each.value] : []);
  if (!pages.length) throw Error("No page of " + city.id + " could be loaded.");
  const boxes = keys.map((key) => { const [column = 0, row = 0] = key.split("-").map(Number); return pageBox(overview.grid, column, row); });
  const bounds = [Math.min(...boxes.map((b) => b[0])), Math.max(...boxes.map((b) => b[1])), Math.min(...boxes.map((b) => b[2])), Math.max(...boxes.map((b) => b[3]))];
  const square: Point2[] = [[bounds[0]!, bounds[2]!], [bounds[1]!, bounds[2]!], [bounds[1]!, bounds[3]!], [bounds[0]!, bounds[3]!]];
  const land = clipPolygonPieces(overview.outline, square, true).sort((a, b) => Math.abs(signedArea(b)) - Math.abs(signedArea(a)))[0] ?? square;
  setCityMapFiles(city.id, mergeCityMapFiles(pages, land, bounds));
  working.set(city.id, joined);
}

/** One page of a paged city, loaded and decoded on its own (a few milliseconds a task on a browser's main thread). */
export async function loadCityPage(id: string, key: string): Promise<CityMap | undefined> {
  return decodeCityMapSliced(id, await loadCityPageFiles(id, key));
}

/** In the offline file, the texts of a paged city's overview and the pages a design's working map joins, by name, for
 *  a worker that cannot read the page's document; null outside it. */
export function offlinePagedTexts(city: City, project: Society): Record<string, string> | null {
  const name = city.id + ".overview", text = pagedText(name);
  if (text === null) return null;
  const overview = overviews.get(city.id) ?? decodeOverview(JSON.parse(text) as Parameters<typeof decodeOverview>[0]);
  const texts: Record<string, string> = { [name]: text };
  for (const key of workingPages(city, overview, project)) {
    const page = pagedText(city.id + ".page." + key);
    if (page !== null) texts[city.id + ".page." + key] = page;
  }
  return texts;
}

/** Hands a worker the texts offlinePagedTexts read. */
export function providePagedTexts(texts: Readonly<Record<string, string>>): void {
  for (const [name, text] of Object.entries(texts)) providePagedText(name, text);
}
