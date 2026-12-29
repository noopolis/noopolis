// Procedural finger cupping, power-grip and relaxed resting poses for noopolis.person-glb.v1 MPFB2 hands.
import { Quaternion, Vector3, type Bone } from "three";
import type { HandGrip } from "../layout/index.ts";

export interface FingerRig {
  bones: ReadonlyMap<string, Bone>;
}

interface Phalanx { bone: Bone; axis: Vector3; thumb: boolean; depth: number; finger: number }
interface HandChains { left: readonly Phalanx[]; right: readonly Phalanx[] }

const chainsCache = new WeakMap<ReadonlyMap<string, Bone>, HandChains>();
const tempQ = new Quaternion();

function collectSide(wrist: Bone | undefined, side: -1 | 1): Phalanx[] {
  if (!wrist) return [];
  const palmIn = new Vector3(side, 0, 0);
  const chains: { bones: Bone[]; thumb: boolean; order: number }[] = [];
  for (const meta of wrist.children) {
    if (!("isBone" in meta) || !meta.isBone || !/^finger\d+$/.test(meta.name)) continue;
    const bones: Bone[] = [];
    let cur: Bone | undefined = meta as Bone;
    while (cur) {
      bones.push(cur);
      cur = cur.children.find((c): c is Bone => Boolean("isBone" in c && c.isBone) && /^finger\d+$/.test(c.name));
    }
    const thumb = bones.length <= 3;
    chains.push({ bones, thumb, order: bones[1]?.position.z ?? bones[0]!.position.z });
  }
  const ranked = chains.filter((c) => !c.thumb).sort((a, b) => b.order - a.order);
  const out: Phalanx[] = [];
  for (const chain of chains) {
    const finger = chain.thumb ? -1 : Math.min(3, ranked.indexOf(chain));
    // Skip the metacarpal (index 0) and flex the phalanges (1..end).
    for (let i = 1; i < chain.bones.length; i++) {
      const bone = chain.bones[i]!;
      const next = chain.bones[i + 1];
      const dir = (next ? next.position.clone() : bone.position.clone()).normalize();
      // Flexion axis: perpendicular to finger direction and palm-inward vector so positive angle curls inward.
      const axis = new Vector3().crossVectors(dir, palmIn);
      if (axis.lengthSq() < 1e-6) axis.set(0, 0, side);
      else axis.normalize();
      out.push({ bone, axis, thumb: chain.thumb, depth: i, finger });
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
const splayAxis = new Vector3(1, 0, 0);
const splayQ = new Quaternion();
// Natural physiological resting cascade from index to pinky, plus gentle adduction to close bind-pose splay.
const RELAXED_DEG = [16, 21, 26, 31] as const;
const RELAXED_SPLAY_DEG = [5, 0, -5, -10] as const;
const RELAXED_THUMB_DEG = 14;
const GRIP_ANGLES: Readonly<Record<HandGrip, readonly [leftDeg: number, rightDeg: number, leftThumbDeg: number, rightThumbDeg: number]>> = {
  wash: [26, 26, 12, 12],
  brush: [16, 54, 8, 28],
  cook: [58, 54, 30, 28],
  wheel: [62, 62, 34, 34],
};

/** Applies a procedural hand grip, or a natural relaxed resting finger curl when `grip` is undefined. */
export function poseFingers(rig: FingerRig, grip: HandGrip | undefined): void {
  const { left, right } = handChains(rig.bones);
  if (!grip) {
    const relax = (list: readonly Phalanx[]): void => {
      for (const p of list) {
        const weight = p.depth === 1 ? 1 : p.depth === 2 ? .85 : .65;
        const deg = p.thumb ? RELAXED_THUMB_DEG : RELAXED_DEG[p.finger] ?? 20;
        p.bone.quaternion.copy(tempQ.setFromAxisAngle(p.axis, deg * weight * RAD));
        if (!p.thumb && p.depth === 1) {
          const splay = RELAXED_SPLAY_DEG[p.finger] ?? 0;
          if (splay) p.bone.quaternion.premultiply(splayQ.setFromAxisAngle(splayAxis, splay * RAD));
        }
      }
    };
    relax(left);
    relax(right);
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
