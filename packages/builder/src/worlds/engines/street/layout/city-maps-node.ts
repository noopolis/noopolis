// The baked city maps in Node (the CLI, the folder server and tests): read at once. Browsers resolve #city-maps to
// city-maps-browser.ts, which downloads each city's map in a chunk of its own on first use.
import { files as amsterdam } from "./city-map-files-amsterdam.ts";
import { files as florence } from "./city-map-files-florence.ts";
import { files as paris } from "./city-map-files-paris.ts";
import { files as berlin } from "./city-map-files-berlin.ts";
import { files as tokyo } from "./city-map-files-tokyo.ts";
import { files as rome } from "./city-map-files-rome.ts";
import { files as athens } from "./city-map-files-athens.ts";
import { files as pompeii } from "./city-map-files-pompeii.ts";
import { files as evian } from "./city-map-files-evian.ts";
import { files as doral } from "./city-map-files-doral.ts";
import { files as newYork } from "./city-map-files-new-york.ts";
import { files as berlinZehlendorf } from "./city-map-files-berlin-zehlendorf.ts";
import { files as amsterdamNdsm } from "./city-map-files-amsterdam-ndsm.ts";
import { files as buenosAiresAlmagro } from "./city-map-files-buenos-aires-almagro.ts";
import { cityFolder } from "./city-data-choice.ts";
import type { CityDetailMode } from "./city-opening-details.ts";
import type { CityMapFiles } from "./city-map-settled.ts";

export { loadCityOverviewFile, loadCityPageFiles, loadCityRoofFaces, pagedText, providePagedText } from "./city-page-files-node.ts";

const files: Record<string, CityMapFiles> = {
  amsterdam, florence, paris, berlin, tokyo, rome, athens, pompeii, evian, doral,
  "new-york": newYork, "berlin-zehlendorf": berlinZehlendorf, "amsterdam-ndsm": amsterdamNdsm,
  "buenos-aires-almagro": buenosAiresAlmagro,
};

export const cityMapFilesSynchronous = true;
export const cityMapFiles = (id: string): CityMapFiles | undefined => files[cityFolder(id)];
export const offlineCityMapText: (id: string) => string | null = () => null;
export const provideCityMapFiles: (id: string, text: string) => void = () => {};
export const loadCityMapFiles: (id: string, prioritizeGround?: boolean, detail?: CityDetailMode) => Promise<CityMapFiles> = (id) => {
  const found = cityMapFiles(id);
  return found ? Promise.resolve(found) : Promise.reject(Error("No baked map for " + id + "."));
};

/** Sets a city's files to a working map joined from its pages (city-paged.ts). */
export function setCityMapFiles(id: string, joined: CityMapFiles): void {
  files[id] = joined;
}

/** Node keeps statically imported maps resident; browser release is a no-op here. */
export const releaseCityMapFiles: (keepId?: string) => void = () => {};
