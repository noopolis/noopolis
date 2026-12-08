// A red-lit room behind each open window: back wall, floor, sides, and a glass pane set in the opening.
import { roomsOn } from "../layout/red-window-figures.ts";
import type { MapBuilding } from "../layout/city-map-data.ts";
import type { BackdropSink, Point3, Rgb } from "./city-backdrop-sink.ts";

const BACK: Rgb = [0.22, 0.035, -3.08];
const FLOOR: Rgb = [0.28, 0.05, -3.08];
const SIDE: Rgb = [0.4, 0.05, -3.1];
const FRAME: Rgb = [0.22, 0.05, 0.06];

function add(p: Point3, nx: number, nz: number, ax: number, az: number, depth: number, side: number, y: number): Point3 {
  return [p[0] - nx * depth + ax * side, y, p[1] - nz * depth + az * side];
}

/** Interior of one lit window, inset from the facade so the figure stands behind the glass. */
export function layRedRooms(sink: BackdropSink, building: MapBuilding, edges: ReadonlySet<number> | undefined): void {
  if (!edges) return;
  for (const room of roomsOn(building, edges)) {
    const p: Point3 = [room.x, 0, room.z];
    const { nx, nz, ax, az, sill, head, half } = room;
    const depth = 0.62;
    const q = (d: number, s: number, y: number): Point3 => add(p, nx, nz, ax, az, d, s, y);
    sink.quad(q(depth, -half, sill), q(depth, half, sill), q(depth, half, head), q(depth, -half, head), BACK, 1);
    sink.quad(q(0.05, -half, sill), q(0.05, half, sill), q(depth, half, sill), q(depth, -half, sill), FLOOR, 1);
    sink.quad(q(0.05, -half, sill), q(depth, -half, sill), q(depth, -half, head), q(0.05, -half, head), SIDE, 1);
    sink.quad(q(0.05, half, head), q(depth, half, head), q(depth, half, sill), q(0.05, half, sill), SIDE, 1);
    const lip = 0.045;
    sink.quad(q(0.02, -half, sill), q(0.02, half, sill), q(0.02, half, sill + lip), q(0.02, -half, sill + lip), FRAME, 1);
    sink.quad(q(0.02, -half, head - lip), q(0.02, half, head - lip), q(0.02, half, head), q(0.02, -half, head), FRAME, 1);
    sink.quad(q(0.02, -half, sill), q(0.02, -half + lip, sill), q(0.02, -half + lip, head), q(0.02, -half, head), FRAME, 1);
    sink.quad(q(0.02, half - lip, head), q(0.02, half, head), q(0.02, half, sill), q(0.02, half - lip, sill), FRAME, 1);
  }
}
