import { robotMotionPoint } from "./robot-body-motion.ts";
import { gaitPoint, type BodyGait } from "./body-gait.ts";
import type { Point, SceneCamera, Vec3 } from "./scene-camera.ts";

// Where a traffic body stands and how it is posed, as the painters place its model points.
export interface TrafficPlacement {
  at: Point;
  scale: number;
  turn: readonly number[];
  step: number;
  deformation?: readonly number[] | null | undefined;
  mesh?: { gait?: BodyGait | undefined } | undefined;
}

export function trafficPoint(point: Point, instance: TrafficPlacement): Vec3 {
  const moved = instance.deformation ? robotMotionPoint(point, instance.deformation) : point;
  const { at, scale, turn: [c = 1, s = 0], step } = instance;
  const [x = 0, y = 0, z = 0] = gaitPoint(moved, step, instance.mesh?.gait);
  return [(at[0] ?? 0) + scale * (c * x - s * z), (at[1] ?? 0) + scale * y, (at[2] ?? 0) + scale * (s * x + c * z)];
}

export function trafficVisible(item: { at: Point; scale: number; mesh: { radius?: number | undefined } },
  camera: Pick<SceneCamera, "project" | "scale" | "w" | "h">): boolean {
  const p = camera.project(item.at), r = (item.mesh.radius ?? NaN) * item.scale * camera.scale;
  return p.x + r >= 0 && p.y + r >= 0 && p.x - r <= camera.w && p.y - r <= camera.h;
}
