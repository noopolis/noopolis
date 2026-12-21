import assert from "node:assert/strict";
import { test } from "vitest";
import { TREE_KINDS } from "../src/worlds/engines/street/layout/city-tree-species.ts";
import { bakeTrees } from "./city-map-bake-trees-core.ts";
import { registerPage } from "./city-map-bake-trees-format.ts";

const wfs = {
  features: [
    { id: "strassenbaeume.1", geometry: { coordinates: [13.398, 52.5178] },
      properties: { gisid: "00008100_0014f258", art_bot: "Platanus acerifolia", gattung: "Platanus", baumhoehe: 18, pflanzjahr: "1933" } },
    { id: "anlagenbaeume.2", geometry: { coordinates: [13.4, 52.52] }, properties: { gisid: "x2", art_bot: null, gattung: "Quercus", baumhoehe: null } },
    { id: "anlagenbaeume.3", geometry: { coordinates: [13.41, 52.52] }, properties: { gisid: "x3", art_bot: "Unbekannt", baumhoehe: 0 } },
    { geometry: {}, properties: { gisid: "no place" } },
  ],
  links: [{ rel: "next", href: "https://example.org/wfs?STARTINDEX=5000" }],
};

test("a WFS page reads Berlin's botanical name or genus, height in metres and the next page", () => {
  const page = registerPage("wfs", wfs);
  assert.equal(page.next, "https://example.org/wfs?STARTINDEX=5000");
  assert.deepEqual(page.trees.map((t) => [t.id, t.species, t.heightM, t.year]),
    [["00008100_0014f258", "Platanus acerifolia", 18, 1933], ["x2", "Quercus", undefined, 0], ["x3", "Unbekannt", undefined, 0]]);
});

test("a register height in metres wins over a height class, and Berlin's oaks and unknowns keep their own kinds", () => {
  const baked = bakeTrees(registerPage("wfs", wfs).trees, [], (lat, lon) => [lon * 100, lat * 100], () => true);
  assert.deepEqual(baked.kind.map((k) => TREE_KINDS[k]), ["plane", "oak", "unknown"]);
  assert.deepEqual(baked.height, [18, 0, 0]);
});

test("a DSO page reads Amsterdam's height class and follows its _links", () => {
  const page = registerPage("dso", { features: [{ geometry: { coordinates: [4.9, 52.37] },
    properties: { id: 7, soortnaam: "Ulmus hollandica 'Vegeta'", boomhoogteklasseActueel: "c. 9 tot 12 m.", jaarVanAanleg: 1990 } }],
  _links: [{ rel: "next", href: "n" }] });
  assert.deepEqual(page, { trees: [{ id: 7, lon: 4.9, lat: 52.37, species: "Ulmus hollandica 'Vegeta'", height: "c. 9 tot 12 m.", year: 1990 }], next: "n" });
});
