// The shell of a map building mapped in parts (the Waag's hall and towers, a church's nave and spire), opened for a
// look inside: each part's walls where they face out of the whole, its mapped roof (a pyramid on a tower, a ridge on
// a gabled hall, flat otherwise) and, for a part standing on the others (a lantern on the roof), all its walls.
// Parts on the ground keep their walls up to the top floor's ceiling at least, so no roof lies across a floor.
import type { CitySolids, Material } from "../../../shared/layout/city-solids.ts";
import { earClip, inFootprint, orientedBox, ringArea } from "../../../shared/layout/footprint-geometry.ts";
import type { MapBuilding } from "./amsterdam-map-data.ts";
import type { Point2, Point3 } from "./street-path-types.ts";

const POINTED = new Set(["pyramidal", "dome", "round"]), RIDGED = new Set(["gabled", "hipped", "gambrel", "mansard"]);
// How far over the lowest part's foot a part must start to stand on the others.
const RAISED = 0.3;

type Roof = { kind: "flat" } | { kind: "pointed"; apex: Point2 } | { kind: "ridged"; box: ReturnType<typeof orientedBox> };
interface PartShape { roof: Roof; rise: number }

function shapeOf(piece: MapBuilding): PartShape {
  const outer = piece.rings[0] ?? [], height = piece.top - piece.base;
  if (POINTED.has(piece.roof) && outer.length >= 3) {
    let x = 0, z = 0;
    for (const p of outer) [x, z] = [x + p[0] / outer.length, z + p[1] / outer.length];
    return { roof: { kind: "pointed", apex: [x, z] }, rise: Math.min(height * 0.45, 6 * Math.sqrt(ringArea(outer) / Math.PI)) };
  }
  if (RIDGED.has(piece.roof) && outer.length >= 3) {
    const box = orientedBox(outer);
    return { roof: { kind: "ridged", box }, rise: Math.min(1.15 * (box.hi[1] - box.lo[1]) / 2, 1.8, height * 0.4) };
  }
  return { roof: { kind: "flat" }, rise: 0 };
}

/** The height a part's walls reach under its roof. */
export const partEave = (piece: MapBuilding): number => piece.top - shapeOf(piece).rise;

/** Whether a part stands on others rather than on the ground. */
export const standsOn = (piece: MapBuilding, pieces: readonly MapBuilding[]): boolean =>
  piece.base > Math.min(...pieces.map((other) => other.base)) + RAISED;

/** The parts' walls and roofs, ground parts' walls reaching `ceiling` at least. */
export function drawParts(m: CitySolids, b: MapBuilding, pieces: readonly MapBuilding[], ceiling: number,
  paint: (piece: MapBuilding) => [wall: Material, roof: Material]): void {
  for (const piece of pieces) {
    const [wall, roof] = paint(piece), shape = shapeOf(piece), raised = standsOn(piece, pieces);
    const eave = raised ? piece.top - shape.rise : Math.max(piece.top - shape.rise, ceiling), top = eave + shape.rise;
    for (const ring of piece.rings) ring.forEach((a, i) => {
      const c = ring[(i + 1) % ring.length]!, length = Math.hypot(c[0] - a[0], c[1] - a[1]);
      if (length < 1e-6) return;
      const mx = (a[0] + c[0]) / 2, mz = (a[1] + c[1]) / 2, nx = (c[1] - a[1]) / length * .15, nz = -(c[0] - a[0]) / length * .15;
      // A wall between two ground parts would stand across the floors.
      if (!raised && inFootprint([mx + nx, mz + nz], b.rings) && inFootprint([mx - nx, mz - nz], b.rings)) return;
      m.face([[a[0], piece.base, a[1]], [c[0], piece.base, c[1]], [c[0], eave, c[1]], [a[0], eave, a[1]]], wall);
    });
    drawRoof(m, piece.rings[0] ?? [], shape.roof, eave, top, wall, roof);
  }
}

function drawRoof(m: CitySolids, outer: readonly Point2[], shape: Roof, eave: number, top: number, wall: Material, roof: Material): void {
  if (shape.kind === "pointed") {
    const apex: Point3 = [shape.apex[0], top, shape.apex[1]];
    outer.forEach((a, i) => {
      const c = outer[(i + 1) % outer.length]!;
      m.face([[a[0], eave, a[1]], [c[0], eave, c[1]], apex], roof);
    });
    return;
  }
  if (shape.kind === "flat" || top <= eave) {
    for (const [a, c, d] of earClip(outer)) m.face([[a[0], top, a[1]], [c[0], top, c[1]], [d[0], top, d[1]]], roof);
    return;
  }
  const { u, v, lo, hi } = shape.box, mid = (lo[1] + hi[1]) / 2;
  const p = (a: number, c: number, y: number): Point3 => [u[0] * a + v[0] * c, y, u[1] * a + v[1] * c];
  // The eave plate closes the footprint; the roof planes and gable ends stand on the oriented box.
  for (const [a, c, d] of earClip(outer)) m.face([[a[0], eave, a[1]], [c[0], eave, c[1]], [d[0], eave, d[1]]], wall);
  m.face([p(lo[0], lo[1], eave), p(hi[0], lo[1], eave), p(hi[0], mid, top), p(lo[0], mid, top)], roof);
  m.face([p(lo[0], hi[1], eave), p(lo[0], mid, top), p(hi[0], mid, top), p(hi[0], hi[1], eave)], roof);
  for (const end of [lo[0], hi[0]]) m.face([p(end, lo[1], eave), p(end, hi[1], eave), p(end, mid, top)], wall);
}
