// The single-file build's maps in a worker, which is handed each city's text once and has nowhere to fetch it again.
import assert from "node:assert/strict";
import { test, vi } from "vitest";
import { cityById } from "./city-registry.ts";
import { cityMapFiles, loadCityMapFiles, provideCityMapFiles, providePagedText, releaseCityMapFiles } from "./city-maps-browser.ts";
import { loadCityOverviewFile, loadCityPageFiles } from "./city-page-files-node.ts";
import { loadCityOverview, loadWorkingMap, workingPages } from "./city-paged.ts";
import { blankProject } from "../../../../simulation/catalog/index.ts";

vi.mock("#city-maps", () => import("./city-maps-browser.ts"));

test("a worker that compiles two cities in turn still has the map of the first", async () => {
  provideCityMapFiles("amsterdam", '{"map":"first"}');
  provideCityMapFiles("amsterdam-ndsm", '{"map":"second"}');
  for (const id of ["amsterdam", "amsterdam-ndsm", "amsterdam"]) {
    releaseCityMapFiles(id);
    assert.deepEqual(await loadCityMapFiles(id), { map: id === "amsterdam" ? "first" : "second" });
  }
  assert.equal(cityMapFiles("amsterdam-ndsm"), undefined, "only the text of the other city stays");
});

test("a paged city joins its pages again after another city had them let go", async () => {
  const city = cityById("buenos-aires"), project = blankProject("Palermo", "society", "buenos-aires", "palermo");
  providePagedText(city.id + ".overview", JSON.stringify(await loadCityOverviewFile(city.id)));
  for (const key of workingPages(city, await loadCityOverview(city.id), project))
    providePagedText(city.id + ".page." + key, JSON.stringify(await loadCityPageFiles(city.id, key)));
  await loadWorkingMap(city, project);
  const joined = cityMapFiles(city.id);
  assert.ok(joined);
  releaseCityMapFiles("amsterdam");
  await loadWorkingMap(city, project);
  assert.deepEqual(cityMapFiles(city.id)?.map.bounds, joined.map.bounds);
});
