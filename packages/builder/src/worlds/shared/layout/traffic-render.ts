import { robotMotionPoint } from "./robot-body-motion.ts";
import { walkArmSwing, walkFootLift, walkLegSwing, walkStepBob } from "./walk-gait.ts";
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
    const armMask = Math.abs(z) >= .228 && y >= .36 ? 1 : 0;
    const legs = Math.min(1, Math.max(0, (.44 - y) / .36)) * (1 - armMask);
    const arms = armMask ? Math.min(1, Math.max(0, (.78 - y) / .34)) : 0;
    const signZ = Math.sign(z);
    const legSwing = legs * signZ * step;
    const armSwing = -arms * signZ * step;
    const bob = Math.min(1, Math.max(0, (y - .32) / .14)) * walkStepBob * Math.abs(step);
    x += walkLegSwing * legSwing + walkArmSwing * armSwing;
    y += walkFootLift * Math.max(0, legSwing) + bob;
  }
  return [(at[0] ?? 0) + scale * (c * x - s * z), (at[1] ?? 0) + scale * y, (at[2] ?? 0) + scale * (s * x + c * z)];
}

export function trafficVisible(item: { at: Point; scale: number; mesh: { radius?: number | undefined } },
  camera: Pick<SceneCamera, "project" | "scale" | "w" | "h">): boolean {
  const p = camera.project(item.at), r = (item.mesh.radius ?? NaN) * item.scale * camera.scale;
  return p.x + r >= 0 && p.y + r >= 0 && p.x - r <= camera.w && p.y - r <= camera.h;
}
