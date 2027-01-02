import { loadCityPaintings } from "./ancient-painting-kit-browser.ts";
import { loadOpeningDetail } from "./city-opening-detail-browser.ts";
import type { CityDetailMode } from "./city-opening-details.ts";
// The baked city maps in the browser: fetched as lazy JSON assets from /cities/<id>/ (vite-city-maps.ts) on the
// static site and dev server, and read from inert <script type="application/json" id="noopolis-city-map-<id>"> tags
// in the single-file offline build so script parse cost and bundler heap stay flat as more cities are added.
import { cityFolder, provideMeasuredCity } from "./city-data-choice.ts";
import type { CityMapFile } from "./city-map-format.ts";
import { parseJsonSliced } from "./city-map-json.ts";
import type { CityRoofsFile } from "./city-map-roof-model.ts";
import type { CityMapFiles, SettledMap } from "./city-map-settled.ts";
import type { CityYardsFile } from "./city-map-yards.ts";
import { cityAssetUrl } from "./city-page-files-browser.ts";
import type { BakedCityTrafficFile } from "./city-traffic-format.ts";
import type { CityTransitFile } from "./city-transit-format.ts";

interface OfflineCityHost { __noopolisCityMap?: (id: string) => string | null }
interface CityAssetSpec { map: string; settled: string; transit?: string; traffic?: string; roofs?: string; houses?: string; yards?: string }
const spec = (id: string, opts: { transit?: boolean; traffic?: boolean; roofs?: boolean; houses?: boolean; yards?: boolean } = {}): CityAssetSpec => ({
  map: "cities/" + id + "/map.json",
  settled: "cities/" + id + "/settled.json",
  ...(opts.transit && { transit: "cities/" + id + "/transit.json" }),
  ...(opts.traffic && { traffic: "cities/" + id + "/traffic.json" }),
  ...(opts.roofs && { roofs: "cities/" + id + "/roofs.json" }),
  ...(opts.houses && { houses: "cities/" + id + "/house-plots.json" }),
  ...(opts.yards && { yards: "cities/" + id + "/yards.json" }),
});
const assetSpecs: Readonly<Record<string, CityAssetSpec>> = {
  amsterdam: spec("amsterdam", { transit: true, traffic: true, roofs: true, yards: true }),
  florence: spec("florence", { transit: true, traffic: true }),
  paris: spec("paris", { transit: true, traffic: true }),
  berlin: spec("berlin", { transit: true, traffic: true }),
  tokyo: spec("tokyo", { transit: true, traffic: true }),
  rome: spec("rome"),
  athens: spec("athens"),
  pompeii: spec("pompeii", { houses: true }),
  evian: spec("evian"),
  doral: spec("doral"),
  "doral-detailed": { ...spec("doral"), map: "cities/doral-detailed/map.json" },
  "new-york": spec("new-york", { transit: true, traffic: true }),
  "berlin-zehlendorf": spec("berlin-zehlendorf", { transit: true, traffic: true }),
  "amsterdam-ndsm": spec("amsterdam-ndsm", { transit: true, traffic: true }),
  "buenos-aires-almagro": spec("buenos-aires-almagro", { transit: true, traffic: true }),
};

const loaded = new Map<string, CityMapFiles>(), pending = new Map<string, Promise<CityMapFiles>>();

export const cityMapFilesSynchronous = false;
export const cityMapFiles = (id: string): CityMapFiles | undefined => loaded.get(cityFolder(id));

// The texts a worker was handed. It gets each once and cannot read the document, so they stay when a map is let go.
const given = new Map<string, string>();

/** Raw JSON text of an offline city map: handed to this worker, or embedded in offline.html; null outside it. */
export const offlineCityMapText = (id: string): string | null =>
  given.get(id) ?? (globalThis as OfflineCityHost).__noopolisCityMap?.(id) ?? null;

/** Hands a worker the raw offline city map JSON, so it never needs DOM access or inlined JS maps. */
export function provideCityMapFiles(id: string, text: string): void {
  given.set(id, text);
}

const isMainThread = (): boolean => !("importScripts" in globalThis) && "addEventListener" in globalThis;

async function fetchJson<T>(relative: string, priority: RequestPriority = "auto"): Promise<T> {
  const url = cityAssetUrl(relative);
  if (!url) throw Error("No baked city map asset: " + relative);
  const response = await fetch(url, { priority });
  if (!response.ok) throw Error("Could not fetch city map asset (" + response.status + "): " + url);
  if (isMainThread()) return await parseJsonSliced<T>(await response.text());
  return await response.json() as T;
}

export function loadCityMapFiles(city: string, prioritizeGround = false, mode?: CityDetailMode): Promise<CityMapFiles> {
  const id = cityFolder(city);
  const known = pending.get(id);
  if (known) return known;
  const paintings = isMainThread() ? loadCityPaintings(id) : undefined;
  const embedded = offlineCityMapText(id);
  const loading = embedded !== null
    ? Promise.all([
      isMainThread() ? parseJsonSliced<CityMapFiles>(embedded) : Promise.resolve().then(() => JSON.parse(embedded) as CityMapFiles),
      paintings,
    ])
      .then(
        ([files]) => { loaded.set(id, files); return files; },
        (error: unknown) => { pending.delete(id); throw error instanceof Error ? error : Error(String(error)); },
      )
    : (() => {
      const urls = assetSpecs[id];
      if (!urls) return Promise.reject(Error("No baked map for " + id + "."));
      // Request each file independently. The overview can draw without this detail while the
      // complete inputs still meet at the existing layout and simulation boundary.
      const ground = prioritizeGround ? "high" : "auto", detail = prioritizeGround ? "low" : "auto";
      const visualDetail = async (): Promise<Pick<CityMapFiles, "roofs" | "yards" | "openingDetail">> => {
        if (mode === "layout") return {};
        const openingDetail = mode === "opening" && id === "amsterdam" ? await loadOpeningDetail(id) : undefined;
        if (openingDetail) return { roofs: openingDetail.first.roofs, yards: openingDetail.first.yards, openingDetail };
        const [roofs, yards] = await Promise.all([
          urls.roofs ? fetchJson<CityRoofsFile>(urls.roofs, detail) : undefined,
          urls.yards && isMainThread() ? fetchJson<CityYardsFile>(urls.yards, detail).catch(() => undefined) : undefined,
        ]);
        return { ...(roofs && { roofs }), ...(yards && { yards }) };
      };
      return Promise.all([
        fetchJson<CityMapFile>(urls.map, ground),
        fetchJson<SettledMap>(urls.settled, ground),
        urls.transit ? fetchJson<CityTransitFile>(urls.transit).catch(() => undefined) : Promise.resolve(undefined),
        urls.traffic ? fetchJson<BakedCityTrafficFile>(urls.traffic) : Promise.resolve(undefined),
        urls.houses ? fetchJson<NonNullable<CityMapFiles["houses"]>>(urls.houses) : Promise.resolve(undefined),
        visualDetail(),
        paintings,
        id === city ? undefined : import("./doral-venue.ts").then(({ doralVenue }) => provideMeasuredCity(doralVenue)),
      ]).then(
        ([map, settled, transit, traffic, houses, details]) => {
          const files: CityMapFiles = {
            map, settled, ...(transit && { transit }), ...(traffic && { traffic }),
            ...(houses && { houses }), ...details,
          };
          loaded.set(id, files);
          return files;
        },
        (error: unknown) => {
          pending.delete(id);
          throw error;
        },
      );
    })();
  pending.set(id, loading);
  return loading;
}

export { loadCityOverviewFile, loadCityPageFiles, loadCityRoofFaces, pagedText, providePagedText } from "./city-page-files-browser.ts";

/** Sets a city's files to a working map joined from its pages (city-paged.ts). */
export function setCityMapFiles(id: string, files: CityMapFiles): void {
  loaded.set(id, files);
  pending.set(id, Promise.resolve(files));
}

/** Drops cached browser map files for departed cities so switching cities frees raw JSON heaps. */
export function releaseCityMapFiles(keepId?: string): void {
  const kept = keepId && cityFolder(keepId);
  for (const key of [...loaded.keys()]) if (key !== kept) loaded.delete(key);
  for (const key of [...pending.keys()]) if (key !== kept) pending.delete(key);
}
