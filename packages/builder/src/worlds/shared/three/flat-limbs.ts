// The turns of limbs between their joints.
import { Matrix4, Quaternion, Vector3 } from "three";

/** One pose in bind metres, +X left, +Y up, +Z forward. Hips are measured from the floor.
 * Pelvis and chest turn in body space. Shoulder turns are relative to the chest, left then right. */
export interface BodySample {
  hips: Vector3;
  pelvis: Quaternion;
  chest: Quaternion;
  shoulders: readonly [Quaternion, Quaternion];
  /** Directions from the shoulders toward the elbows in body space. */
  elbows?: readonly [Vector3, Vector3];
}

/** The turn that brings the line from `a` to `b` onto the line between two new points. */
export const aim = (a: Vector3, b: Vector3, from: Vector3, to: Vector3): Quaternion =>
  new Quaternion().setFromUnitVectors(b.clone().sub(a).normalize(), to.clone().sub(from).normalize());

/** The turn that brings a line and a direction square to it onto two others. */
export function alignFrame(fromAxis: Vector3, fromNormal: Vector3, toAxis: Vector3, toNormal: Vector3): Quaternion {
  const basis = (axis: Vector3, normal: Vector3) => {
    const u = axis.clone().normalize();
    const n = normal.clone().addScaledVector(u, -normal.dot(u));
    if (n.lengthSq() < 1e-8) n.set(Math.abs(u.y) < .9 ? 0 : 1, Math.abs(u.y) < .9 ? 1 : 0, 0).addScaledVector(u, -u.y);
    n.normalize();
    return new Matrix4().makeBasis(u, n, u.clone().cross(n));
  };
  return new Quaternion().setFromRotationMatrix(basis(toAxis, toNormal).multiply(basis(fromAxis, fromNormal).transpose()));
}

/** Where the elbow comes to lie between a shoulder and a wrist, on the side of `pole`. A wrist out of reach comes nearer. */
export function solveArm(s: Vector3, w: Vector3, l1: number, l2: number, pole: Vector3): Vector3 {
  const dir = w.clone().sub(s), raw = dir.length();
  const d = Math.max(Math.abs(l1 - l2) + 1e-4, Math.min(l1 + l2 - 1e-4, raw));
  if (raw > 1e-6) dir.divideScalar(raw); else dir.set(0, -1, 0);
  if (Math.abs(raw - d) > 1e-6) w.copy(s).addScaledVector(dir, d);
  const along = (l1 * l1 - l2 * l2 + d * d) / (2 * d);
  const height = Math.sqrt(Math.max(0, l1 * l1 - along * along));
  const bend = pole.clone().addScaledVector(dir, -pole.dot(dir));
  if (bend.lengthSq() < 1e-6) bend.set(0, -1, 0).addScaledVector(dir, dir.y);
  return s.clone().addScaledVector(dir, along).addScaledVector(bend.normalize(), height);
}
