// The turns of limbs between their joints.
import { Matrix4, Quaternion, Vector3 } from "three";
import type { Contact } from "./flat-hold-data.ts";

export interface WristSample {
  position: Vector3;
  rotation: Quaternion;
  fingers?: Contact["fingers"];
  held?: { key?: string; centre: Vector3; rotation: Quaternion; grip: Contact["propFromWrist"]; weight: number };
}

/** One pose in bind metres, +X left, +Y up, +Z forward. Hips are measured from the floor.
 * Pelvis and chest turn in body space. Shoulder turns are relative to the chest, left then right. */
export interface BodySample {
  seatedBase?: boolean;
  hips: Vector3;
  waist?: Vector3;
  head?: Quaternion;
  wrists?: readonly [WristSample, WristSample];
  feet?: readonly [Vector3, Vector3];
  shoes?: readonly [number, number];
  pelvis: Quaternion;
  chest: Quaternion;
  shoulders: readonly [Quaternion, Quaternion];
  /** Directions from the shoulders toward the elbows in body space. */
  elbows?: readonly [Vector3, Vector3];
}

export function applySample(sample: BodySample, floor: number, hips: Vector3, pelvis: Quaternion, chest: Quaternion, head: Quaternion) {
  hips.copy(sample.hips).y += floor;
  pelvis.copy(sample.pelvis);
  if (sample.seatedBase) return;
  chest.copy(sample.chest);
  if (sample.head) head.copy(sample.head);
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

const wristLimit = 43 * Math.PI / 180;

export function limitWrist(turn: Quaternion, axis: Vector3, forearm: Vector3) {
  const angle = axis.angleTo(forearm);
  if (angle > wristLimit) {
    const correction = new Quaternion().setFromUnitVectors(axis, forearm.clone().normalize());
    turn.premultiply(new Quaternion().slerp(correction, 1 - wristLimit / angle));
  }
}

/** Keep the hand on the prop. While reaching or letting go, it can also turn toward the forearm. */
export function sampleElbow(s: Vector3, w: Vector3, l1: number, lower: Vector3, pole: Vector3, turn: Quaternion, locked: boolean, weight = 1) {
  const length = lower.length(), axis = lower.normalize().applyQuaternion(turn);
  const elbow = solveArm(s, w, l1, length, pole, axis, weight);
  if (!locked) limitWrist(turn, axis, w.clone().sub(elbow));
  return elbow;
}

/** Where the elbow comes to lie between a shoulder and a wrist, on the side of `pole`. A wrist out of reach comes nearer. */
export function solveArm(s: Vector3, w: Vector3, l1: number, l2: number, pole: Vector3, handAxis?: Vector3, weight = 1): Vector3 {
  const dir = w.clone().sub(s), raw = dir.length();
  const d = Math.max(Math.abs(l1 - l2) + 1e-4, Math.min(l1 + l2 - 1e-4, raw));
  if (raw > 1e-6) dir.divideScalar(raw); else dir.set(0, -1, 0);
  if (Math.abs(raw - d) > 1e-6) w.copy(s).addScaledVector(dir, d);
  const along = (l1 * l1 - l2 * l2 + d * d) / (2 * d);
  const height = Math.sqrt(Math.max(0, l1 * l1 - along * along));
  const bend = pole.clone().addScaledVector(dir, -pole.dot(dir));
  if (bend.lengthSq() < 1e-6) bend.set(0, -1, 0).addScaledVector(dir, dir.y);
  bend.normalize();
  if (handAxis && height > 1e-6) {
    // At fixed reach the elbow travels on a circle. Stay as close to the
    // preferred side as possible while keeping the wrist within 43 degrees.
    const forward = handAxis.dot(dir);
    const toward = dir.clone().multiplyScalar(forward).sub(handAxis);
    const radius = toward.length();
    if (radius > 1e-6) {
      toward.divideScalar(radius);
      const limit = (l2 * Math.cos(wristLimit) - (d - along) * forward) / (height * radius);
      const dot = bend.dot(toward);
      if (dot < limit) {
        const side = bend.clone().addScaledVector(toward, -dot);
        if (side.lengthSq() < 1e-12) side.crossVectors(dir, toward);
        side.setLength(Math.sqrt(Math.max(0, 1 - limit * limit))).addScaledVector(toward, Math.min(1, limit));
        bend.lerp(side, weight).normalize();
      }
    }
  }
  return s.clone().addScaledVector(dir, along).addScaledVector(bend, height);
}

/** Align the upper arm and forearm to the same elbow hinge, including at full reach. */
export function armFrames(shoulder: Vector3, elbow: Vector3, wrist: Vector3, s: Vector3, e: Vector3, w: Vector3, pole: Vector3) {
  const bindUpper = elbow.clone().sub(shoulder), bindLower = wrist.clone().sub(elbow);
  const bindHinge = bindUpper.clone().cross(bindLower).normalize();
  const posedUpper = e.clone().sub(s), posedLower = w.clone().sub(e);
  const posedHinge = posedUpper.clone().cross(posedLower);
  if (posedHinge.lengthSq() < 1e-6) posedHinge.copy(posedUpper).cross(pole);
  posedHinge.normalize();
  const upper = alignFrame(bindUpper, bindHinge, posedUpper, posedHinge);
  const lower = alignFrame(bindLower, bindHinge, posedLower, posedHinge);
  return { upper, lower, bindLower, posedLower };
}
