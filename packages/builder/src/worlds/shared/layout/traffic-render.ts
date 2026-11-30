import { robotMotionPoint } from "./robot-body-motion.ts";
import type { Point, SceneCamera, Vec3 } from "./scene-camera.ts";

// Where a traffic body stands and how it is posed, as the painters place its model points.
export interface TrafficPlacement {
  at: Point;
  scale: number;
  turn: readonly number[];
  step: number;
  deformation?: readonly number[] | null | undefined;
}

export function trafficPoint(point: Point, instance: TrafficPlacement): Vec3 {
  const [px = 0, py = 0, z = 0] = instance.deformation ? robotMotionPoint(point, instance.deformation) : point;
  let x = px, y = py;
  const { at, scale, turn: [c = 1, s = 0], step } = instance;
  if (step) {
    const legs = Math.min(1, Math.max(0, (.44 - y) / .36));
    const arms = Math.abs(z) >= .235 && y >= .44 ? Math.min(1, Math.max(0, (.85 - y) / .34)) : 0;
    const swing = (legs - arms) * Math.sign(z) * step;
    x += .2 * swing;
    y += .065 * Math.max(0, swing);
  }
  return [(at[0] ?? 0) + scale * (c * x - s * z), (at[1] ?? 0) + scale * y, (at[2] ?? 0) + scale * (s * x + c * z)];
}

export function trafficVisible(item: { at: Point; scale: number; mesh: { radius?: number | undefined } },
  camera: Pick<SceneCamera, "project" | "scale" | "w" | "h">): boolean {
  const p = camera.project(item.at), r = (item.mesh.radius ?? NaN) * item.scale * camera.scale;
  return p.x + r >= 0 && p.y + r >= 0 && p.x - r <= camera.w && p.y - r <= camera.h;
}
