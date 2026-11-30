// @ts-nocheck
import { robotMotionPoint } from "./robot-body-motion.ts";

export function trafficPoint(point, instance) {
  const [px, py, z] = instance.deformation ? robotMotionPoint(point, instance.deformation) : point;
  let x = px, y = py;
  const { at, scale, turn: [c, s], step } = instance;
  if (step) {
    const legs = Math.min(1, Math.max(0, (.44 - y) / .36));
    const arms = Math.abs(z) >= .235 && y >= .44 ? Math.min(1, Math.max(0, (.85 - y) / .34)) : 0;
    const swing = (legs - arms) * Math.sign(z) * step;
    x += .2 * swing;
    y += .065 * Math.max(0, swing);
  }
  return [at[0] + scale * (c * x - s * z), at[1] + scale * y, at[2] + scale * (s * x + c * z)];
}

export function trafficVisible(item, camera) {
  const p = camera.project(item.at), r = item.mesh.radius * item.scale * camera.scale;
  return p.x + r >= 0 && p.y + r >= 0 && p.x - r <= camera.w && p.y - r <= camera.h;
}
