// Use exactly the same distance and sight tests to start the renderer and to fill its batches.
// Before the first visible car, stop as soon as one is found. No lighting or vehicle files are needed yet.
import { trafficVisible, type SceneCamera } from "../layout/index.ts";
import type { AxisView } from "./axis-camera.ts";
import type { TileDraw } from "./scene-frame.ts";
import type { TrafficItem } from "./scene-input.ts";
import type { StreetCarPlacement } from "./street-car-catalog.ts";
import type { FleetState } from "./traffic-models.ts";

export type Vehicle = TrafficItem & { fleet?: FleetState; id?: string; model?: string };
type Visible = { car: StreetCarPlacement; dist: number }[];
const CAR_ROOM = 1.5, MIRROR_REACH = 25;

export function parkedInView(tiles: readonly TileDraw[], view: AxisView, lowTier: boolean, seen?: Visible): boolean {
  if (!view.perspective) return false;
  const { eye, focal } = view.perspective, [ex = 0, ey = 0, ez = 0] = eye, { front, right, down } = view;
  const midDist = lowTier ? 12 : 26, maxDrawDist = lowTier ? 30 : 75;
  const sideRoom = CAR_ROOM * Math.hypot(1, view.w / 2 / focal), highRoom = CAR_ROOM * Math.hypot(1, view.h / 2 / focal);

  for (const { tile } of tiles) for (const car of tile.cars ?? []) {
    const dx = car.at[0] - ex, dy = car.at[1] - ey, dz = car.at[2] - ez, dist = Math.hypot(dx, dy, dz);
    if (dist > (car.plain ? midDist : maxDrawDist)) continue;
    const ahead = -(dx * front[0] + dy * front[1] + dz * front[2]);
    if (ahead < -CAR_ROOM || Math.abs(dx * right[0] + dy * right[1] + dz * right[2]) > ahead * view.w / 2 / focal + sideRoom
      || Math.abs(dx * down[0] + dy * down[1] + dz * down[2]) > ahead * view.h / 2 / focal + highRoom) continue;
    if (!seen) return true;
    seen.push({ car, dist });
  }
  return !!seen?.length;
}

export function mirroredInView(tiles: readonly TileDraw[], view: AxisView, seen?: Visible): boolean {
  if (!view.perspective) return false;
  const { eye: [ex = 0, , ez = 0], focal } = view.perspective, { front, right } = view, flat = Math.hypot(front[0], front[2]) || 1;
  const side = Math.hypot(view.w, view.h) / 2 / focal;
  for (const { tile } of tiles) for (const car of tile.cars ?? []) {
    if (!car.quay) continue;
    const dx = car.at[0] - ex, dz = car.at[2] - ez, dist = Math.hypot(dx, dz), ahead = -(dx * front[0] + dz * front[2]) / flat;
    if (dist < MIRROR_REACH && ahead > -CAR_ROOM && Math.abs(dx * right[0] + dz * right[2]) <= Math.max(0, ahead) * side + 2 * CAR_ROOM) {
      if (!seen) return true;
      seen.push({ car, dist });
    }
  }
  return !!seen?.length;
}

export function drivingDistance(item: Vehicle, view: SceneCamera): number {
  const { fleet, model, at } = item, eye = view.perspective?.eye;
  if (!eye || !fleet || (model !== "car" && model !== "taxi" && model !== "van") || fleet.pose.response
    || fleet.pose.streetVariant || fleet.pose.underground || fleet.pose.parked || (item.alpha ?? 1) < 1) return Infinity;
  const dist = Math.hypot(at[0]! - eye[0]!, at[1]! - eye[1]!, at[2]! - eye[2]!);
  return dist < 20 && trafficVisible(item, view) ? dist : Infinity;
}
