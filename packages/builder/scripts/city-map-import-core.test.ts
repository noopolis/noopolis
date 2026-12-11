import { expect, test } from "vitest";
import { importBuildings, importTrees, localMetres, nearIndex, ringIndex, storeyBand } from "./city-map-import-core.ts";
import type { ShapeRecord } from "./city-map-shapefile.ts";

const frame = localMetres([-34.608, -58.421]);
const spec = { kind: "buildings", url: "https://example.org/t.zip", file: "t/t.shp", height: "altura", lot: "smp", attribution: "Survey" } as const;
// A lot's volume as a shapefile writes it: [lon, lat] points wound clockwise, from metres east and north of the origin.
const volume = (x0: number, y0: number, x1: number, y1: number, altura: string, smp = "1-1-1"): ShapeRecord => ({
  rings: [[[x0, y0], [x0, y1], [x1, y1], [x1, y0]].map(([x, y]) => { const g = frame.from([x!, y!]); return [g.lon, g.lat] as [number, number]; })],
  fields: { altura, smp },
});

test("joins a lot's touching volumes of one storey band and keeps a taller volume as its own building", () => {
  const out = importBuildings([
    volume(0, 0, 8.66, 12, "8.4"), volume(0, 12, 8.66, 30, "11.2"), // the front house: three and four storeys, one band
    volume(0, 30, 8.66, 40, "2.8"), // the back room: one storey
    volume(0, 40, 8.66, 41, "2.8"), // a sliver: under 8 m², left out
    volume(8.66, 0, 17.3, 20, "30.1", "1-1-2"), // the next lot's tower
    volume(20, 0, 21, 25, "5.6", "1-1-3"), // 25 m² but a metre wide: a party wall's strip, left out
  ], spec, frame, () => false, -1);
  const heights = out.map((e) => e.tags["height"]).sort();
  expect(heights).toEqual(["11.2", "2.8", "30.1"]);
  expect(out.every((e) => e.type === "way" && e.nodes.length === 5 && e.nodes[0] === e.nodes.at(-1))).toBe(true);
  expect(new Set(out.map((e) => e.id)).size).toBe(3);
});

test("leaves out volumes OpenStreetMap already maps and trees it already has", () => {
  const mapped = ringIndex([[[-1, -1], [10, -1], [10, 13], [-1, 13]]]);
  expect(importBuildings([volume(0, 0, 8.66, 12, "8.4"), volume(0, 20, 8.66, 30, "8.4", "1-1-9")], spec, frame, mapped, -1)).toHaveLength(1);
  const near = nearIndex([[0, 0]], 1.5);
  const g = (x: number, y: number) => frame.from([x, y]);
  const rows = [{ long: String(g(0.5, 0).lon), lat: String(g(0.5, 0).lat), sp: "Platanus x acerifolia" },
    { long: String(g(9, 0).lon), lat: String(g(9, 0).lat), sp: "Fraxinus pennsylvanica" }, { long: "", lat: "", sp: "" }];
  const trees = importTrees(rows, { kind: "trees", url: "https://example.org/a.csv", file: "a.csv", lon: "long", lat: "lat", species: "sp", attribution: "Census" },
    frame, () => true, near, -10);
  expect(trees.map((t) => [t.type, t.tags["natural"], t.tags["species"]])).toEqual([["node", "tree", "Fraxinus pennsylvanica"]]);
});

test("storey bands keep one and two storeys apart and group taller ones", () => {
  expect([1, 2, 3, 4, 5, 7, 8, 11, 12, 30].map(storeyBand)).toEqual([1, 2, 3, 3, 5, 5, 8, 8, 12, 12]);
});
