// Drives a noopolis.person-glb.v1 character's 65-joint MPFB2 skeleton from a person look's rig targets
// (layout/person-rig-targets.ts) in the character's own frame: metres, +Y up, facing +Z, its left at +X.
import { Matrix4, PropertyBinding, Quaternion, Vector3, type Bone, type Object3D } from "three";
import { smooth } from "../../core/index.ts";
import { softReach, twoBone, type LimbTargets, type PartFrame, type RigTargets, type Triple } from "../layout/index.ts";
import { driveCorrectives, poseCorrectives, type PoseCorrectives } from "./person-glb-correctives.ts";
import { kneeCorrectives } from "./person-glb-knees.ts";
import { poseFingers } from "./person-glb-fingers.ts";
import { poseSitting, type SitRig } from "./person-glb-sit.ts";
import { personSoles, seatedFit, seatSupport, type SeatSupport } from "./person-glb-soles.ts";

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
  correctives: PoseCorrectives;
  bendKnees: () => void;
  soles: readonly [readonly Vector3[], readonly Vector3[]];
  hands: readonly [readonly Vector3[], readonly Vector3[]];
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
  const handAhead = sides.map((side) => {
    const wrist = at("wrist." + side), knuckles = new Vector3(), fingers = bones.get("wrist." + side)!.children.filter((child) => /^finger\d+$/.test(child.name));
    for (const finger of fingers) knuckles.add(at(finger.name));
    return fingers.length ? knuckles.divideScalar(fingers.length).sub(wrist).normalize() : new Vector3(0, -1, 0);
  }) as [Vector3, Vector3];
  const bendKnees = kneeCorrectives(scene, bones);
  const support = seatSupport(scene, sides.map((s) => bones.get("thigh." + s)!), sides.map((s) => bones.get("shin." + s)!),
    at("thigh.L"), (i, slope) => seatedTurns(at, sides[i]!, slope));
  const soles = personSoles(scene, sides.map((s) => bones.get("foot." + s)!), sides.map((s) => at("foot." + s))) as [Vector3[], Vector3[]];
  poseFingers({ bones }, undefined);
  const hands = personSoles(scene, sides.map((s) => bones.get("wrist." + s)!), sides.map((s) => at("wrist." + s)), Infinity) as [Vector3[], Vector3[]];
  for (const [name, bone] of bones) if (/^finger\d+$/.test(name)) bone.quaternion.identity();
  return { bones, rest, bendKnees, legLength: span("thigh.L", "shin.L") + span("shin.L", "foot.L"),
    armLength: span("upperarm.L", "lowerarm.L") + span("lowerarm.L", "wrist.L"), handAhead, correctives: poseCorrectives(scene, bones),
    soles, hands, support };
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
// How straight a standing leg may reach: a slight bend at the knee, as people stand.
const standingReach = .997;
// The foot's rest way, toes ahead and a little down, as the look's standing foot.
const footAhead = new Vector3(0, -.38, .925).normalize();

// A frame turned only about the vertical: the way it faces, laid level.
function upright(frame: PartFrame): PartFrame {
  const [x, , z] = frame.forward, length = Math.hypot(x, z) || 1, forward: Triple = [x / length, 0, z / length];
  return { right: [-forward[2], 0, forward[0]], up: [0, 1, 0], forward };
}

// The turn taking a bone along `from`, bent toward `fromSide`, to lie along `to`, bent toward `toSide`.
function aim(from: Vector3, fromSide: Vector3, to: Vector3, toSide: Vector3): Quaternion {
  const frame = (d: Vector3, side: Vector3): Matrix4 => {
    const x = d.clone().normalize(), y = side.clone().addScaledVector(x, -side.dot(x)).normalize(), z = new Vector3().crossVectors(x, y);
    return new Matrix4().makeBasis(x, y, z);
  };
  const a = frame(from, fromSide), b = frame(to, toSide);
  return new Quaternion().setFromRotationMatrix(b.multiply(a.transpose()));
}
const square = (v: Vector3, along: Vector3): Vector3 => v.clone().addScaledVector(along, -v.dot(along) / Math.max(along.lengthSq(), 1e-12));

// A straight or slightly reversed bind knee does not define a usable hinge. The front of a
// standing character is +Z, so the shin folds toward -Z relative to the thigh.
function shinSide(thigh: Vector3, shin: Vector3): Vector3 {
  const side = square(shin, thigh);
  return side.z < -.001 ? side : new Vector3(0, 0, -1);
}

// How far a sole faces the floor, from 0 (tipped past 60 degrees) to 1 (within 30): its heel and toe points under the
// look's foot and the ankle above them, in the character's frame.
function planted([heel, toes]: readonly Vector3[], ankle: Vector3): number {
  const along = toes!.clone().sub(heel!), up = square(ankle.clone().sub(heel!), along), cos = up.y / Math.max(up.length(), 1e-9);
  const x = Math.min(1, Math.max(0, (cos - .5) / (Math.sqrt(3) / 2 - .5)));
  return x * x * (3 - 2 * x);
}

// Seated, how far a foot may tip onto its toes to reach the floor from a seat too high for the shin.
const toesDown = 5 * Math.PI / 12;
// How far a hand on a tabletop stays over it, in the character's metres, and how near the top a look's wrist lies
// when its hand is on it (in the look's units): one lower rests in the lap, one higher is raised off the table.
const handClear = .008, onTop = .07;

// Slope the thigh toward the floor. A shin longer than the remaining height angles forward.
function seatedLeg(root: Vector3, ahead: Vector3, ankle: number, l1: number, l2: number, drop: number): [Vector3, Vector3] {
  const knee = root.clone().addScaledVector(ahead, Math.sqrt(l1 * l1 - drop * drop)).setY(root.y - drop);
  const down = Math.min(l2, Math.max(0, knee.y - ankle));
  return [knee.clone().addScaledVector(ahead, Math.sqrt(Math.max(l2 * l2 - down * down, 0))).setY(knee.y - down), knee];
}

// In a room that gives no floor under its seat, a character whose thighs are shorter than the look's would bring its
// knees back into the seat: its hips slide forward along the seat until its knees are where the look's are.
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

/** How far the joints are from where the solve put them (for tests): each joint's world place in the character frame. */
export type RigPlaces = Map<string, Vector3>;

/** Poses the rig after `targets`. `scale` turns the look's units into the character's metres. Returns each solved
 * joint's place in the character's frame. */
export function poseRig(rig: PersonRig, targets: RigTargets, scale: number): RigPlaces {
  // Sitting down or standing up starts from the body as it stands: posed first after the standing look.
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
  // Seated where the room gives the seat and the floor under it, the pelvis sits upright on the seat, turned only about
  // the vertical; the spine above takes the lean. Elsewhere a seated character follows the look as it always has.
  const seated = targets.kind === "seated" && targets.seat !== undefined && targets.floor !== undefined;
  const pelvis = frameTurn(seated ? upright(targets.pelvisFrame) : targets.pelvisFrame), chest = frameTurn(targets.chestFrame), head = frameTurn(targets.headFrame);
  // Seated, the hips rest on the seat: the lower hip joint, as the pelvis turns, as far over it as the wearer's thighs
  // reach under them.
  const seat = seated ? targets.seat : undefined, desk = seated ? targets.top : undefined;
  const hips = toCharacter(targets.pelvis, scale);
  let lapDrop = 0;
  if (seat === undefined) hips.add(seatShift(rig, targets, scale));
  else {
    const down = Math.min(...sides.map((s) => restOf("thigh." + s).clone().sub(restOf("root")).applyQuaternion(pelvis).y));
    const thigh = restOf("thigh.L").distanceTo(restOf("shin.L")), shin = restOf("shin.L").distanceTo(restOf("foot.L"));
    const sole = rig.soles[0].length ? -Math.min(...rig.soles[0].map(p => p.y)) : Infinity;
    const support = seatedFit(rig.support, thigh, (seat - targets.floor!) * scale, shin + sole, ((desk ?? Infinity) - seat) * scale);
    hips.y = seat * scale + support.depth - down;
    lapDrop = support.drop;
    // Place seated hips relative to the measured backrest in character metres so fallback look scale cannot shift them.
    if (targets.back !== undefined && desk === undefined) hips.z = -targets.back * scale + Math.max(.133, rig.support.back + .012);
    // On a deep chair, slide forward enough that hanging shins clear the cushion's front edge without pushing into the desk.
    if (targets.front !== undefined) {
      const span = Math.sqrt(thigh * thigh - lapDrop * lapDrop);
      const slide = Math.min(.095, Math.max(0, targets.front * scale + .11 - (hips.z + span)));
      if (slide > 0) hips.z += slide;
    }
  }
  // How far the hips sink: what a standing leg lacks to put its sole on the look's. Posed once as the look stands, then
  // again lowered by that, which is nothing wherever the legs reach.
  let sink = 0;
  const pose = (drop: number, advance = 0): void => {
    rig.bones.get("root")?.position.set(hips.x, hips.y - drop, hips.z + advance);
    const torsoTurns = [pelvis, pelvis, pelvis.clone().slerp(chest, .5), chest, chest.clone().slerp(head, .5), head];
    torso.forEach((name, i) => set(name, torsoTurns[i]!));
    for (const side of sides) for (const name of ["clavicle." + side, "chest." + side]) set(name, chest);
    sides.forEach((side, i) => {
      const arm = targets.arms[i]!, leg = targets.legs[i]!;
      limb(["thigh", "shin", "foot"].map((n) => n + "." + side) as [string, string, string], leg, "absolute", footAhead, rig.soles[i], advance);
      limb(["upperarm", "lowerarm", "wrist"].map((n) => n + "." + side) as [string, string, string], arm, desk === undefined ? "relative" : "absolute",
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
  function chain([upper, lower, end]: readonly [string, string, string], goal: Vector3, pole: Vector3, endTurn: (lower: Quaternion) => Quaternion,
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
    // The forearm's twist joint turns with it, so the wrist hangs off the forearm's end.
    if (arm) set("twist." + upper.slice(-1), lowerTurn);
    set(end, endTurn(lowerTurn));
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
    let goal = reach === "absolute" ? lookEnd.clone() : root.clone().add(lookEnd.clone().sub(lookRoot).multiplyScalar((l1 + l2) / Math.max(lookLength, 1e-6)));
    let pole = lookMiddle.clone().sub(lookRoot), hang = -Infinity;
    const rollLift = sits && targets.roll !== undefined && (targets.settled === undefined || targets.settled >= 1)
      ? .038 * smooth(0, .06, targets.roll) * smooth(1, .94, targets.roll) : 0;
    // How high the wearer's ankle stands over its lowest sole point at rest, and the look's floor under its sole.
    const floor = (sits && targets.floor !== undefined ? targets.floor * scale
      : target.sole ? Math.min(...target.sole.map((p) => toCharacter(p, scale).y)) : lookEnd.y) + rollLift;
    if (sits) {
      const ahead = pole.clone().setY(0), standing = sole?.length ? -sole.reduce((m, p) => Math.min(m, p.y), Infinity) : 0;
      const forward = ahead.lengthSq() > 1e-12 ? ahead.normalize() : toCharacter(targets.pelvisFrame.forward);
      const [ankle, knee] = seatedLeg(root, forward, floor - rollLift + standing, l1, l2, lapDrop);
      goal = rollLift > 0 ? ankle.addScaledVector(forward, -rollLift * 1.4).setY(ankle.y + rollLift) : ankle;
      hang = knee.y - l2;
      pole = knee.sub(root);
    }
    const lapSupport = arm && seat !== undefined && desk === undefined ? lapHeight(targets, sideIndex, scale, lookEnd, places, rig.support.lap) : undefined;
    if (lapSupport !== undefined && goal.y > lapSupport + .035) goal.y = lapSupport + .028;
    // Where the solve bends the limb once the look's pole lines up with it. A leg bends to its knee's own rest side, off
    // the hip to ankle line: the shin's side is the opposite way, so a nearly straight leg would buckle backward there,
    // its knee plane spinning as the two cross and its thigh rolling half a turn. Arms keep the side they were fitted to.
    const fallback = restBend([upper, lower, end], reach === "absolute");
    const tipWay = toCharacter(target.tip, scale).sub(lookEnd);
    // How much a standing look's foot stands on its sole: fully while the sole faces the floor within 30 degrees, as a
    // planted or stepping foot does, nothing once it tips past 60 (asleep, the soles face the foot of the bed). A seated
    // leg stays as fitted to its seat: its hips cannot sink, and lower feet would press its thighs into the seat's edge.
    const plant = arm ? 0 : sits && sole?.length ? 1
      : sole?.length && target.sole && targets.kind === "standing" ? planted(target.sole.map((p) => toCharacter(p, scale)), lookEnd) : 0;
    // The hips sink to keep a standing leg within reach (below), so it may straighten to a slight bend without easing.
    const ease = sits ? 0 : (l1 + l2) * standingReach * plant;
    const solve = (): void => chain([upper, lower, end], goal, pole, (lowerTurn) => {
      const endNow = endAhead.clone().applyQuaternion(lowerTurn).normalize();
      return tipWay.lengthSq() > 1e-12 ? new Quaternion().setFromUnitVectors(endNow, tipWay.clone().normalize()).multiply(lowerTurn) : lowerTurn;
    }, ease, fallback);
    solve();
    if (arm) {
      if (lapSupport !== undefined && sole?.length) {
        for (let pass = 0; pass < 2; pass++) {
          const low = places.get(end)!.y + sole.reduce((m, p) => Math.min(m, p.clone().applyQuaternion(turns.get(end)!).y), Infinity);
          if (Math.abs(lapSupport + .004 - low) < .002) break;
          goal.y += lapSupport + .004 - low;
          solve();
        }
        return;
      }
      // A hand the look lays on the tabletop lies on it: its lowest point just over the top, the wrist moved by the
      // difference (twice, as the hand turns with the arm).
      const top = desk === undefined ? undefined : desk * scale;
      if (top === undefined || !sole?.length || Math.abs(lookEnd.y - top) > onTop * scale) return;
      for (let pass = 0; pass < 4; pass++) {
        const hand = turns.get(end)!, wrist = places.get(end)!, elbow = places.get(lower)!;
        const low = wrist.y + sole.reduce((m, p) => Math.min(m, p.clone().applyQuaternion(hand).y), Infinity);
        const elbowGap = top + .145 - elbow.y, handGap = top + handClear - low;
        if (Math.abs(handGap) < 1e-5 && elbowGap <= 0) return;
        if (elbowGap > 0) pole.y += elbowGap * 5;
        goal.y += handGap + (elbowGap > 0 ? Math.min(.085, elbowGap * .65) : 0);
        solve();
      }
      return;
    }
    if (!sole?.length || !plant || !sits && !target.sole) return;
    // The character's shoe is not the look's foot: its sole sits another height under the ankle. Once posed, the
    // lowest point of the shoe goes as high as the lowest of the look's sole, heel or toes, and the leg solves again
    // (twice, so the sole lands within a hair as the foot settles), so a planted foot stands on the floor and a
    // lifted one clears it by as much as the look's does. Height alone: a planted foot never slides.
    const base = goal.y, lowest = (turn: Quaternion): number => sole.reduce((m, p) => Math.min(m, p.clone().applyQuaternion(turn).y), Infinity);
    for (let pass = 0; pass < 2; pass++) {
      // A seated leg goes no lower than its shin hangs from a level thigh.
      goal.y = Math.max(hang, base + plant * (floor - lowest(turns.get(end)!) - base));
      solve();
    }
    if (sits) {
      // A shin too short for the seat leaves its foot over the floor: the foot tips onto its toes until they touch.
      const foot = turns.get(end)!, ankle = places.get(end)!, ahead = toCharacter(target.tip, scale).sub(lookEnd).setY(0);
      if (ankle.y + lowest(foot) <= floor + 1e-5 || ahead.lengthSq() < 1e-12) return;
      const side = new Vector3(0, 1, 0).cross(ahead).normalize(), turn = (angle: number): Quaternion => new Quaternion().setFromAxisAngle(side, angle).multiply(foot);
      let low = 0, high = toesDown;
      for (let step = 0; step < 12; step++) {
        const mid = (low + high) / 2;
        if (ankle.y + lowest(turn(mid)) > floor) low = mid;
        else high = mid;
      }
      set(end, turn(high));
      return;
    }
    // The drop that brings the hips within the leg's easy reach of its ankle, straight down.
    const apart = root.clone().sub(goal), level = Math.hypot(apart.x, apart.z), easy = softReach(l1, l2, ease);
    sink = Math.max(sink, plant * (apart.y - Math.sqrt(Math.max(easy * easy - level * level, 0))));
  }
  poseFingers(rig, targets.grip);
  rig.bendKnees();
  driveCorrectives(rig.correctives);
  return { places, turns };
}

function lapHeight(targets: RigTargets, i: number, scale: number, lookEnd: Vector3, places: RigPlaces, lap: number): number | undefined {
  const lookThigh = toCharacter(targets.legs[i]!.root, scale), lookKnee = toCharacter(targets.legs[i]!.middle, scale);
  if (lookEnd.y >= lookThigh.y + .18 * scale || lookEnd.z <= lookThigh.z) return undefined;
  const thigh = places.get("thigh." + sides[i])!, knee = places.get("shin." + sides[i])!;
  const t = Math.max(0, Math.min(1, (lookEnd.z - lookThigh.z) / Math.max(lookKnee.z - lookThigh.z, 1e-4)));
  return thigh.y + (knee.y - thigh.y) * t + lap;
}
