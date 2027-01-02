import { cityAssetUrl } from "./city-page-files-browser.ts";
import { parseJsonSliced } from "./city-map-json.ts";
import type { OpeningCityDetail, OpeningDetailPart, OpeningDetailStream } from "./city-opening-details.ts";

export async function loadOpeningDetail(city: string): Promise<OpeningDetailStream | undefined> {
  const running = new Map<OpeningDetailPart, Promise<OpeningCityDetail>>();
  const load = (part: OpeningDetailPart, priority?: "low"): Promise<OpeningCityDetail> => {
    const pending = running.get(part);
    if (pending) return pending;
    const url = cityAssetUrl("cities/" + city + "/opening-detail/" + part + ".json");
    if (!url) return Promise.reject(Error("City detail is unavailable."));
    const request = fetch(url, { priority: priority ?? (part === "outer" ? "low" : "auto") }).then(async (response) => {
      if (!response.ok) throw Error("City detail request failed.");
      return parseJsonSliced<OpeningCityDetail>(await response.text());
    }).catch((error: unknown) => { running.delete(part); throw error; });
    running.set(part, request);
    return request;
  };
  return load("opening").then((first) => ({ first, load }), () => undefined);
}
