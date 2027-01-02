import type { MapBox, MapBuilding } from "./city-map-buildings.ts";
import { boxOf } from "./city-map-plane.ts";
import { FITTED_EDGE, planeAt, REGION_STEP, type RoofModel, type RoofPiece } from "./city-map-roof-model.ts";
import { meetWalls } from "./city-map-roof-walls.ts";

const unfitted = new WeakMap<RoofModel, { model: RoofModel; box: MapBox }>();

/** Keep the baked footprint for fitting a roof when the renderer first needs its faces. */
export function fittedRoof(model: RoofModel, building: Pick<MapBuilding, "box" | "rings">): RoofModel {
  const { rings, box } = building;
  const roof: RoofModel = { ...model, edgeSlack: FITTED_EDGE };
  if (!model.pieces.some(piece => piece.region)) return roof;
  Object.defineProperty(roof, "pieces", { configurable: true, enumerable: true, get() {
    const pieces = meetWalls(model, rings).pieces;
    Object.defineProperty(roof, "pieces", { configurable: true, enumerable: true, writable: true, value: pieces });
    unfitted.delete(roof);
    return pieces;
  } });
  unfitted.set(roof, { model, box });
  return roof;
}

/** A fitted roof that keeps its faces only while somebody uses them: `read` unpacks them again from the file's numbers.
 *  Unpacked, the roofs of a whole surveyed city take a hundred megabytes. */
export function heldRoof(read: () => RoofModel, base: number, building: MapBuilding): RoofModel {
  const { rings } = building;
  let held: WeakRef<RoofPiece[]> | undefined;
  return { base, edgeSlack: FITTED_EDGE, get pieces() {
    let pieces = held?.deref();
    if (!pieces) held = new WeakRef(pieces = meetWalls(read(), rings).pieces);
    return pieces;
  } };
}

// A piece lies below each plane. A plane reaches its maximum at a corner of the box.
function reaches(piece: RoofPiece, [l, r, n, f]: MapBox, pad: number, high: number): boolean {
  return piece.planes.every(p => planeAt(p, p.gx >= 0 ? r + pad : l - pad, p.gz >= 0 ? f + pad : n - pad) >= high);
}

// Reject low roofs before fitting them, then check steep slopes within each fitted region.
export function couldTop(model: RoofModel, box: MapBox, high: number): boolean {
  if (model.base >= high) return true;
  const source = unfitted.get(model);
  let [left, right, near, far] = box;
  if (source) {
    left = Math.min(left, source.box[0]); right = Math.max(right, source.box[1]);
    near = Math.min(near, source.box[2]); far = Math.max(far, source.box[3]);
  }
  const pieces = (source?.model ?? model).pieces;
  for (const piece of pieces) for (const [x, z] of piece.region ?? []) {
    left = Math.min(left, x); right = Math.max(right, x);
    near = Math.min(near, z); far = Math.max(far, z);
  }
  // Fitting includes footprint corners and shifts a hull corner by at most one grid step.
  const pad = source ? REGION_STEP : 0;
  const bounds: MapBox = [left, right, near, far];
  if (!pieces.some(piece => reaches(piece, bounds, pad, high))) return false;
  // A steep dormer can project far above the ridge outside its own region.
  return model.pieces.some(piece => piece.region && model.edgeSlack !== undefined
    ? reaches(piece, boxOf(piece.region), model.edgeSlack, high)
    : reaches(piece, bounds, pad, high));
}
