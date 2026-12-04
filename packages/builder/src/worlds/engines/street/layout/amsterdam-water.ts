import { bendOffset, bendX, crossStreetHalf } from "../../../shared/layout/amsterdam-layout.ts";
import type { CanalBand, CanalBelt } from "../../../shared/layout/city-layout-types.ts";
import { StreetGraph } from "../../../shared/layout/street-paths-graph.ts";
import type { Point2, Point3, StreetStop } from "./street-path-types.ts";

export const waterLevel = .043;
export const soffitHeight = 1.12;
export const waterPoint = (canal: CanalBand, x: number, offset = 0): Point3 =>
  [x, waterLevel, canal.z + bendOffset(x) + offset];

export function bridgeClass(canal: CanalBand, x: number): string {
  if (x === canal.crossings[0]) return "bike-bridge";
  if (x === canal.crossings.at(-1)) return "access-bridge";
  return "tram-street";
}

export const crossCanalHalf = 1.65;

// The same polygons define the water in the 3D terrain and the street finder.
export function waterPolygons(belt: CanalBelt): Point2[][] {
  const polygons: Point2[][] = [];
  for (const [i, canal] of belt.canals.entries()) {
    const l = canal.left - crossCanalHalf, r = canal.right + crossCanalHalf;
    for (const [a,b] of [[l,bendX],[bendX,r]] as const) {
      const za = canal.z + bendOffset(a), zb = canal.z + bendOffset(b);
      polygons.push([[a,za-5],[b,zb-5],[b,zb+5],[a,za+5]]);
    }
    if (i) for (const x of [canal.left, canal.right]) {
      const a = x-crossCanalHalf, b = x+crossCanalHalf;
      const near = belt.canals[i-1]!.z+5, far = canal.z-5;
      polygons.push([[a,near+bendOffset(a)],[b,near+bendOffset(b)],[b,far+bendOffset(b)],[a,far+bendOffset(a)]]);
    }
  }
  return polygons;
}

export function validateBoatClearance(river: StreetGraph, vesselHeight = .78): void {
  for (const edge of river.edges) if (edge.bridgeClearance !== undefined && edge.bridgeClearance < vesselHeight)
    throw Error("Insufficient bridge clearance for canal boat at " + edge.from.join(", "));
}

export function dockSites(canal: CanalBand) {
  return [
    { x: canal.left + 3, side: -1 }, { x: canal.crossings[1]! * .48, side: 1 },
    { x: canal.right - 2.4, side: -1 },
  ];
}

export function canalWaterways(belt: CanalBelt, board: (from: Point3, to: Point3, surface: string) => void,
  stops: StreetStop[], quayOffset: number): StreetGraph {
  const river = new StreetGraph();
  for (const [i, canal] of belt.canals.entries()) {
    const docks = dockSites(canal);
    const marks = [...new Set([canal.left, canal.right, bendX, ...docks.map(d => d.x),
      ...canal.crossings.flatMap(x => [x - crossStreetHalf, x + crossStreetHalf])])].sort((a, b) => a - b);
    for (let j = 1; j < marks.length; j++) {
      const a = marks[j-1]!, b = marks[j]!;
      const bridge = canal.crossings.some(x => Math.abs((a+b)/2-x) < crossStreetHalf);
      river.link(waterPoint(canal, a), waterPoint(canal, b), "waterway", undefined,
        bridge ? { bridgeClearance: soffitHeight - waterLevel - .15 } : undefined);
    }
    for (const { x, side } of docks) {
      const ride = waterPoint(canal, x, side * 4);
      const pier: Point3 = [x, .33, ride[2] + side * .62];
      const streetX = Math.max(canal.crossings[0]! + 1.17, Math.min(x, canal.crossings.at(-1)! + 1.17));
      const sidewalk: Point3 = [streetX, .33, canal.z + side * quayOffset];
      const approach = waterPoint(canal, x, side * quayOffset);
      approach[1] = .33;
      board(sidewalk, approach, "sidewalk");
      board(approach, pier, "pier");
      board(pier, ride, "boarding");
      river.link(ride, waterPoint(canal, x), "waterway");
      stops.push({ id: "boat/" + canal.name + "/" + x, walk: pier, ride });
    }
    if (i) for (const x of [canal.left, canal.right])
      river.link(waterPoint(belt.canals[i-1]!, x), waterPoint(canal, x), "waterway");
  }
  validateBoatClearance(river);
  return river;
}
