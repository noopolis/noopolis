// The masses of a landmark mapped in parts (a church's aisles, chapels and choir, a palace's wings and pavilions):
// each part's walls up to its eave where nothing of the building stands against them (above a lower neighbour's eave,
// so a high nave shows over its chapels), its roof by its shape, and a hook for what a wall stretch carries (windows,
// buttresses). World units; the landmark gives the colours.
import type { CitySolids, Material } from "../../../shared/layout/index.ts";
import { inFootprint, orientedBox } from "../../../shared/layout/index.ts";
import { cap, edgesOf, facing, hipRoof, pyramid, ridgeRoof, type Edge } from "./amsterdam-landmark-kit.ts";
import type { MapBuilding } from "./city-map-data.ts";
import { CRACK } from "./city-map-parts-outline.ts";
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

// How far out from a wall the parts against it are looked for (half the widest crack the floors close over, so a
// wall across a crack stands on one side only), the shortest edge drawn, and the shortest stretch of a wall that
// carries its dress.
const OUT = CRACK / 2, SHORTEST = .05, STRETCH = .3;

// Where along an edge the lines just outside it cross another part's outline: where what stands against it changes,
// and where a crack along it the floors close over begins or ends.
function crossings(e: Edge, others: readonly MapBuilding[]): number[] {
  const found: number[] = [];
  for (const out of [OUT, CRACK]) {
    const [ax, az] = [e.a[0] + e.n[0] * out, e.a[1] + e.n[1] * out];
    for (const other of others) for (const ring of other.rings) ring.forEach((c, i) => {
      const d = ring[(i + 1) % ring.length]!, sx = d[0] - c[0], sz = d[1] - c[1], cross = e.u[0] * sz - e.u[1] * sx;
      if (Math.abs(cross) < 1e-9) return;
      const t = ((c[0] - ax) * sz - (c[1] - az) * sx) / cross, s = ((c[0] - ax) * e.u[1] - (c[1] - az) * e.u[0]) / cross;
      if (t > 0 && t < e.length && s >= 0 && s <= 1) found.push(t);
    });
  }
  return found;
}

/** An edge cut into the stretches with the same height of the building standing against them, each with that height.
 *  A stretch along a crack the floors close over stays apart from one past it, which stands outside the floor. */
export function wallStretches(e: Edge, others: readonly MapBuilding[], against: (p: Point2) => number): { e: Edge; from: number }[] {
  const cuts = [0, ...crossings(e, others).sort((p, q) => p - q), e.length].filter((t, i, all) => i === 0 || t - all[i - 1]! >= SHORTEST);
  if (e.length - cuts.at(-1)! > 1e-9) cuts[cuts.length - 1] = e.length;
  const out = cuts.slice(1).map((t1, i) => {
    const t0 = cuts[i]!, t = (t0 + t1) / 2, at = (d: number): Point2 => [e.a[0] + e.u[0] * t + e.n[0] * d, e.a[1] + e.u[1] * t + e.n[1] * d];
    return { from: against(at(OUT)), crack: others.some((other) => inFootprint(at(CRACK), other.rings)), t0, t1 };
  });
  const joined = out.filter((s, i) => {
    const next = out[i + 1];
    // A stretch along a crack stands inside the floor and one past it outside: they stay apart for the cut.
    if (next && Math.abs(next.from - s.from) < 1e-6 && next.crack === s.crack) [next.t0, s.t1] = [s.t0, s.t0];
    return s.t1 > s.t0;
  });
  return joined.map(({ from, t0, t1 }) => {
    const a: Point2 = [e.a[0] + e.u[0] * t0, e.a[1] + e.u[1] * t0], b: Point2 = [e.a[0] + e.u[0] * t1, e.a[1] + e.u[1] * t1];
    return { e: { a, b, length: t1 - t0, u: e.u, n: e.n }, from };
  });
}

/** Each part's free walls, its dress and its roof. A wall runs down to the ground, or to the eave of a lower part
 *  standing against it, stretch by stretch: a chapel against part of a nave's wall leaves the rest of it whole. */
export function drawMass(m: CitySolids, pieces: readonly MapBuilding[], style: MassStyle): void {
  const eaves = new Map(pieces.map((piece) => [piece, eaveOfPart(piece, style)]));
  for (const piece of pieces) {
    const eave = eaves.get(piece)!, roof = style.roof(piece), wall = style.wall(piece);
    const others = pieces.filter((other) => other !== piece && other.base <= piece.base + .3);
    // How high the building stands just outside a wall: the tallest other part there, to its eave.
    const against = (p: Point2): number => Math.max(piece.base, ...others.filter((other) => inFootprint(p, other.rings)).map((other) => eaves.get(other)!));
    for (const edge of edgesOf(piece.rings[0] ?? [], SHORTEST)) for (const { e, from } of wallStretches(edge, others, against)) {
      if (from >= eave - 1e-3) continue;
      m.face([[e.a[0], from, e.a[1]], [e.b[0], from, e.b[1]], [e.b[0], eave, e.b[1]], [e.a[0], eave, e.a[1]]], wall, facing(e.n));
      if (e.length >= STRETCH) style.dress?.(m, e, from, eave, piece, roof.kind === "ridge" && gableEnd(piece, edge));
    }
    const ring = piece.rings[0] ?? [], color = style.roofColor(piece);
    if (roof.kind === "ridge") ridgeRoof(m, ring, eave, roof.rise, color, wall, style.ridge);
    else if (roof.kind === "hip") hipRoof(m, ring, eave, roof.rise, color);
    else if (roof.kind === "pyramid") pyramid(m, ring, eave, eave + roof.rise, color);
    else cap(m, ring, eave, color);
  }
}
