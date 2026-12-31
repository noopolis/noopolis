// Drives a noopolis.person-glb.v1 character's 65-joint MPFB2 skeleton from a person look's rig targets
// (layout/person-rig-targets.ts) in the character's own frame: metres, +Y up, facing +Z, its left at +X.
import { Matrix4, PropertyBinding, Quaternion, Vector3, type Bone, type Object3D } from "three";
import { smooth } from "../../core/index.ts";
import { softReach, twoBone, type LimbTargets, type PartFrame, type RigTargets, type Triple } from "../layout/index.ts";
import { driveCorrectives, poseCorrectives, type PoseCorrectives } from "./person-glb-correctives.ts";
import { kneeCorrectives } from "./person-glb-knees.ts";
import { poseFingers } from "./person-glb-fingers.ts";
import { poseSitting, type SitRig } from "./person-glb-sit.ts";
import { clearHandCloth, handAxes, liveCloth, personHands, sampleCloth, type ClothMesh, type LiveCloth } from "./person-glb-cloth.ts";
import { personSoles, seatedFit, seatSupport, solePitch, type SeatSupport } from "./person-glb-soles.ts";

const sides = ["L", "R"] as const;
const torso = ["root", "spine04", "spine02", "spine01", "neck01", "head"] as const;
const parents: Readonly<Record<string, string>> = {
  spine04: "root", spine02: "spine04", spine01: "spine02", neck01: "spine01", head: "neck01",
  ...Object.fromEntries(sides.flatMap((s) => [["clavicle." + s, "spine01"], ["chest." + s, "spine01"], ["upperarm." + s, "clavicle." + s],
    ["lowerarm." + s, "upperarm." + s], ["twist." + s, "lowerarm." + s], ["wrist." + s, "twist." + s], ["thigh." + s, "root"],
    ["shin." + s, "thigh." + s], ["foot." + s, "shin." + s]])),
};

/** A character's posable joints by name and where each rests in the character's frame. */
export interface PersonRig {
  bones: ReadonlyMap<string, Bone>;
  rest: ReadonlyMap<string, Vector3>;
  legLength: number;
  armLength: number;
  handAhead: readonly [Vector3, Vector3];
  handPalm: readonly [Vector3, Vector3];
  correctives: PoseCorrectives;
  bendKnees: () => void;
  soles: readonly [readonly Vector3[], readonly Vector3[]];
  soleLevel: readonly [number, number];
  hands: readonly [readonly Vector3[], readonly Vector3[]];
  fingerHands: readonly [readonly Vector3[], readonly Vector3[]];
  cloth: readonly ClothMesh[];
  support: SeatSupport;
}

/** Finds the contract's joints under a character's scene and their rest places (the scene at its own origin). Joints
 * go by their contract names ("wrist.L"), whatever the loader made of them (GLTFLoader drops the dot). */
export function personRig(scene: Object3D): PersonRig {
  scene.updateMatrixWorld(true);
  const inverse = new Matrix4().copy(scene.matrixWorld).invert(), found = new Map<string, Bone>();
  scene.traverse((node) => {
    if ("isBone" in node && node.isBone && !found.has(node.name)) found.set(node.name, node as Bone);
  });
  const bones = new Map<string, Bone>(), rest = new Map<string, Vector3>(), names = [...torso, ...Object.keys(parents)];
  for (const bone of found.values()) if (/^finger\d+$/.test(bone.name)) names.push(bone.name);
  for (const name of new Set(names)) {
    const bone = found.get(name) ?? found.get(PropertyBinding.sanitizeNodeName(name));
    if (!bone) throw new Error("person GLB: no joint " + name);
    bones.set(name, bone);
    rest.set(name, bone.getWorldPosition(new Vector3()).applyMatrix4(inverse));
  }
  const at = (name: string): Vector3 => {
    const found = rest.get(name);
    if (!found) throw new Error("person GLB: no joint " + name);
    return found;
  };
  const span = (a: string, b: string): number => at(a).distanceTo(at(b));
  const { ahead: handAhead, palm: handPalm } = handAxes(bones, at);
  const bendKnees = kneeCorrectives(scene, bones);
  const support = seatSupport(scene, sides.map((s) => bones.get("thigh." + s)!), sides.map((s) => bones.get("shin." + s)!),
    at("thigh.L"), (i, slope) => seatedTurns(at, sides[i]!, slope));
  const soles = personSoles(scene, sides.map((s) => bones.get("foot." + s)!), sides.map((s) => at("foot." + s))) as [Vector3[], Vector3[]];
  const soleLevel: [number, number] = [solePitch(soles[0]), solePitch(soles[1])];
  poseFingers({ bones }, undefined);
  const wristBones = sides.map((s) => bones.get("wrist." + s)!), wristAt = sides.map((s) => at("wrist." + s));
  const hands = personSoles(scene, wristBones, wristAt, Infinity) as [Vector3[], Vector3[]];
  const fingerHands = personHands(scene, wristBones, wristAt);
  for (const [name, bone] of bones) if (/^finger\d+$/.test(name)) bone.quaternion.identity();
  return { bones, rest, bendKnees, legLength: span("thigh.L", "shin.L") + span("shin.L", "foot.L"),
    armLength: span("upperarm.L", "lowerarm.L") + span("lowerarm.L", "wrist.L"), handAhead, handPalm, correctives: poseCorrectives(scene, bones),
    soles, soleLevel, hands, fingerHands, cloth: sampleCloth(scene), support };
}

// Calibrate the seat in the same frame the two-bone solve uses, with each shin hanging.
function seatedTurns(at: (name: string) => Vector3, side: string, slope: number): [Quaternion, Quaternion] {
  const upperRest = at("shin." + side).clone().sub(at("thigh." + side)), lowerRest = at("foot." + side).clone().sub(at("shin." + side));
  const thigh = aim(upperRest, shinSide(upperRest, lowerRest), new Vector3(0, -slope, Math.sqrt(1 - slope * slope)), new Vector3(0, -1, 0));
  const shin = new Quaternion().setFromUnitVectors(lowerRest.clone().applyQuaternion(thigh).normalize(), new Vector3(0, -1, 0)).multiply(thigh);
  return [thigh, shin];
}

// The look's frame to the character's: ahead (+X) becomes +Z, its right (+Z) becomes -X.
const toCharacter = (v: Triple, scale = 1): Vector3 => new Vector3(-v[2] * scale, v[1] * scale, v[0] * scale);
const basis = new Matrix4();
function frameTurn(frame: PartFrame): Quaternion {
  const right = toCharacter(frame.right), up = toCharacter(frame.up), forward = toCharacter(frame.forward);
  return new Quaternion().setFromRotationMatrix(basis.makeBasis(right.negate(), up, forward));
}
const standingReach = .997;
const footAhead = new Vector3(0, -.38, .925).normalize();

function upright(frame: PartFrame): PartFrame {
  const [x, , z] = frame.forward, length = Math.hypot(x, z) || 1, forward: Triple = [x / length, 0, z / length];
  return { right: [-forward[2], 0, forward[0]], up: [0, 1, 0], forward };
}

function aim(from: Vector3, fromSide: Vector3, to: Vector3, toSide: Vector3): Quaternion {
  const frame = (d: Vector3, side: Vector3): Matrix4 => {
    const x = d.clone().normalize(), y = side.clone().addScaledVector(x, -side.dot(x)).normalize(), z = new Vector3().crossVectors(x, y);
    return new Matrix4().makeBasis(x, y, z);
  };
  const a = frame(from, fromSide), b = frame(to, toSide);
  return new Quaternion().setFromRotationMatrix(b.multiply(a.transpose()));
}
const square = (v: Vector3, along: Vector3): Vector3 => v.clone().addScaledVector(along, -v.dot(along) / Math.max(along.lengthSq(), 1e-12));

function shinSide(thigh: Vector3, shin: Vector3): Vector3 {
  const side = square(shin, thigh);
  return side.z < -.001 ? side : new Vector3(0, 0, -1);
}

function planted([heel, toes]: readonly Vector3[], ankle: Vector3): number {
  const along = toes!.clone().sub(heel!), up = square(ankle.clone().sub(heel!), along), cos = up.y / Math.max(up.length(), 1e-9);
  const x = Math.min(1, Math.max(0, (cos - .5) / (Math.sqrt(3) / 2 - .5)));
  return x * x * (3 - 2 * x);
}

const handClear = .003, onTop = .07;

function seatedLeg(root: Vector3, ahead: Vector3, ankle: number, l1: number, l2: number, drop: number): [Vector3, Vector3] {
  const knee = root.clone().addScaledVector(ahead, Math.sqrt(l1 * l1 - drop * drop)).setY(root.y - drop);
  const down = Math.min(l2, Math.max(0, knee.y - ankle));
  return [knee.clone().addScaledVector(ahead, Math.sqrt(Math.max(l2 * l2 - down * down, 0))).setY(knee.y - down), knee];
}

function seatShift(rig: PersonRig, targets: RigTargets, scale: number): Vector3 {
  const shift = new Vector3();
  if (targets.kind !== "seated") return shift;
  for (const [i, side] of sides.entries()) {
    const leg = targets.legs[i]!, thigh = toCharacter(leg.middle, scale).sub(toCharacter(leg.root, scale));
    const own = rig.rest.get("thigh." + side)!.distanceTo(rig.rest.get("shin." + side)!), length = Math.max(thigh.length(), 1e-6);
    if (own < length) shift.addScaledVector(thigh.setY(0), (1 - own / length) / 2);
  }
  return shift;
}

/** Each solved joint's world place in the character frame. */
export type RigPlaces = Map<string, Vector3>;

/** Poses the rig after `targets`, turning look units into character metres by `scale`. */
export function poseRig(rig: PersonRig, targets: RigTargets, scale: number): RigPlaces {
  const from = targets.from && targets.settled !== undefined && targets.settled < 1 ? solve(rig, targets.from.targets, scale * targets.from.ratio) : undefined;
  return solve(rig, targets, scale, from).places;
}

type Solved = { places: RigPlaces; turns: Map<string, Quaternion> };
function solve(rig: PersonRig, targets: RigTargets, scale: number, standing?: Solved): Solved {
  const turns = new Map<string, Quaternion>(), places: RigPlaces = new Map();
  const restOf = (name: string): Vector3 => rig.rest.get(name)!;
  const set = (name: string, world: Quaternion): void => {
    const bone = rig.bones.get(name), parent = parents[name];
    if (!bone) return;
    turns.set(name, world);
    if (!parent) {
      bone.quaternion.copy(world);
      places.set(name, bone.position.clone());
      return;
    }
    const up = turns.get(parent)!;
    bone.quaternion.copy(up.clone().invert().multiply(world));
    places.set(name, places.get(parent)!.clone().add(restOf(name).clone().sub(restOf(parent)).applyQuaternion(up)));
  };
  const seated = targets.kind === "seated" && targets.seat !== undefined && targets.floor !== undefined;
  const pelvis = frameTurn(seated ? upright(targets.pelvisFrame) : targets.pelvisFrame), chest = frameTurn(targets.chestFrame), head = frameTurn(targets.headFrame);
  const seat = seated ? targets.seat : undefined, desk = seated ? targets.top : undefined;
  const hips = toCharacter(targets.pelvis, scale);
  let lapDrop = 0, lapTilt = 0;
  if (seat === undefined) hips.add(seatShift(rig, targets, scale));
  else {
    const down = Math.min(...sides.map((s) => restOf("thigh." + s).clone().sub(restOf("root")).applyQuaternion(pelvis).y));
    const thigh = restOf("thigh.L").distanceTo(restOf("shin.L")), shin = restOf("shin.L").distanceTo(restOf("foot.L"));
    const levelQ = new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), -rig.soleLevel[0]!);
    const sole = rig.soles[0].length ? -Math.min(...rig.soles[0].map((p) => p.clone().applyQuaternion(levelQ).y)) : Infinity;
    const support = seatedFit(rig.support, thigh, (seat - targets.floor!) * scale, shin + sole, ((desk ?? Infinity) - seat) * scale);
    hips.y = seat * scale + support.depth - down;
    lapDrop = support.drop;
    lapTilt = Math.asin(Math.min(.5, lapDrop / Math.max(thigh, 1e-4)));
    const span = Math.sqrt(thigh * thigh - lapDrop * lapDrop), unitRig = rig.legLength / .82;
    const cap = targets.front !== undefined ? targets.front * scale + .18 * unitRig - span : Infinity;
    if (targets.back !== undefined && desk === undefined) {
      const leanBack = Math.max(0, new Vector3(0, 0, 1).applyQuaternion(chest).y) * .36 * unitRig;
      const fromBack = -targets.back * scale + Math.max(.08 * unitRig, rig.support.back + leanBack + .016 * unitRig);
      hips.z = Math.min(cap, targets.sofa ? Math.max(hips.z, fromBack) : fromBack);
    }
    if (targets.front !== undefined) {
      const frontEdge = targets.front * scale;
      const needCushion = Math.max(0, frontEdge - .58 * span - hips.z);
      const needKnee = Math.max(0, frontEdge + Math.max(.11 * unitRig, rig.support.depth + .022 * unitRig) - (hips.z + span));
      const slide = Math.min(.10 * unitRig, Math.max(needCushion, needKnee));
      if (slide > 0) hips.z = Math.min(cap, hips.z + slide);
    }
  }
  let sink = 0;
  let clothCache: LiveCloth | undefined;
  const pose = (drop: number, advance = 0): void => {
    rig.bones.get("root")?.position.set(hips.x, hips.y - drop, hips.z + advance);
    const torsoTurns = [pelvis, pelvis, pelvis.clone().slerp(chest, .5), chest, chest.clone().slerp(head, .5), head];
    torso.forEach((name, i) => set(name, torsoTurns[i]!));
    for (const side of sides) for (const name of ["clavicle." + side, "chest." + side]) set(name, chest);
    sides.forEach((side, i) => {
      limb(["thigh", "shin", "foot"].map((n) => n + "." + side) as [string, string, string], targets.legs[i]!, "absolute", footAhead, rig.soles[i], advance);
    });
    const seatedPose = targets.kind !== "standing" || seat !== undefined || desk !== undefined || targets.sofa !== undefined
      || (toCharacter(targets.legs[0]!.middle, scale).z - toCharacter(targets.legs[0]!.root, scale).z) > .18 * rig.legLength;
    const needCloth = seatedPose && rig.cloth.length > 0 && !(targets.held?.[0] && targets.held[1]); // held hands never move off the cloth
    clothCache = undefined;
    if (needCloth) {
      sides.forEach((side, i) => {
        limb(["upperarm", "lowerarm", "wrist"].map((n) => n + "." + side) as [string, string, string], targets.arms[i]!, desk === undefined ? "relative" : "absolute",
          rig.handAhead[i]!, rig.hands[i]);
      });
      rig.bendKnees();
      driveCorrectives(rig.correctives);
      clothCache = liveCloth(rig.support.scene, rig.cloth);
    }
    sides.forEach((side, i) => {
      limb(["upperarm", "lowerarm", "wrist"].map((n) => n + "." + side) as [string, string, string], targets.arms[i]!, desk === undefined ? "relative" : "absolute",
        rig.handAhead[i]!, rig.hands[i]);
    });
  };
  pose(0);
  if (sink > 0) pose(sink);
  // Seated on a sofa: if the character's fixed limb lengths still place a knee or hanging shin behind the measured
  // cushion front edge, slide the sitter forward on the cushion until the calf clears the edge (never off the seat).
  if (targets.sofa && seat === undefined) {
    const front = targets.sofa.front * scale, sofaSeat = targets.sofa.seat * scale, clearance = .055 * scale;
    let need = 0;
    for (const side of sides) {
      const knee = places.get("shin." + side), foot = places.get("foot." + side);
      if (!knee || !foot || foot.y >= sofaSeat - .05 * scale) continue;
      need = Math.max(need, front + clearance - knee.z, front + clearance - foot.z);
    }
    const maxAdvance = Math.max(0, front - .04 * scale - hips.z);
    const advance = Math.min(need, maxAdvance);
    if (advance > 1e-4) pose(sink, advance);
  }
  // Sitting down or standing up: from the seated pose just solved to standing beside the seat (person-glb-sit.ts).
  if (seat !== undefined && targets.settled !== undefined && targets.settled < 1) {
    const at = (name: string): Vector3 => places.get(name)!.clone(), turn = (name: string): Quaternion => turns.get(name)!.clone();
    const motion: SitRig = { restOf, places, turns, soles: rig.soles, set, reach: rig.legLength * standingReach,
      chain: (names, goal, pole, end) => {
        const leg = names[0].startsWith("thigh");
        chain(names, goal, pole, end, leg ? motion.reach : 0, restBend(names, leg || desk !== undefined));
      },
      root: (place) => { rig.bones.get("root")?.position.copy(place); } };
    poseSitting(motion, { root: at("root"), feet: sides.map((s) => at("foot." + s)), footTurns: sides.map((s) => turn("foot." + s)),
      knees: sides.map((s) => at("shin." + s)), shoulders: sides.map((s) => at("upperarm." + s)), elbows: sides.map((s) => at("lowerarm." + s)),
      wrists: sides.map((s) => at("wrist." + s)), armTurns: sides.map((s) => ["upperarm", "lowerarm", "twist", "wrist"].map((n) => turn(n + "." + s))), pelvis, chest, head,
      floor: targets.floor! * scale, ...(desk !== undefined && { top: desk * scale }), stand: toCharacter(targets.stand ?? [0, 0, 0], scale),
      ...(targets.facing && { facing: toCharacter(targets.facing) }), ...(standing && { standing }) }, targets.settled);
  }
  function restBend([upper, lower, end]: readonly [string, string, string], absolute: boolean): Vector3 {
    const side = absolute ? square(restOf(lower).clone().sub(restOf(upper)), restOf(end).clone().sub(restOf(upper)))
      : square(restOf(end).clone().sub(restOf(lower)), restOf(lower).clone().sub(restOf(upper)));
    if (upper.startsWith("thigh") && side.z < .001) side.set(0, 0, 1);
    return side.applyQuaternion(turns.get(parents[upper]!)!);
  }
  // Upper to lower to end joint reaching `goal` at the limb's own lengths, bent toward `pole` (or, for a limb near
  // straight, its rest bend `fallback`), the end joint turned by `end` from the lower one's turn.
  function chain([upper, lower, end]: readonly [string, string, string], goal: Vector3, pole: Vector3, endTurn: (lower: Quaternion, axis: Vector3) => Quaternion,
    ease = 0, fallback?: Vector3): void {
    const parent = turns.get(parents[upper]!)!, arm = upper.startsWith("upperarm");
    const root = places.get(parents[upper]!)!.clone().add(restOf(upper).clone().sub(restOf(parents[upper]!)).applyQuaternion(parent));
    const l1 = restOf(upper).distanceTo(restOf(lower)), l2 = restOf(lower).distanceTo(restOf(end));
    const upperRest = restOf(lower).clone().sub(restOf(upper)), lowerRest = restOf(end).clone().sub(restOf(lower));
    const bendRest = fallback ?? (arm ? square(lowerRest, upperRest) : square(upperRest, restOf(end).clone().sub(restOf(upper)))).applyQuaternion(parent);
    if (!arm && ease > 0) {
      // A stride can move the ankle past the knee guide. Keep the forward half of the bend plane
      // while retaining the lateral step, instead of letting the thigh roll over a straight leg.
      const forward = square(bendRest, goal.clone().sub(root)).normalize();
      pole = pole.clone().addScaledVector(forward, -Math.min(0, pole.dot(forward)));
    }
    const [middle, tip] = twoBone([root.x, root.y, root.z], [goal.x, goal.y, goal.z], l1, l2, [pole.x, pole.y, pole.z], ease, [bendRest.x, bendRest.y, bendRest.z]);
    const knee = new Vector3(...middle), reached = new Vector3(...tip);
    const bend = square(reached.clone().sub(knee), knee.clone().sub(root));
    const side = arm ? square(lowerRest, upperRest) : shinSide(upperRest, lowerRest);
    const upperTurn = aim(upperRest, side, knee.clone().sub(root), bend.lengthSq() > 1e-10 ? bend : side.clone().applyQuaternion(parent));
    set(upper, upperTurn);
    const lowerNow = lowerRest.clone().applyQuaternion(upperTurn).normalize(), lowerTo = reached.clone().sub(knee).normalize();
    const lowerTurn = new Quaternion().setFromUnitVectors(lowerNow, lowerTo).multiply(upperTurn);
    set(lower, lowerTurn);
    if (arm) set("twist." + upper.slice(-1), lowerTurn);
    set(end, endTurn(lowerTurn, lowerTo));
  }
  // Shoulder to elbow to wrist (or hip to knee to ankle): the limb's own lengths reaching the look's target. An arm
  // keeps the look's reach relative to its shoulder (the arms differ in length); a leg its absolute place (the floor).
  function limb([upper, lower, end]: [string, string, string], target: LimbTargets, reach: "relative" | "absolute", endAhead: Vector3, sole?: readonly Vector3[], advance = 0): void {
    const parent = turns.get(parents[upper]!)!;
    const root = places.get(parents[upper]!)!.clone().add(restOf(upper).clone().sub(restOf(parents[upper]!)).applyQuaternion(parent));
    const l1 = restOf(upper).distanceTo(restOf(lower)), l2 = restOf(lower).distanceTo(restOf(end));
    const lookRoot = toCharacter(target.root, scale), lookEnd = toCharacter(target.end, scale), lookMiddle = toCharacter(target.middle, scale);
    if (advance > 0 && reach === "absolute") lookEnd.z += advance;
    const lookLength = lookMiddle.distanceTo(lookRoot) + lookEnd.distanceTo(lookMiddle);
    const arm = upper.startsWith("upperarm"), sits = seat !== undefined && !arm, sideIndex = upper.endsWith("L") ? 0 : 1;
    const held = arm && !!targets.held?.[sideIndex];
    let goal = reach === "absolute" || held ? lookEnd.clone() : root.clone().add(lookEnd.clone().sub(lookRoot).multiplyScalar((l1 + l2) / Math.max(lookLength, 1e-6)));
    let pole = lookMiddle.clone().sub(lookRoot), hang = -Infinity;
    const rollLift = sits && targets.roll !== undefined && (targets.settled === undefined || targets.settled >= 1)
      ? .038 * smooth(0, .06, targets.roll) * smooth(1, .94, targets.roll) : 0;
    // How high the wearer's ankle stands over its lowest sole point at rest, and the look's floor under its sole.
    const floor = (sits && targets.floor !== undefined ? targets.floor * scale
      : target.sole ? Math.min(...target.sole.map((p) => toCharacter(p, scale).y)) : lookEnd.y) + rollLift;
    let forward = toCharacter(targets.pelvisFrame.forward).setY(0);
    forward = forward.lengthSq() > 1e-12 ? forward.normalize() : new Vector3(0, 0, 1);
    if (sits) {
      const ahead = pole.clone().setY(0);
      if (ahead.lengthSq() > 1e-12) forward = ahead.normalize();
    }
    const levelFoot = sits
      ? new Quaternion().setFromUnitVectors(new Vector3(0, 0, 1), forward)
        .multiply(new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), -rig.soleLevel[sideIndex]!))
      : undefined;
    if (sits) {
      const standing = sole?.length ? -sole.reduce((m, p) => Math.min(m, p.clone().applyQuaternion(levelFoot!).y), Infinity) : 0;
      const [ankle, knee] = seatedLeg(root, forward, floor - rollLift + standing, l1, l2, lapDrop);
      goal = rollLift > 0 ? ankle.addScaledVector(forward, -rollLift * 1.4).setY(ankle.y + rollLift) : ankle;
      hang = knee.y - l2;
      pole = knee.sub(root);
    }
    const top = desk === undefined ? undefined : desk * scale;
    const onDesk = top !== undefined && Math.abs(lookEnd.y - top) <= onTop * scale;
    const lap = arm && targets.kind === "seated" && !onDesk && !held && isLapHand(targets, sideIndex, scale, lookEnd);
    const fallback = restBend([upper, lower, end], reach === "absolute");
    const tipWay = toCharacter(target.tip, scale).sub(lookEnd);
    const plant = arm ? 0 : sits && sole?.length ? 1
      : sole?.length && target.sole && targets.kind === "standing" ? planted(target.sole.map((p) => toCharacter(p, scale)), lookEnd) : 0;
    const ease = sits ? 0 : (l1 + l2) * standingReach * plant;
    const solve = (): void => chain([upper, lower, end], goal, pole, (lowerTurn, axis) => {
      if (levelFoot) return levelFoot.clone();
      const axialRoll = (handTurn: Quaternion): Quaternion => {
        const d = handTurn.clone().multiply(lowerTurn.clone().invert()), proj = axis.x * d.x + axis.y * d.y + axis.z * d.z;
        const tw = new Quaternion(axis.x * proj, axis.y * proj, axis.z * proj, d.w);
        return tw.lengthSq() > 1e-8 ? new Quaternion().slerp(tw.normalize(), .5).multiply(lowerTurn) : lowerTurn;
      };
      if (lap) {
        const tilt = Math.min(.62, lapTilt * 1.15);
        const handTurn = aim(endAhead, rig.handPalm[sideIndex]!, new Vector3(0, -Math.sin(tilt), Math.cos(tilt)), new Vector3(0, -1, 0));
        set("twist." + upper.slice(-1), axialRoll(handTurn));
        return handTurn;
      }
      const palm = arm ? targets.palms?.[sideIndex] : undefined;
      if (palm) {
        const handTurn = aim(endAhead, rig.handPalm[sideIndex]!, tipWay.clone().normalize(), toCharacter(palm).normalize());
        set("twist." + upper.slice(-1), axialRoll(handTurn));
        return handTurn;
      }
      const endNow = endAhead.clone().applyQuaternion(lowerTurn).normalize();
      if (tipWay.lengthSq() <= 1e-12) return lowerTurn;
      let targetWay = tipWay.clone().normalize();
      if (arm && axis.angleTo(targetWay) > 1.05) {
        const perp = square(targetWay, axis);
        if (perp.lengthSq() > 1e-10) targetWay = axis.clone().multiplyScalar(Math.cos(1.05)).addScaledVector(perp.normalize(), Math.sin(1.05));
      }
      const handTurn = new Quaternion().setFromUnitVectors(endNow, targetWay).multiply(lowerTurn);
      if (arm && (targets.kind !== "standing" || onDesk)) set("twist." + upper.slice(-1), axialRoll(handTurn));
      return handTurn;
    }, ease, fallback);
    solve();
    if (arm) {
      if (top !== undefined && sole?.length && onDesk && !held) {
        for (let pass = 0; pass < 8; pass++) {
          const hand = turns.get(end)!, wrist = places.get(end)!, elbow = places.get(lower)!;
          const low = wrist.y + sole.reduce((m, p) => Math.min(m, p.clone().applyQuaternion(hand).y), Infinity);
          const elbowGap = top + .145 - elbow.y, handGap = top + handClear - low;
          if (Math.abs(handGap) < 1e-5 && elbowGap <= 0) break;
          if (elbowGap > 0) pole.y += elbowGap * 5;
          goal.y += handGap + (elbowGap > 0 ? Math.min(.085, elbowGap * .65) : 0);
          solve();
        }
      }
      if (clothCache && !held && rig.fingerHands[sideIndex]?.length) {
        clearHandCloth(clothCache, rig.fingerHands[sideIndex]!, root, goal, places.get("thigh." + sides[sideIndex]) ?? hips,
          places.get("shin." + sides[sideIndex]), lap, onDesk, (l1 + l2) * .96, sideIndex ? -1 : 1, rig.legLength / .82,
          () => places.get(end)!, () => turns.get(end)!, solve);
      }
      return;
    }
    if (!sole?.length || !plant || !sits && !target.sole) return;
    const base = goal.y, lowest = (turn: Quaternion): number => sole.reduce((m, p) => Math.min(m, p.clone().applyQuaternion(turn).y), Infinity);
    for (let pass = 0; pass < 2; pass++) {
      goal.y = Math.max(hang, base + plant * (floor - lowest(turns.get(end)!) - base));
      solve();
    }
    if (sits) return;
    const apart = root.clone().sub(goal), level = Math.hypot(apart.x, apart.z), easy = softReach(l1, l2, ease);
    sink = Math.max(sink, plant * (apart.y - Math.sqrt(Math.max(easy * easy - level * level, 0))));
  }
  poseFingers(rig, targets.grip);
  rig.bendKnees();
  driveCorrectives(rig.correctives);
  return { places, turns };
}

function isLapHand(targets: RigTargets, i: number, scale: number, lookEnd: Vector3): boolean {
  const lookThigh = toCharacter(targets.legs[i]!.root, scale);
  return lookEnd.y < lookThigh.y + .22 * scale && lookEnd.z > lookThigh.z;
}
