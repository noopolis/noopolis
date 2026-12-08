// A red-lit room behind each open window: back wall, floor, sides, and a glass pane set in the opening.
import { roomsOn } from "../layout/red-window-figures.ts";
import type { MapBuilding } from "../layout/city-map-data.ts";
import type { BackdropSink, Point3, Rgb } from "./city-backdrop-sink.ts";

const BACK: Rgb = [0.92, 0.1, -3.04];
const FLOOR: Rgb = [0.62, 0.07, -3.06];
const SIDE: Rgb = [0.48, 0.06, -3.08];
const FRAME: Rgb = [0.22, 0.05, 0.06];

function add(p: Point3, nx: number, nz: number, ax: number, az: number, depth: number, side: number, y: number): Point3 {
  return [p[0] - nx * depth + ax * side, y, p[2] - nz * depth + az * side];
}

/** Interior of one lit window, inset from the facade so the figure stands behind the glass. */
export function layRedRooms(sink: BackdropSink, building: MapBuilding, edges: ReadonlySet<number> | undefined): void {
  if (!edges) return;
  for (const room of roomsOn(building, edges)) {
    const p: Point3 = [room.x, 0, room.z];
    const { nx, nz, ax, az, sill, head, half } = room;
    const depth = 0.7;
    const w = half + 0.2;
    const q = (d: number, s: number, y: number): Point3 => add(p, nx, nz, ax, az, d, s, y);
    const lo = sill - 0.35, hi = head + 0.45;
    sink.quad(q(depth, -w, hi), q(depth, w, hi), q(depth, w, lo), q(depth, -w, lo), BACK, 1);
    sink.quad(q(0.02, -w, sill), q(depth, -w, sill), q(depth, w, sill), q(0.02, w, sill), FLOOR, 1);
    sink.quad(q(0.02, -w, hi), q(depth, -w, hi), q(depth, -w, lo), q(0.02, -w, lo), SIDE, 1);
    sink.quad(q(0.02, w, lo), q(depth, w, lo), q(depth, w, hi), q(0.02, w, hi), SIDE, 1);
    const lip = 0.045;
    sink.quad(q(0.02, -half, sill), q(0.02, half, sill), q(0.02, half, sill + lip), q(0.02, -half, sill + lip), FRAME, 1);
    sink.quad(q(0.02, -half, head - lip), q(0.02, half, head - lip), q(0.02, half, head), q(0.02, -half, head), FRAME, 1);
    sink.quad(q(0.02, -half, sill), q(0.02, -half + lip, sill), q(0.02, -half + lip, head), q(0.02, -half, head), FRAME, 1);
    sink.quad(q(0.02, half - lip, head), q(0.02, half, head), q(0.02, half, sill), q(0.02, half - lip, sill), FRAME, 1);
  }
}
