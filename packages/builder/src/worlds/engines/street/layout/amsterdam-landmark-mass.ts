// The masses of a landmark mapped in parts (a church's aisles, chapels and choir, a palace's wings and pavilions):
// each part's walls up to its eave where nothing of the building stands against them (above a lower neighbour's eave,
// so a high nave shows over its chapels), its roof by its shape, and a hook for what a wall stretch carries (windows,
// buttresses). World units; the landmark gives the colours.
import type { CitySolids, Material } from "../../../shared/layout/city-solids.ts";
import { inFootprint, orientedBox } from "../../../shared/layout/footprint-geometry.ts";
import { cap, edgesOf, facing, hipRoof, pyramid, ridgeRoof, type Edge } from "./amsterdam-landmark-kit.ts";
import type { MapBuilding } from "./amsterdam-map-data.ts";
import type { Point2 } from "./street-path-types.ts";

export type RoofKind = "ridge" | "hip" | "pyramid" | "flat";
export interface PartRoof { kind: RoofKind; rise: number }

/** A part's walls and roof: how its roof is shaped and coloured. */
export interface MassStyle {
  roof(piece: MapBuilding): PartRoof;
  wall(piece: MapBuilding): Material;
  roofColor(piece: MapBuilding): Material;
  ridge?: Material;
  // What a wall stretch carries: the edge, the height its free wall runs from and to, the part, and whether the edge
  // is a gable end (across the ridge) whose gable rises over the eave.
  dress?(m: CitySolids, e: Edge, from: number, to: number, piece: MapBuilding, gable: boolean): void;
}

/** How a mapped roof shape draws, with a rise that leaves `minWall` of wall under it. */
export function mappedRoof(piece: MapBuilding, steep = .9, minWall = 1.5): PartRoof {
  const { lo, hi } = orientedBox(piece.rings[0] ?? []), short = hi[1] - lo[1], room = Math.max(0, piece.top - piece.base - minWall);
  switch (piece.roof) {
    case "gabled": case "gambrel": case "mansard": return { kind: "ridge", rise: Math.min(room, short * steep) };
    case "hipped": return { kind: "hip", rise: Math.min(room, short * steep * .8) };
    case "pyramidal": case "dome": case "round": return { kind: "pyramid", rise: Math.min(room, short * steep * 1.2) };
    default: return { kind: "flat", rise: 0 };
  }
}

/** The height a part's walls reach under its roof. */
export const eaveOfPart = (piece: MapBuilding, style: MassStyle): number => piece.top - style.roof(piece).rise;

// Whether an edge runs across the part's ridge (a gable end).
function gableEnd(piece: MapBuilding, e: Edge): boolean {
  const { u } = orientedBox(piece.rings[0] ?? []);
  return Math.abs(e.u[0] * u[0] + e.u[1] * u[1]) < .5;
}

/** Each part's free walls, its dress and its roof. */
export function drawMass(m: CitySolids, pieces: readonly MapBuilding[], style: MassStyle): void {
  const eaves = new Map(pieces.map((piece) => [piece, eaveOfPart(piece, style)]));
  // How high the building stands just outside a wall: the tallest other part there, to its eave.
  const against = (p: Point2, self: MapBuilding): number => Math.max(0, ...pieces
    .filter((other) => other !== self && other.base <= self.base + .3 && inFootprint(p, other.rings)).map((other) => eaves.get(other)!));
  for (const piece of pieces) {
    const eave = eaves.get(piece)!, roof = style.roof(piece), wall = style.wall(piece);
    for (const e of edgesOf(piece.rings[0] ?? [], .05)) {
      const mid: Point2 = [(e.a[0] + e.b[0]) / 2 + e.n[0] * .15, (e.a[1] + e.b[1]) / 2 + e.n[1] * .15];
      const from = Math.max(piece.base, against(mid, piece));
      if (from >= eave - 1e-3) continue;
      m.face([[e.a[0], from, e.a[1]], [e.b[0], from, e.b[1]], [e.b[0], eave, e.b[1]], [e.a[0], eave, e.a[1]]], wall, facing(e.n));
      style.dress?.(m, e, from, eave, piece, roof.kind === "ridge" && gableEnd(piece, e));
    }
    const ring = piece.rings[0] ?? [], color = style.roofColor(piece);
    if (roof.kind === "ridge") ridgeRoof(m, ring, eave, roof.rise, color, wall, style.ridge);
    else if (roof.kind === "hip") hipRoof(m, ring, eave, roof.rise, color);
    else if (roof.kind === "pyramid") pyramid(m, ring, eave, eave + roof.rise, color);
    else cap(m, ring, eave, color);
  }
}
