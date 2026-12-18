// The baked city maps in the browser: fetched as lazy JSON assets on the static site and dev server, and read from
// inert <script type="application/json" id="noopolis-city-map-<id>"> tags in the single-file offline build so script
// parse cost stays flat as more cities are added.
import amsterdamMap from "@noopolis/registry/cities/amsterdam/map.json?url";
import amsterdamSettled from "@noopolis/registry/cities/amsterdam/settled.json?url";
import amsterdamTransit from "@noopolis/registry/cities/amsterdam/transit.json?url";
import amsterdamTraffic from "@noopolis/registry/cities/amsterdam/traffic.json?url";
import amsterdamRoofs from "@noopolis/registry/cities/amsterdam/roofs.json?url";
import florenceMap from "@noopolis/registry/cities/florence/map.json?url";
import florenceSettled from "@noopolis/registry/cities/florence/settled.json?url";
import florenceTransit from "@noopolis/registry/cities/florence/transit.json?url";
import florenceTraffic from "@noopolis/registry/cities/florence/traffic.json?url";
import parisMap from "@noopolis/registry/cities/paris/map.json?url";
import parisSettled from "@noopolis/registry/cities/paris/settled.json?url";
import parisTransit from "@noopolis/registry/cities/paris/transit.json?url";
import parisTraffic from "@noopolis/registry/cities/paris/traffic.json?url";
import berlinMap from "@noopolis/registry/cities/berlin/map.json?url";
import berlinSettled from "@noopolis/registry/cities/berlin/settled.json?url";
import berlinTransit from "@noopolis/registry/cities/berlin/transit.json?url";
import berlinTraffic from "@noopolis/registry/cities/berlin/traffic.json?url";
import tokyoMap from "@noopolis/registry/cities/tokyo/map.json?url";
import tokyoSettled from "@noopolis/registry/cities/tokyo/settled.json?url";
import tokyoTransit from "@noopolis/registry/cities/tokyo/transit.json?url";
import tokyoTraffic from "@noopolis/registry/cities/tokyo/traffic.json?url";
import romeMap from "@noopolis/registry/cities/rome/map.json?url";
import romeSettled from "@noopolis/registry/cities/rome/settled.json?url";
import athensMap from "@noopolis/registry/cities/athens/map.json?url";
import athensSettled from "@noopolis/registry/cities/athens/settled.json?url";
import pompeiiHouses from "@noopolis/registry/cities/pompeii/house-plots.json?url";
import pompeiiMap from "@noopolis/registry/cities/pompeii/map.json?url";
import pompeiiSettled from "@noopolis/registry/cities/pompeii/settled.json?url";
import evianMap from "@noopolis/registry/cities/evian/map.json?url";
import evianSettled from "@noopolis/registry/cities/evian/settled.json?url";
import doralMap from "@noopolis/registry/cities/doral/map.json?url";
import doralSettled from "@noopolis/registry/cities/doral/settled.json?url";
import newYorkMap from "@noopolis/registry/cities/new-york/map.json?url";
import newYorkSettled from "@noopolis/registry/cities/new-york/settled.json?url";
import newYorkTransit from "@noopolis/registry/cities/new-york/transit.json?url";
import newYorkTraffic from "@noopolis/registry/cities/new-york/traffic.json?url";
import berlinZehlendorfMap from "@noopolis/registry/cities/berlin-zehlendorf/map.json?url";
import berlinZehlendorfSettled from "@noopolis/registry/cities/berlin-zehlendorf/settled.json?url";
import berlinZehlendorfTransit from "@noopolis/registry/cities/berlin-zehlendorf/transit.json?url";
import berlinZehlendorfTraffic from "@noopolis/registry/cities/berlin-zehlendorf/traffic.json?url";
import amsterdamNdsmMap from "@noopolis/registry/cities/amsterdam-ndsm/map.json?url";
import amsterdamNdsmSettled from "@noopolis/registry/cities/amsterdam-ndsm/settled.json?url";
import amsterdamNdsmTransit from "@noopolis/registry/cities/amsterdam-ndsm/transit.json?url";
import amsterdamNdsmTraffic from "@noopolis/registry/cities/amsterdam-ndsm/traffic.json?url";
import buenosAiresAlmagroMap from "@noopolis/registry/cities/buenos-aires-almagro/map.json?url";
import buenosAiresAlmagroSettled from "@noopolis/registry/cities/buenos-aires-almagro/settled.json?url";
import buenosAiresAlmagroTransit from "@noopolis/registry/cities/buenos-aires-almagro/transit.json?url";
import buenosAiresAlmagroTraffic from "@noopolis/registry/cities/buenos-aires-almagro/traffic.json?url";
import type { CityMapFile } from "./city-map-format.ts";
import { parseJsonSliced } from "./city-map-json.ts";
import type { CityRoofsFile } from "./city-map-roof-model.ts";
import type { CityMapFiles, SettledMap } from "./city-map-settled.ts";
import type { BakedCityTrafficFile } from "./city-traffic-format.ts";
import type { CityTransitFile } from "./city-transit-format.ts";

interface OfflineCityHost { __noopolisCityMap?: (id: string) => string | null }
const assetUrls: Readonly<Record<string, { map: string; settled: string; transit?: string; traffic?: string; roofs?: string; houses?: string }>> = {
  amsterdam: { map: amsterdamMap, settled: amsterdamSettled, transit: amsterdamTransit, traffic: amsterdamTraffic, roofs: amsterdamRoofs },
  florence: { map: florenceMap, settled: florenceSettled, transit: florenceTransit, traffic: florenceTraffic },
  paris: { map: parisMap, settled: parisSettled, transit: parisTransit, traffic: parisTraffic },
  berlin: { map: berlinMap, settled: berlinSettled, transit: berlinTransit, traffic: berlinTraffic },
  tokyo: { map: tokyoMap, settled: tokyoSettled, transit: tokyoTransit, traffic: tokyoTraffic },
  rome: { map: romeMap, settled: romeSettled },
  athens: { map: athensMap, settled: athensSettled },
  pompeii: { map: pompeiiMap, houses: pompeiiHouses, settled: pompeiiSettled },
  evian: { map: evianMap, settled: evianSettled },
  doral: { map: doralMap, settled: doralSettled },
  "new-york": { map: newYorkMap, settled: newYorkSettled, transit: newYorkTransit, traffic: newYorkTraffic },
  "berlin-zehlendorf": { map: berlinZehlendorfMap, settled: berlinZehlendorfSettled, transit: berlinZehlendorfTransit, traffic: berlinZehlendorfTraffic },
  "amsterdam-ndsm": { map: amsterdamNdsmMap, settled: amsterdamNdsmSettled, transit: amsterdamNdsmTransit, traffic: amsterdamNdsmTraffic },
  "buenos-aires-almagro": {
    map: buenosAiresAlmagroMap, settled: buenosAiresAlmagroSettled, transit: buenosAiresAlmagroTransit, traffic: buenosAiresAlmagroTraffic,
  },
};

const loaded = new Map<string, CityMapFiles>(), pending = new Map<string, Promise<CityMapFiles>>();

export const cityMapFiles = (id: string): CityMapFiles | undefined => loaded.get(id);

/** Raw JSON text of an embedded offline city map element registered by offline.html, or null outside it. */
export const offlineCityMapText = (id: string): string | null =>
  (globalThis as OfflineCityHost).__noopolisCityMap?.(id) ?? null;

/** Decodes raw offline city map JSON handed to a worker so the worker never needs DOM access or inlined JS maps. */
export function provideCityMapFiles(id: string, text: string): void {
  if (loaded.has(id)) return;
  const files = JSON.parse(text) as CityMapFiles;
  loaded.set(id, files);
  pending.set(id, Promise.resolve(files));
}

const isMainThread = (): boolean => !("importScripts" in globalThis) && "addEventListener" in globalThis;

async function fetchJson<T>(url: string): Promise<T> {
  const response = await fetch(url);
  if (!response.ok) throw Error("Could not fetch city map asset (" + response.status + "): " + url);
  if (isMainThread()) return await parseJsonSliced<T>(await response.text());
  return await response.json() as T;
}

export function loadCityMapFiles(id: string): Promise<CityMapFiles> {
  const known = pending.get(id);
  if (known) return known;
  const embedded = offlineCityMapText(id);
  const loading = embedded !== null
    ? (isMainThread() ? parseJsonSliced<CityMapFiles>(embedded) : Promise.resolve().then(() => JSON.parse(embedded) as CityMapFiles))
      .then(
        (files) => { loaded.set(id, files); return files; },
        (error: unknown) => { pending.delete(id); throw error instanceof Error ? error : Error(String(error)); },
      )
    : (() => {
      const urls = assetUrls[id];
      if (!urls) return Promise.reject(Error("No baked map for " + id + "."));
      return Promise.all([
        fetchJson<CityMapFile>(urls.map),
        fetchJson<SettledMap>(urls.settled),
        urls.transit ? fetchJson<CityTransitFile>(urls.transit).catch(() => undefined) : Promise.resolve(undefined),
        urls.traffic ? fetchJson<BakedCityTrafficFile>(urls.traffic) : Promise.resolve(undefined),
        urls.houses ? fetchJson<NonNullable<CityMapFiles["houses"]>>(urls.houses) : Promise.resolve(undefined),
        urls.roofs ? fetchJson<CityRoofsFile>(urls.roofs) : Promise.resolve(undefined),
      ]).then(
        ([map, settled, transit, traffic, houses, roofs]) => {
          const files: CityMapFiles = { map, settled, ...(transit && { transit }), ...(traffic && { traffic }), ...(houses && { houses }), ...(roofs && { roofs }) };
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

export { loadCityOverviewFile, loadCityPageFiles, pagedText, providePagedText } from "./city-page-files-browser.ts";

/** Sets a city's files to a working map joined from its pages (city-paged.ts). */
export function setCityMapFiles(id: string, files: CityMapFiles): void {
  loaded.set(id, files);
  pending.set(id, Promise.resolve(files));
}
