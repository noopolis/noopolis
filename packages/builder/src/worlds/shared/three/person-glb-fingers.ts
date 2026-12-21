// Procedural finger cupping and power-grip poses for noopolis.person-glb.v1 MPFB2 hands.
// Leaves fingers at rest identity whenever no hand grip is active, preserving walking, desk, sofa and sleep poses.
import { Quaternion, Vector3, type Bone } from "three";
import type { HandGrip } from "../layout/index.ts";

export interface FingerRig {
  bones: ReadonlyMap<string, Bone>;
}

interface Phalanx { bone: Bone; axis: Vector3; thumb: boolean; depth: number }
interface HandChains { left: readonly Phalanx[]; right: readonly Phalanx[] }

const chainsCache = new WeakMap<ReadonlyMap<string, Bone>, HandChains>();
const tempQ = new Quaternion();

function collectSide(wrist: Bone | undefined, side: -1 | 1): Phalanx[] {
  if (!wrist) return [];
  const palmIn = new Vector3(side, 0, 0);
  const out: Phalanx[] = [];
  for (const meta of wrist.children) {
    if (!("isBone" in meta) || !meta.isBone || !/^finger\d+$/.test(meta.name)) continue;
    const chain: Bone[] = [];
    let cur: Bone | undefined = meta as Bone;
    while (cur) {
      chain.push(cur);
      cur = cur.children.find((c): c is Bone => Boolean("isBone" in c && c.isBone) && /^finger\d+$/.test(c.name));
    }
    const thumb = chain.length <= 3;
    // Skip the metacarpal (index 0) and flex the phalanges (1..end).
    for (let i = 1; i < chain.length; i++) {
      const bone = chain[i]!;
      const next = chain[i + 1];
      const dir = (next ? next.position.clone() : bone.position.clone()).normalize();
      // Flexion axis: perpendicular to finger direction and palm-inward vector so positive angle curls inward.
      const axis = new Vector3().crossVectors(dir, palmIn);
      if (axis.lengthSq() < 1e-6) axis.set(0, 0, side);
      else axis.normalize();
      out.push({ bone, axis, thumb, depth: i });
    }
  }
  return out;
}

function handChains(bones: ReadonlyMap<string, Bone>): HandChains {
  let cached = chainsCache.get(bones);
  if (!cached) {
    cached = {
      left: collectSide(bones.get("wrist.L"), -1),
      right: collectSide(bones.get("wrist.R"), 1),
    };
    chainsCache.set(bones, cached);
  }
  return cached;
}

const RAD = Math.PI / 180;
const GRIP_ANGLES: Readonly<Record<HandGrip, readonly [leftDeg: number, rightDeg: number, leftThumbDeg: number, rightThumbDeg: number]>> = {
  wash: [26, 26, 12, 12],
  brush: [16, 54, 8, 28],
  cook: [58, 54, 30, 28],
};

/** Applies a procedural hand grip or resets all finger phalanges to rest identity when `grip` is undefined. */
export function poseFingers(rig: FingerRig, grip: HandGrip | undefined): void {
  const { left, right } = handChains(rig.bones);
  if (!grip) {
    for (const p of left) p.bone.quaternion.identity();
    for (const p of right) p.bone.quaternion.identity();
    return;
  }
  const [lDeg, rDeg, ltDeg, rtDeg] = GRIP_ANGLES[grip];
  const applySide = (list: readonly Phalanx[], deg: number, thumbDeg: number): void => {
    for (const p of list) {
      const weight = p.depth === 1 ? 1 : p.depth === 2 ? .95 : .75;
      const angle = (p.thumb ? thumbDeg : deg) * weight * RAD;
      p.bone.quaternion.copy(tempQ.setFromAxisAngle(p.axis, angle));
    }
  };
  applySide(left, lDeg, ltDeg);
  applySide(right, rDeg, rtDeg);
}
