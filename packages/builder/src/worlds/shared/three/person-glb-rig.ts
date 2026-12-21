// Drives a noopolis.person-glb.v1 character's 65-joint MPFB2 skeleton from a person look's rig targets
// (layout/person-rig-targets.ts): the hips go where the look's pelvis is, the torso turns by the look's pelvis, chest
// and head frames, and each arm and leg reaches its target by an analytic two-bone solve with the look's elbow or knee
// as its pole, so a seated character's feet stay on the floor and its hands on the desk. Fingers, eyes and hair keep
// their rest. The contract's rest skeleton has every joint unrotated, so a joint's rest offset from its parent is the
// difference of their rest places. Works in the character's own frame: metres, +Y up, facing +Z, its left at +X.
import { Matrix4, PropertyBinding, Quaternion, Vector3, type Bone, type Object3D } from "three";
import { softReach, twoBone, type LimbTargets, type PartFrame, type RigTargets, type Triple } from "../layout/index.ts";
import { driveCorrectives, poseCorrectives, type PoseCorrectives } from "./person-glb-correctives.ts";
import { personSoles } from "./person-glb-soles.ts";

const sides = ["L", "R"] as const;
// Parents first, as the contract nests them.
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
  // Hip to knee to ankle, and shoulder to elbow to wrist, at rest (the left side).
  legLength: number;
  armLength: number;
  // The way the hand points at rest, from the wrist toward the knuckles, per side.
  handAhead: readonly [Vector3, Vector3];
  // Morph targets keyed to the joints' turns (person-glb-correctives.ts), set at the end of each pose.
  correctives: PoseCorrectives;
  // Each foot's sole at rest, from its ankle, per side (person-glb-soles.ts).
  soles: readonly [readonly Vector3[], readonly Vector3[]];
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
  return { bones, rest, legLength: span("thigh.L", "shin.L") + span("shin.L", "foot.L"),
    armLength: span("upperarm.L", "lowerarm.L") + span("lowerarm.L", "wrist.L"), handAhead, correctives: poseCorrectives(scene, bones),
    soles: personSoles(scene, sides.map((s) => bones.get("foot." + s)!), sides.map((s) => at("foot." + s))) as [Vector3[], Vector3[]] };
}

// The look's frame to the character's: ahead (+X) becomes +Z, its right (+Z) becomes -X.
const toCharacter = (v: Triple, scale = 1): Vector3 => new Vector3(-v[2] * scale, v[1] * scale, v[0] * scale);
const basis = new Matrix4();
function frameTurn(frame: PartFrame): Quaternion {
  const right = toCharacter(frame.right), up = toCharacter(frame.up), forward = toCharacter(frame.forward);
  return new Quaternion().setFromRotationMatrix(basis.makeBasis(right.negate(), up, forward));
}
// How straight a standing leg may reach: a slight bend at the knee, as people stand.
const standingReach = .99;
// The foot's rest way, toes ahead and a little down, as the look's standing foot.
const footAhead = new Vector3(0, -.38, .925).normalize();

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

// How far a sole faces the floor, from 0 (tipped past 60 degrees) to 1 (within 30): its heel and toe points under the
// look's foot and the ankle above them, in the character's frame.
function planted([heel, toes]: readonly Vector3[], ankle: Vector3): number {
  const along = toes!.clone().sub(heel!), up = square(ankle.clone().sub(heel!), along), cos = up.y / Math.max(up.length(), 1e-9);
  const x = Math.min(1, Math.max(0, (cos - .5) / (Math.sqrt(3) / 2 - .5)));
  return x * x * (3 - 2 * x);
}

// Seated, a character whose thighs are shorter than the look's would bring its knees back into the seat: its hips
// slide forward along the seat until its knees are where the look's are.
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
  const pelvis = frameTurn(targets.pelvisFrame), chest = frameTurn(targets.chestFrame), head = frameTurn(targets.headFrame);
  const hips = toCharacter(targets.pelvis, scale).add(seatShift(rig, targets, scale));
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
      limb(["upperarm", "lowerarm", "wrist"].map((n) => n + "." + side) as [string, string, string], arm, "relative", rig.handAhead[i]!);
      limb(["thigh", "shin", "foot"].map((n) => n + "." + side) as [string, string, string], leg, "absolute", footAhead, rig.soles[i], advance);
    });
  };
  pose(0);
  if (sink > 0) pose(sink);
  // Seated on a sofa: if the character's fixed limb lengths still place a knee or hanging shin behind the measured
  // cushion front edge, slide the sitter forward on the cushion until the calf clears the edge (never off the seat).
  if (targets.sofa) {
    const front = targets.sofa.front * scale, seat = targets.sofa.seat * scale, clearance = .055 * scale;
    let need = 0;
    for (const side of sides) {
      const knee = places.get("shin." + side), foot = places.get("foot." + side);
      if (!knee || !foot || foot.y >= seat - .05 * scale) continue;
      need = Math.max(need, front + clearance - knee.z, front + clearance - foot.z);
    }
    const maxAdvance = Math.max(0, front - .04 * scale - hips.z);
    const advance = Math.min(need, maxAdvance);
    if (advance > 1e-4) pose(sink, advance);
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
    const goal = reach === "absolute" ? lookEnd : root.clone().add(lookEnd.clone().sub(lookRoot).multiplyScalar((l1 + l2) / Math.max(lookLength, 1e-6)));
    const pole = lookMiddle.clone().sub(lookRoot);
    // Where the solve bends the limb once the look's pole lines up with it. A leg bends to its knee's own rest side, off
    // the hip to ankle line: the shin's side is the opposite way, so a nearly straight leg would buckle backward there,
    // its knee plane spinning as the two cross and its thigh rolling half a turn. Arms keep the side they were fitted to.
    const restBend = (reach === "absolute"
      ? square(restOf(lower).clone().sub(restOf(upper)), restOf(end).clone().sub(restOf(upper)))
      : square(restOf(end).clone().sub(restOf(lower)), restOf(lower).clone().sub(restOf(upper)))).applyQuaternion(parent);
    const upperRest = restOf(lower).clone().sub(restOf(upper)), lowerRest = restOf(end).clone().sub(restOf(lower));
    const tipWay = toCharacter(target.tip, scale).sub(lookEnd);
    // How much a standing look's foot stands on its sole: fully while the sole faces the floor within 30 degrees, as a
    // planted or stepping foot does, nothing once it tips past 60 (asleep, the soles face the foot of the bed). A seated
    // leg stays as fitted to its seat: its hips cannot sink, and lower feet would press its thighs into the seat's edge.
    const plant = sole?.length && target.sole && targets.kind === "standing" ? planted(target.sole.map((p) => toCharacter(p, scale)), lookEnd) : 0;
    // The hips sink to keep a standing leg within reach (below), so it may straighten to a slight bend without easing.
    const ease = (l1 + l2) * standingReach * plant;
    const solve = (): void => {
      const [middle, tip] = twoBone([root.x, root.y, root.z], [goal.x, goal.y, goal.z], l1, l2, [pole.x, pole.y, pole.z], ease, [restBend.x, restBend.y, restBend.z]);
      const knee = new Vector3(...middle), reached = new Vector3(...tip);
      const bend = square(reached.clone().sub(knee), knee.clone().sub(root));
      const upperTurn = aim(upperRest, square(lowerRest, upperRest), knee.clone().sub(root),
        bend.lengthSq() > 1e-10 ? bend : square(lowerRest, upperRest).applyQuaternion(parent));
      set(upper, upperTurn);
      const lowerNow = lowerRest.clone().applyQuaternion(upperTurn).normalize(), lowerTo = reached.clone().sub(knee).normalize();
      const lowerTurn = new Quaternion().setFromUnitVectors(lowerNow, lowerTo).multiply(upperTurn);
      set(lower, lowerTurn);
      // The forearm's twist joint turns with it, so the wrist hangs off the forearm's end.
      if (upper.startsWith("upperarm")) set("twist." + upper.slice(-1), lowerTurn);
      const endNow = endAhead.clone().applyQuaternion(lowerTurn).normalize();
      set(end, tipWay.lengthSq() > 1e-12 ? new Quaternion().setFromUnitVectors(endNow, tipWay.clone().normalize()).multiply(lowerTurn) : lowerTurn);
    };
    solve();
    if (!sole?.length || !target.sole || !plant) return;
    // The character's shoe is not the look's foot: its sole sits another height under the ankle. Once posed, the
    // lowest point of the shoe goes as high as the lowest of the look's sole, heel or toes, and the leg solves again
    // (twice, so the sole lands within a hair as the foot settles), so a planted foot stands on the floor and a
    // lifted one clears it by as much as the look's does. Height alone: a planted foot never slides.
    const floor = Math.min(...target.sole.map((p) => toCharacter(p, scale).y));
    for (let pass = 0; pass < 2; pass++) {
      const foot = turns.get(end)!;
      goal.y = lookEnd.y + plant * (floor - sole.reduce((m, p) => Math.min(m, p.clone().applyQuaternion(foot).y), Infinity) - lookEnd.y);
      solve();
    }
    // The drop that brings the hips within the leg's easy reach of its ankle, straight down.
    const apart = root.clone().sub(goal), level = Math.hypot(apart.x, apart.z), easy = softReach(l1, l2, ease);
    sink = Math.max(sink, plant * (apart.y - Math.sqrt(Math.max(easy * easy - level * level, 0))));
  }
  driveCorrectives(rig.correctives);
  return places;
}
