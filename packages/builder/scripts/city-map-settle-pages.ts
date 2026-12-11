// Settles a paged city (docs/cities.md, "Paged cities") as one map, so two buildings either side of a page's edge are
// settled against each other as they would be in one map: every page joined in page order, settled at once, and each
// page given back the changes to its own buildings. A part settled under a building of another page keeps its own
// outline instead, so every page stands on its own. Run after city-map-bake-pages.ts; it rewrites each page's
// `settled` in place.
//   node --max-old-space-size=24000 --conditions=noopolis-source packages/builder/scripts/city-map-settle-pages.ts <id>
import { readdir, readFile, writeFile } from "node:fs/promises";
import { mergeCityMapFiles } from "../src/worlds/engines/street/layout/city-map-merge.ts";
import { cityMapSettlement } from "../src/worlds/engines/street/layout/city-map-settled-bake.ts";
import type { CityMapFiles, SettledBuilding } from "../src/worlds/engines/street/layout/city-map-settled.ts";
import { pageAt } from "../src/worlds/engines/street/layout/city-pages.ts";

const id = process.argv[2] ?? "";
const selected = process.argv[3];
const folder = new URL(`../../registry/cities/${id}/pages/`, import.meta.url);
const keys = (await readdir(folder)).filter((name) => name.endsWith(".json")).map((name) => name.slice(0, -5))
  .filter(key => !selected || pageAt(key).every((coordinate, axis) => Math.abs(coordinate - pageAt(selected)[axis]!) <= 1))
  .sort((a, b) => { const [ca, ra] = pageAt(a), [cb, rb] = pageAt(b); return ra - rb || ca - cb; });
if (selected && !keys.includes(selected)) throw Error("Unknown page " + selected);
const pages: CityMapFiles[] = [];
for (const key of keys) pages.push(JSON.parse(await readFile(new URL(key + ".json", folder), "utf8")) as CityMapFiles);
const unsettled = pages.map(({ map }): CityMapFiles => ({ map, settled: { buildings: -1, ringData: -1, changes: [] } }));
const whole = mergeCityMapFiles(unsettled, [], [0, 0, 0, 0]);
const started = performance.now(), { changes } = cityMapSettlement(id, { map: whole.map, settled: { buildings: -1, ringData: -1, changes: [] } });
console.log(`settled ${whole.settled.buildings} buildings in ${((performance.now() - started) / 1e3).toFixed(1)} s: ${changes.length} changed`);

/** The changes to buildings `from` up to `to`, as that page counts them; a reference outside it is left unchanged. */
function pageChanges(from: number, to: number): SettledBuilding[] {
  const own = (index: number): boolean => index >= from && index < to;
  return changes.filter((change) => own(change.index)).flatMap((change): SettledBuilding[] => {
    const out: SettledBuilding = { ...change, index: change.index - from };
    if (typeof change.partOf === "number") {
      if (own(change.partOf)) out.partOf = change.partOf - from;
      else delete out.partOf;
    }
    if (Array.isArray(change.parts)) out.parts = change.parts.filter(own).map((part) => part - from);
    return Object.keys(out).length > 1 ? [out] : [];
  });
}

let from = 0, crossing = 0;
for (const [i, key] of keys.entries()) {
  const page = pages[i]!, count = page.map.buildings.use.length, settled = pageChanges(from, from + count);
  crossing += changes.filter((change) => change.index >= from && change.index < from + count && typeof change.partOf === "number"
    && (change.partOf < from || change.partOf >= from + count)).length;
  page.settled = { buildings: count, ringData: page.map.buildings.rings.length, changes: settled };
  if (!selected || key === selected) await writeFile(new URL(key + ".json", folder), JSON.stringify(page) + "\n");
  from += count;
}
console.log(`${keys.length} pages settled, ${selected ?? "all"} saved, ${crossing} parts kept apart from a building of another page`);
