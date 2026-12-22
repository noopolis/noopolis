// Sitting down and standing up on a character's own legs (person-glb-rig.ts), at a seat tucked under a desk: from
// standing beside the seat, where the walk to it ends, the body turns its back to the seat's side, steps its feet round,
// leans over them and lowers onto the seat's near edge facing out, lifts its hands over the tabletop's height, then
// swivels in on the seat to face the desk, its feet stepping round under it, and lays its hands on the desk. Standing up
// is the same motion run back. The feet stay planted and move only while lifted. One pose for each point of the motion
// (`settled`, 0 standing to 1 seated), so seeking and replay land where playing does.
import { Quaternion, Vector3 } from "three";
import { smooth } from "../../core/index.ts";

/** What the rig hands the motion: its joints' rest places, the turns and places it has set, and its posing steps. */
export interface SitRig {
  restOf(name: string): Vector3;
  places: ReadonlyMap<string, Vector3>;
  turns: ReadonlyMap<string, Quaternion>;
  reach: number;
  soles: readonly [readonly Vector3[], readonly Vector3[]];
  // The root joint's place, then each joint's turn in the character's frame, parents first.
  root(place: Vector3): void;
  set(name: string, turn: Quaternion): void;
  // Hip to knee to ankle (or shoulder to elbow to wrist) reaching `goal`, bent toward `pole`; the end turned by `end`.
  chain(names: readonly [string, string, string], goal: Vector3, pole: Vector3, end: (lower: Quaternion) => Quaternion): void;
}

/** The seated pose the motion ends in, as the rig solved it, and where the standing body's root stands. */
export interface SitEnds { root: Vector3; feet: readonly Vector3[]; footTurns: readonly Quaternion[]; knees: readonly Vector3[];
  // Per side the seated shoulder, elbow and wrist, and the upper arm's, forearm's, twist's and hand's seated turns.
  shoulders: readonly Vector3[]; elbows: readonly Vector3[]; wrists: readonly Vector3[]; armTurns: readonly (readonly Quaternion[])[]; pelvis: Quaternion; chest: Quaternion;
  head: Quaternion; floor: number; top?: number | undefined; stand: Vector3;
  // The way the standing body faces, where the walk left it; the seat's way when not given.
  facing?: Vector3 | undefined;
  // The standing body as the rig poses a standing look, its joints' places and turns about the look's own place: the
  // motion starts from it exactly. Without it the body stands at rest.
  standing?: { places: ReadonlyMap<string, Vector3>; turns: ReadonlyMap<string, Quaternion> } | undefined }

const sides = ["L", "R"] as const, arms = ["upperarm", "lowerarm", "twist", "wrist"] as const;
const torso = ["root", "spine04", "spine02", "spine01", "neck01", "head"] as const;
const up = new Vector3(0, 1, 0);
// In the character's metres: how far the body leans forward over its feet as its weight passes to the seat (an angle),
// how high a stepping foot lifts, how far over the tabletop a wrist passes, how much the standing knees bend, and how
// far out from the seat's middle the hips first land.
const lean = 25 * Math.PI / 180, lift = .05, over = .085, ease = .01, edge = .25, perch = .04, swing = .07;
// When each part runs, as shares of the motion: turning out with the feet stepping round, lowering onto the seat's edge
// with the lean, the hands onto the lap and up over the tabletop's height, swivelling in with the feet stepping under
// the desk, the hands out onto it, the torso's own seated lean, the arms' last settling, and the first leaving of the
// standing pose.
const phase = { out: [0, .39], inner: [0, .195], outer: [.195, .39], back: [.22, .5], lower: [.28, .6], lean: [.22, .68], lap: [.3, .55],
  raise: [.42, .7], swivel: [.6, .92], innerIn: [.57, .87], outerIn: [.6, .9], reach: [.84, 1], settle: [.85, 1], land: [.9, 1],
  start: [0, .12], perch: [.3, .55], unperch: [.74, .91] } as const;
const share = (u: number, [a, b]: readonly [number, number]): number => smooth(a, b, u);
const flat = (v: Vector3): Vector3 => v.clone().setY(0);

/** Poses `rig` `settled` of the way from standing to seated (0 to 1) between `ends`. */
export function poseSitting(rig: SitRig, ends: SitEnds, settled: number): void {
  const u = Math.min(1, Math.max(0, settled)), restRoot = rig.restOf("root");
  const seatYaw = uprightOf(ends.pelvis), stood = ends.facing ? facingOf(ends.facing) : seatYaw;
  // The way out from the seat's middle to where the body stood, and the body facing it, its back to the seat.
  const outward = flat(ends.stand.clone().sub(ends.root)), way = outward.lengthSq() > 1e-8 ? outward.normalize() : new Vector3(0, 0, 1).applyQuaternion(seatYaw);
  const seatAhead = new Vector3(0, 0, 1).applyQuaternion(seatYaw), along = way.dot(seatAhead), sideways = way.clone().addScaledVector(seatAhead, -along);
  const frontal = along > .75;
  const turnAngle = 2 * Math.acos(Math.min(1, Math.abs(stood.dot(seatYaw)))), needsTurn = turnAngle > .05;
  const outYaw = frontal ? seatYaw : facingOf(way);
  const yaw = frontal
    ? stood.clone().slerp(seatYaw, share(u, needsTurn ? [0, .44] : [0, .25]))
    : stood.clone().slerp(outYaw, share(u, phase.out)).slerp(seatYaw, share(u, phase.swivel));
  const ahead = new Vector3(0, 0, 1).applyQuaternion(yaw), left = new Vector3(1, 0, 0).applyQuaternion(yaw);
  // The standing body: a standing look's pose turned to face as the walk left it and stood on the floor beside the
  // seat, or else the rest pose there, its knees a little bent.
  const given = ends.standing;
  const shift = (p: Vector3): Vector3 => p.clone().applyQuaternion(stood).add(new Vector3(ends.stand.x, ends.floor, ends.stand.z));
  const turnOf = (name: string): Quaternion => stood.clone().multiply(given!.turns.get(name)!);
  const soleLow = Math.min(...sides.map((s, i) => rig.restOf("foot." + s).y + Math.min(0, ...rig.soles[i]!.map((p) => p.y))));
  const legLength = Math.min(...sides.map((s) => rig.restOf("thigh." + s).distanceTo(rig.restOf("shin." + s)) + rig.restOf("shin." + s).distanceTo(rig.restOf("foot." + s))));
  const upright = ends.stand.clone().setY(ends.floor + restRoot.y - soleLow);
  const placed = (name: string): Vector3 => given ? shift(given.places.get(name)!) : rig.restOf(name).clone().sub(restRoot).applyQuaternion(stood).add(upright);
  const standing = given ? placed("root") : upright.clone().setY(upright.y - ease * legLength);
  // The hips: back over the seat's near edge and down onto it, then across to its middle as the body swivels in.
  // Coming from straight before the seat (train seat or turned-out chair), lower straight back onto the cushion
  // without stepping forward first or perching on a side edge.
  const sideHip = ends.root.clone().addScaledVector(sideways, edge).addScaledVector(seatAhead, edge * along * smooth(.5, .9, along));
  const back = frontal ? share(u, needsTurn ? [.36, .9] : [.04, .84]) : share(u, phase.back);
  const lower = frontal ? share(u, needsTurn ? [.46, .94] : [.18, .92]) : share(u, phase.lower);
  const swivel = share(u, phase.swivel);
  const hips = frontal
    ? standing.clone().lerp(ends.root, back).setY(standing.y + (ends.root.y - standing.y) * lower)
    : standing.clone().lerp(sideHip, back).setY(standing.y + (sideHip.y - standing.y) * lower).lerp(ends.root, swivel);
  // Perched on the seat's edge while turning on it, the hips ride a little high, so the thighs pass over the cushion.
  if (!frontal) hips.y += perch * (share(u, phase.perch) - share(u, phase.unperch));
  const bow = lean * Math.sin(Math.PI * share(u, frontal ? (needsTurn ? [.36, .94] : [.04, .92]) : phase.lean));
  const tip = (angle: number): Quaternion => new Quaternion().setFromAxisAngle(left, angle);
  const settle = share(u, frontal ? [.75, 1] : phase.settle);
  // The pelvis takes its seated tilt as it comes down onto the seat, whichever way the body faces, so the seat of the
  // trousers rests on the cushion rather than folding into it.
  const pelvis = tip(bow * .6).multiply(yaw.clone().slerp(yaw.clone().multiply(seatYaw.clone().invert().multiply(ends.pelvis)), lower));
  const chest = tip(bow).multiply(yaw.clone().slerp(ends.chest, settle)), head = tip(bow * .3).multiply(yaw.clone().slerp(ends.head, settle));
  // Seated facing out on the edge: the feet ahead of the knees, hip width apart.
  const thigh = rig.restOf("thigh.L").distanceTo(rig.restOf("shin.L")), half = Math.abs(rig.restOf("thigh.L").x - rig.restOf("thigh.R").x) / 2;
  const outLeft = new Vector3(1, 0, 0).applyQuaternion(outYaw), outTurn = outYaw.clone().multiply(stood.clone().invert());
  // Each foot steps in turn so at least one foot stays planted on the floor throughout.
  const firstNear = sides.map((s, i) => placed("foot." + s).distanceTo(ends.feet[i]!)), first = firstNear[0]! <= firstNear[1]! ? 0 : 1;
  // Lead the swivel with the foot on its inside. Reusing the first step on the return crosses
  // the legs. Follow the corner of the seat during the swivel instead of cutting through it.
  const inside = outLeft.dot(seatAhead);
  const arc = way.clone().add(seatAhead).multiplyScalar(thigh * .25 * (1 - along));
  const start = share(u, phase.start);
  let ceiling = hips.y;
  const steps = sides.map((side, i) => {
    const from = placed("foot." + side), fromTurn = given ? turnOf("foot." + side) : stood.clone();
    let ankle: Vector3, turn: Quaternion;
    if (frontal) {
      const win: readonly [number, number] = needsTurn ? (i === first ? [0, .22] : [.22, .44]) : (i === first ? [.02, .46] : [.48, .92]);
      const step = share(u, win), span = flat(ends.feet[i]!.clone().sub(from)).length();
      const hop = needsTurn ? Math.min(.045, .02 + span * .35) : span > .012 ? Math.min(.028, span * .38) : 0;
      ankle = from.clone().lerp(ends.feet[i]!, smooth(.12, .88, step)).addScaledVector(up, hop * Math.sin(Math.PI * step));
      turn = fromTurn.clone().slerp(ends.footTurns[i]!, smooth(.1, .9, step));
    } else {
      const edgeFoot = sideHip.clone().addScaledVector(way, thigh + .04).addScaledVector(outLeft, i ? -half : half).setY(from.y);
      const one = share(u, i === first ? phase.inner : phase.outer), lead = .5 + (i ? -.5 : .5) * inside;
      const two = lead * share(u, phase.innerIn) + (1 - lead) * share(u, phase.outerIn);
      const across = smooth(0, 1, two);
      ankle = from.clone().lerp(edgeFoot, smooth(.15, .75, one)).lerp(ends.feet[i]!, across)
        .addScaledVector(arc, 4 * across * (1 - across))
        .addScaledVector(up, lift * Math.sin(Math.PI * one) + swing * Math.sin(Math.PI * two));
      turn = fromTurn.clone().premultiply(outTurn).slerp(fromTurn, 1 - smooth(.15, .9, one)).slerp(ends.footTurns[i]!, smooth(.1, 1, two));
    }
    const offset = rig.restOf("thigh." + side).clone().sub(restRoot).applyQuaternion(pelvis);
    // Keep the ankle within reach as the pelvis travels back. Otherwise the solver shortens the
    // requested step and lifts both planted feet just before the hips start to descend.
    const level = flat(hips.clone().add(offset).sub(ankle)).lengthSq();
    ceiling = Math.min(ceiling, ankle.y - offset.y + Math.sqrt(Math.max(0, rig.reach * rig.reach - level)));
    return { side, ankle, turn, offset };
  });
  hips.y += (ceiling - hips.y) * (given ? start : 1);
  rig.root(hips);
  const turns = [pelvis, pelvis, pelvis.clone().slerp(chest, .5), chest, chest.clone().slerp(head, .5), head];
  torso.forEach((name, i) => rig.set(name, turns[i]!));
  for (const side of sides) for (const name of ["clavicle." + side, "chest." + side]) rig.set(name, chest);
  steps.forEach(({ side, ankle, turn, offset }, i) => {
    const hip = hips.clone().add(offset);
    const knee = ahead.clone().add(up.clone().multiplyScalar(.3)).lerp(ends.knees[i]!.clone().sub(hip).normalize(), share(u, phase.land));
    rig.chain(["thigh." + side, "shin." + side, "foot." + side], ankle, knee, () => turn);
    // The hands: without a tabletop, move gently from hanging to the seated lap; with a desk, clear its top edge.
    const arm = arms.map((n) => n + "." + side), out = i ? -1 : 1, seated = ends.wrists[i]!;
    const shoulder = rig.places.get("clavicle." + side)!.clone().add(rig.restOf(arm[0]!).clone().sub(rig.restOf("clavicle." + side)).applyQuaternion(chest));
    const length = rig.restOf(arm[0]!).distanceTo(rig.restOf(arm[1]!)) + rig.restOf(arm[1]!).distanceTo(rig.restOf(arm[3]!));
    const hangFrom = given ? placed(arm[3]!).sub(shift(given.places.get("clavicle." + side)!)) : new Vector3(0, -1, 0).addScaledVector(ahead, .1).addScaledVector(left, .12 * out).setLength(length * .97);
    const hang = rig.places.get("clavicle." + side)!.clone().add(hangFrom.applyQuaternion(yaw.clone().multiply(stood.clone().invert())));
    let wrist: Vector3, reach: number, raise: number;
    if (ends.top === undefined) {
      reach = share(u, [.12, .92]);
      raise = 0;
      wrist = hang.clone().lerp(seated, reach).addScaledVector(left, out * .03 * Math.sin(Math.PI * reach));
    } else {
      const lap = hips.clone().addScaledVector(ahead, thigh * .55).addScaledVector(left, out * half * 1.2).addScaledVector(up, .14);
      const clear = Math.max(seated.y, ends.top + over), ready = shoulder.clone().addScaledVector(ahead, length * .55).addScaledVector(left, -out * .05).setY(clear);
      reach = share(u, phase.reach); raise = share(u, phase.raise);
      const low = hang.lerp(lap, share(u, phase.lap));
      wrist = low.clone().lerp(ready, smooth(.2, 1, raise)).setY(low.y + (ready.y - low.y) * smooth(0, .7, raise))
        .lerp(seated.clone().setY(clear), reach);
      wrist.y += (seated.y - clear) * share(u, [.92, 1]) * reach;
    }
    // On the way the hand keeps out from the shoulder, never quite straight nor folded tight: either way the elbow
    // has no clear bend to keep and could swing round in a frame. A hand too near moves ahead until far enough.
    const gap = wrist.clone().sub(shoulder), most = length * (.93 + .07 * reach), least = length * (ends.top === undefined ? .42 : .6) * (1 - reach);
    if (gap.length() > most) wrist.copy(shoulder).addScaledVector(gap.normalize(), most);
    else if (gap.length() < least) {
      if (ends.top === undefined) wrist.copy(shoulder).addScaledVector(gap.lengthSq() > 1e-8 ? gap.normalize() : new Vector3(0, -1, 0), least);
      else {
        const along = gap.dot(ahead);
        wrist.addScaledVector(ahead, Math.sqrt(along * along - gap.lengthSq() + least * least) - along);
      }
    }
    // The elbow bends out and down, never toward where the hand goes, so the arm cannot fold over.
    const elbow = ahead.clone().multiplyScalar(-.2).addScaledVector(left, .7 * out).addScaledVector(up, -.7);
    rig.chain([arm[0]!, arm[1]!, arm[3]!], wrist, elbow, (lower) => lower.clone().slerp(ends.armTurns[i]![3]!, Math.max(raise * .6, reach)));
    // At the end the arm settles into its seated turns, joint by joint.
    const last = share(u, phase.land);
    if (last > 0) arm.forEach((name, k) => rig.set(name, rig.turns.get(name)!.clone().slerp(ends.armTurns[i]![k]!, last)));
  });
  // At the start every joint leaves the standing pose by degrees, so the motion begins exactly where standing ends.
  if (given && start < 1) for (const name of order) if (given.turns.has(name)) rig.set(name, turnOf(name).slerp(rig.turns.get(name)!, start));
}

// Parents first: every joint the motion turns.
const order = [...torso, ...sides.flatMap((s) => [...["clavicle", "chest", ...arms].map((n) => n + "." + s), ...["thigh", "shin", "foot"].map((n) => n + "." + s)])];

// A turn's part about the vertical alone.
const uprightOf = (turn: Quaternion): Quaternion => facingOf(new Vector3(0, 0, 1).applyQuaternion(turn));
// The turn about the vertical that faces `ahead`.
const facingOf = (ahead: Vector3): Quaternion => new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), Math.atan2(ahead.x, ahead.z));
