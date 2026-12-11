import { describe, expect, it } from "vitest";
import { decodeRuns, encodeRun, treeCodes, type CityMapFile } from "./city-map-format.ts";
import { mergeCityMapFiles } from "./city-map-merge.ts";
import type { CityMapFiles, SettledBuilding } from "./city-map-settled.ts";
import { pageAt, pageBox, pageGrid, pageKey, pageOf, pagesInBox } from "./city-pages.ts";
import type { Point2 } from "./street-path-types.ts";

const square = (x: number, z: number, edge = 4): Point2[] => [[x, z], [x + edge, z], [x + edge, z + edge], [x, z + edge]];
const run = (...lines: Point2[][]): number[] => {
  const out: number[] = [];
  for (const line of lines) encodeRun(line, out);
  return out;
};

// A page with one ring per building, its names, a named way, a tree and a settlement change.
function page(left: number, names: string[], buildings: number, extra: Partial<CityMapFile["buildings"]>, changes: SettledBuilding[]): CityMapFiles {
  const rings: number[] = [];
  for (let i = 0; i < buildings; i++) rings.push(1, ...run(square(left + i * 5, 0)));
  return {
    map: {
      version: 1, attribution: "test", unit: 2.4, origin: [0, 0], outline: run(square(left, 0, 20)), bounds: [left, left + 20, 0, 20], names,
      buildings: { rings, use: Array(buildings).fill(0), roof: Array(buildings).fill(0), height: Array(buildings).fill(90), base: Array(buildings).fill(0),
        year: Array(buildings).fill(0), named: [], outline: [], partOf: [], ...extra },
      water: { rings: [] }, cover: { kind: [], name: [], rings: [] }, canals: { name: [], points: [] },
      ways: { kind: [0], flags: [0], layer: [0], name: [names.length - 1], width: [0], lanes: [0], points: run([[left, 1], [left + 9, 1]]) },
      rails: { kind: [], flags: [], points: [] }, trees: run([[left + 2, 2]]), stops: { kind: [], name: [], points: [] },
      furniture: { kind: [], points: [] }, barriers: { kind: [], points: [] },
    },
    settled: { buildings, ringData: rings.length, changes },
  };
}

describe("mergeCityMapFiles", () => {
  it("joins tree columns by name, leaving gaps for pages without a register", () => {
    const pages = [0, 20, 40].map(x => page(x, [], 0, {}, []));
    pages[0]!.map.treeSpecies = { names: ["ash"], kind: "0", height: "8" };
    pages[2]!.map.treeSpecies = { names: ["jacaranda"], kind: "0", height: "9" };
    const column = mergeCityMapFiles(pages, square(0, 0, 60), [0, 60, 0, 20]).map.treeSpecies!;
    expect(treeCodes(column.kind).map(code => column.names[code])).toEqual(["ash", "unknown", "jacaranda"]);
    expect(column.height).toBe("809");
  });

  it("joins pages, shifting every name and building index past the pages before", () => {
    const a = page(0, ["Rivadavia"], 1, { named: [0, 0] }, [{ index: 0, base: 4 }]);
    const b = page(20, ["Palacio", "Corrientes"], 2, { named: [1, 0], outline: [0], partOf: [1, 0] }, [{ index: 1, partOf: 0 }]);
    const { map, settled } = mergeCityMapFiles([a, b], square(0, 0, 40), [0, 40, 0, 20]);
    expect(map.names).toEqual(["Rivadavia", "Palacio", "Corrientes"]);
    expect(map.buildings.use.length).toBe(3);
    expect(map.buildings.named).toEqual([0, 0, 2, 1]);
    expect(map.buildings.outline).toEqual([1]);
    expect(map.buildings.partOf).toEqual([2, 1]);
    expect(map.ways.name).toEqual([0, 2]);
    expect(decodeRuns(map.trees)).toEqual([[[2, 2], [22, 2]]]);
    expect(settled).toEqual({ buildings: 3, ringData: map.buildings.rings.length, changes: [{ index: 0, base: 4 }, { index: 2, partOf: 1 }] });
    expect(map.bounds).toEqual([0, 40, 0, 20]);
  });
});

describe("page grid", () => {
  it("counts pages from the outline's corner snapped down to the page size", () => {
    const grid = pageGrid([[-500, -10], [900, -10], [900, 700]], 384);
    expect(grid).toEqual({ left: -768, near: -384, size: 384, columns: 5, rows: 3 });
    expect(pageOf(grid, [0, 0])).toEqual([2, 1]);
    expect(pageBox(grid, 2, 1)).toEqual([0, 384, 0, 384]);
    expect(pageAt(pageKey(3, 2))).toEqual([3, 2]);
    expect(pagesInBox(grid, new Set(["1-1", "2-1", "2-0"]), [-10, 10, 10, 20])).toEqual(["1-1", "2-1"]);
  });
});
