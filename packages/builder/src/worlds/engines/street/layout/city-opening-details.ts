import { eachRingGroup, eachRun, encodeRun, treeCode, treeCodes } from "./city-map-format.ts";
import type { Point2 } from "./street-path-types.ts";
import type { CityRoofsFile } from "./city-map-roof-parts.ts";
import type { CityYardsFile } from "./city-map-yards.ts";

export const openingDetailParts = ["opening", "left", "right", "near", "far", "outer"] as const;
export type OpeningDetailPart = (typeof openingDetailParts)[number];
const yardLayers = ["patches", "dividers", "sheds", "trees", "shrubs", "props"] as const;
type YardLayer = (typeof yardLayers)[number];

export interface OpeningCityDetail {
  roofs: CityRoofsFile;
  yards: CityYardsFile;
  order: Record<YardLayer, number[]>;
}

export type OpeningDetailDirection = Exclude<OpeningDetailPart, "opening" | "outer">;
export type CityDetailMode = "opening" | "layout";

export interface OpeningDetailStream {
  first: OpeningCityDetail;
  load(part: OpeningDetailDirection | "outer", priority?: "low"): Promise<OpeningCityDetail>;
}

interface RoofSlice {
  index: number;
  data: number[];
}

function roofSlices(file: CityRoofsFile): RoofSlice[] {
  let index = 0, at = 0;
  return file.buildings.map((delta) => {
    index += delta;
    const start = at++;
    const pieces = file.data[at++]!;
    for (let piece = 0; piece < pieces; piece++) {
      const planes = file.data[at++]!, corners = file.data[at++]!;
      at += 3 * planes + 2 * corners;
    }
    return { index, data: file.data.slice(start, at) };
  });
}

function encodeRoofs(slices: RoofSlice[], attribution: string): CityRoofsFile {
  let previous = 0;
  return {
    attribution,
    buildings: slices.map(({ index }) => { const delta = index - previous; previous = index; return delta; }),
    data: slices.flatMap(({ data }) => data),
  };
}

type YardRow = { index: number; rings: Point2[][]; numbers: number[] };

function yardRows(file: CityYardsFile): Record<YardLayer, YardRow[]> {
  const groups = (points: number[]): Point2[][] => [...eachRun(points)];
  const points = (column: number[]): Point2[][][] => (groups(column)[0] ?? []).map((p) => [[p]]);
  const rows = (items: Point2[][][], ...columns: number[][]): YardRow[] =>
    items.map((rings, index) => ({ index, rings, numbers: columns.map((col) => col[index]!) }));
  const { patches, dividers, sheds, trees, shrubs, props } = file;
  return {
    patches: rows([...eachRingGroup(patches.rings)], patches.surface, patches.color, patches.angle, patches.role),
    dividers: rows(groups(dividers.points).map((ring) => [ring]), dividers.kind, dividers.height, dividers.color),
    sheds: rows(groups(sheds.rings).map((ring) => [ring]), sheds.height, sheds.roof, sheds.roofColor, sheds.wallColor),
    trees: rows(points(trees.points), treeCodes(trees.kind), treeCodes(trees.height), treeCodes(trees.width)),
    shrubs: rows(points(shrubs.points), shrubs.radius, shrubs.height, shrubs.evergreen, shrubs.color),
    props: rows(points(props.points), props.kind, props.yaw),
  };
}

function encodeYardRows(rows: Record<YardLayer, YardRow[]>, file: CityYardsFile): CityYardsFile {
  const numbers = (layer: YardLayer, index: number): number[] => rows[layer].map((row) => row.numbers[index]!);
  const runs = (layer: "patches" | "dividers" | "sheds"): number[] => {
    const data: number[] = [];
    for (const { rings } of rows[layer]) {
      if (layer === "patches") data.push(rings.length);
      for (const ring of rings) encodeRun(ring, data);
    }
    return data;
  };
  const points = (layer: "trees" | "shrubs" | "props"): number[] => {
    const data: number[] = [];
    if (rows[layer].length) encodeRun(rows[layer].map(({ rings }) => rings[0]![0]!), data);
    return data;
  };
  return {
    version: file.version, attribution: file.attribution,
    patches: { surface: numbers("patches", 0), color: numbers("patches", 1), angle: numbers("patches", 2),
      role: numbers("patches", 3), rings: runs("patches") },
    dividers: { kind: numbers("dividers", 0), height: numbers("dividers", 1), color: numbers("dividers", 2), points: runs("dividers") },
    sheds: { height: numbers("sheds", 0), roof: numbers("sheds", 1), roofColor: numbers("sheds", 2),
      wallColor: numbers("sheds", 3), rings: runs("sheds") },
    trees: { points: points("trees"), names: file.trees.names, kind: treeCode(numbers("trees", 0)),
      height: treeCode(numbers("trees", 1)), width: treeCode(numbers("trees", 2)) },
    shrubs: { points: points("shrubs"), radius: numbers("shrubs", 0), height: numbers("shrubs", 1),
      evergreen: numbers("shrubs", 2), color: numbers("shrubs", 3) },
    props: { points: points("props"), kind: numbers("props", 0), yaw: numbers("props", 1) },
  };
}

type RoofPart = (building: number) => OpeningDetailPart;
type YardPart = (layer: YardLayer, points: readonly Point2[]) => OpeningDetailPart;

/** Each source record belongs to exactly one asset. Logical order is retained across the assets. */
export function splitOpeningDetails(
  roofs: CityRoofsFile, yards: CityYardsFile, roofPart: RoofPart, yardPart: YardPart,
): Map<OpeningDetailPart, OpeningCityDetail> {
  const roofGroups = new Map(openingDetailParts.map((part) => [part, [] as RoofSlice[]]));
  const yardGroups = new Map(openingDetailParts.map((part) => [part, {
    patches: [], dividers: [], sheds: [], trees: [], shrubs: [], props: [],
  } as Record<YardLayer, YardRow[]>]));
  for (const roof of roofSlices(roofs)) roofGroups.get(roofPart(roof.index))!.push(roof);
  const rows = yardRows(yards);
  for (const layer of yardLayers) {
    for (const row of rows[layer]) yardGroups.get(yardPart(layer, row.rings[0]!))![layer].push(row);
  }
  return new Map(openingDetailParts.map((part) => {
    const region = yardGroups.get(part)!;
    const order = Object.fromEntries(yardLayers.map((layer) => {
      let previous = 0;
      const indices = region[layer].map(({ index }) => { const delta = index - previous; previous = index; return delta; });
      return [layer, indices];
    })) as OpeningCityDetail["order"];
    return [part, { roofs: encodeRoofs(roofGroups.get(part)!, roofs.attribution), yards: encodeYardRows(region, yards), order }];
  }));
}

/** Rebuild the detail columns in survey order regardless of request completion order. */
export function joinOpeningDetails(first: OpeningCityDetail, rest: readonly OpeningCityDetail[]): Pick<OpeningCityDetail, "roofs" | "yards"> {
  if (!rest.length) return first;
  const details = [first, ...rest], roofs = details.flatMap((detail) => roofSlices(detail.roofs));
  const decoded = details.map((detail) => ({ rows: yardRows(detail.yards), order: detail.order }));
  const joined = Object.fromEntries(yardLayers.map((layer) => [layer, decoded.flatMap(({ rows, order }) => {
    let index = 0;
    return rows[layer].map((row, i) => ({ ...row, index: index += order[layer][i]! }));
  }).sort((a, b) => a.index - b.index)])) as Record<YardLayer, YardRow[]>;
  return {
    roofs: encodeRoofs(roofs.sort((a, b) => a.index - b.index), first.roofs.attribution),
    yards: encodeYardRows(joined, first.yards),
  };
}
