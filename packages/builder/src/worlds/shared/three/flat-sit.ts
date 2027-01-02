// How the two at home sit in their own sofa. Its seat is deep, so nobody sits upright in the middle of it: with a phone
// one sinks back into the cushion, the knees together and one foot ahead; with the game one sits forward, both forearms on
// the thighs; with empty hands one leans back and turns to the other.
// `inner` is the side of the other one; every turn and lean below goes toward that side, so two places never mirror by chance.
import { Euler, Quaternion, Vector3 } from "three";
import type { RestTag, Triple } from "../layout/index.ts";
import type { Grip, HandProp } from "./flat-fingers.ts";
import { awayOf, FORWARD, mix, mixed, RAISED } from "./flat-shift.ts";

/** The sofa round one place: how far its front edge is from the middle, metres of the room, and the side of the other one
 *  (1 the left; the arm of the sofa is on the other side). `shared`: the two look at one phone, 0 to 1 on the way there.
 *  `away`, for whoever has a game: 0 both hands hold it, 1 it lies on their thighs (flat-shift.ts). */
export interface Lounge { readonly front: number; readonly inner: 1 | -1; readonly shared: number; readonly away?: number }
/** Without the measures of a sofa (a chair, a bench) nobody lounges, and a book is held as it was. */
export const loungeOf = ({ front, armrest, act, shift }: RestTag, unit: number): Lounge | undefined => {
  if (front === undefined || !armrest || act === "read") return undefined;
  const done = shift?.done ?? 1, shared = act === "meme" || act === "laugh" ? done : 1 - done;
  return { front: front / unit, inner: armrest > 0 ? 1 : -1, shared, ...((act === "laugh" || act === "game") && { away: shared }) };
};

/** Radians: forward, toward the inner side, over to the inner side. */
type Turn = Triple;
interface Leg { /** The heel: out from under the hip, ahead of a hanging shin. */ readonly heel: readonly [number, number]; /** How far the knee opens. */ readonly knee: number; /** The toes, outward. */ readonly toes: number }
interface Arm { /** The collar bone: down, forward. */ readonly girdle: readonly [number, number]; /** Where the elbow points: out, up, ahead. */ readonly elbow: Triple;
  /** An empty hand: the wrist from the joint of the hip, the way of the hand, where the palm looks; out, up, ahead. How far the
   *  fingers close and, radians, how far the thumb is spread out of the palm to lie beside them. */
  readonly rest?: { readonly wrist: Triple; readonly way: Triple; readonly palm: Triple; readonly close: number; readonly thumb: number } }
interface Posture { /** The hips: to the inner side, over the seat, ahead of the front edge. */ readonly hips: Triple; readonly pelvis: Turn; readonly chest: Turn; readonly head: Turn;
  /** The inner side, then the outer. */ readonly legs: readonly [Leg, Leg]; readonly arms: readonly [Arm, Arm] }

const phone: Posture = {
  hips: [-.03, .031, -.336], pelvis: [-.62, .1, -.03], chest: [-.46, .14, -.06], head: [.16, .03, -.03],
  legs: [{ heel: [-.115, .02], knee: -.06, toes: -.12 }, { heel: [.02, .085], knee: -.28, toes: .16 }],
  arms: [
    { girdle: [.1498, .2183], elbow: [.5279, -.6687, -.6], rest: { wrist: [.0594, .1308, .1145], way: [-.3094, -.1115, 1], palm: [-.6309, -1, -.14], close: 0.14, thumb: 0.4 } },
    { girdle: [.1051, .2196], elbow: [.5359, -.7775, -.3866] },
  ],
};
const game: Posture = {
  hips: [.02, 0, -.32], pelvis: [.12, .1, -.02], chest: [.62, .1, -.05], head: [.08, .16, 0],
  legs: [{ heel: [.08, .104], knee: .22, toes: .3 }, { heel: [.05, .004], knee: .22, toes: .2 }],
  arms: [
    { girdle: [.1081, .16], elbow: [.4583, -.8199, -.45] },
    { girdle: [.1087, .155], elbow: [.5529, -.701, -.45] },
  ],
};
const empty: Posture = {
  hips: [.02, .0, -.335], pelvis: [-.6, .1, .02], chest: [-.4, .2, .04], head: [.06, .1, .05],
  legs: [{ heel: [.05, .11], knee: .12, toes: .2 }, { heel: [.07, .03], knee: .2, toes: .3 }],
  arms: [
    { girdle: [-.0993, .5099], elbow: [.5997, -1.0031, -.56], rest: { wrist: [.0121, .1167, .2092], way: [.0697, -.2007, 1], palm: [-.5944, -1, -.1], close: 0.13, thumb: 0.4 } },
    { girdle: [.0942, .3393], elbow: [.6088, -1.0365, -.45], rest: { wrist: [.0379, .1194, .1656], way: [.0451, -.1931, 1], palm: [-.5928, -1, -.1], close: 0.13, thumb: 0.28 } },
  ],
};

/** From the one to the other: the back and the head by `k`, the hips and the legs by `low`; an empty hand lies where the second has it. */
const toward = (a: Posture, b: Posture, k: number, low: number): Posture => {
  const leg = (i: 0 | 1): Leg => ({ heel: [mix(a.legs[i].heel[0], b.legs[i].heel[0], low), mix(a.legs[i].heel[1], b.legs[i].heel[1], low)], knee: mix(a.legs[i].knee, b.legs[i].knee, low), toes: mix(a.legs[i].toes, b.legs[i].toes, low) });
  const arm = (i: 0 | 1): Arm => ({ ...b.arms[i], girdle: [mix(a.arms[i].girdle[0], b.arms[i].girdle[0], k), mix(a.arms[i].girdle[1], b.arms[i].girdle[1], k)], elbow: mixed(a.arms[i].elbow, b.arms[i].elbow, k) });
  return { hips: mixed(a.hips, b.hips, low), pelvis: mixed(a.pelvis, b.pelvis, low), chest: mixed(a.chest, b.chest, k), head: mixed(a.head, b.head, k), legs: [leg(0), leg(1)], arms: [arm(0), arm(1)] };
};

const lying = (close: number, thumb: number): Grip => {
  const finger = [.62 * close, .79 * close] as const;
  return { fingers: [finger, finger, finger, finger], thumb: { root: [-.188 * thumb, .823 * thumb, .535 * thumb], bend: [0, 0] } };
};

export interface Sit {
  /** The middle of the hips: to the left, over the usual height, ahead. */ readonly hips: Vector3;
  readonly pelvis: Quaternion; readonly chest: Quaternion; readonly head: Quaternion;
  leg(side: 1 | -1): { x: number; z: number; knee: Vector3; foot: Quaternion };
  /** `free`: how far the hand has let go of the game, 0 to 1. */
  arm(side: 1 | -1): { girdle: Quaternion; pole: Vector3; drop: number; free: number; rest?: { wrist: Vector3; way: Vector3; palm: Vector3; close: Grip } | undefined };
}

/** `unit`: the body's own metres in one of the room. `down`: how far they have sat down, 0 to 1. `glance`: where the head of
 *  every seated body turns at this moment (home-poses.ts), radians to the left; it goes on top of the posture. */
export function sitIn({ front, inner, away = 0 }: Lounge, prop: HandProp | undefined, seconds: number, unit: number, down: number, glance: number): Sit {
  const playing = prop === "controller", way = awayOf(away), pose = !playing ? prop ? phone : empty : !away ? game : away === 1 ? empty : toward(game, empty, way.body, way.thing), slow = Math.sin(seconds * .19);
  const out = (side: number, [x, y, z]: Triple): Vector3 => new Vector3(side * x, y, z), turnedBy = (x: number, y: number, z: number): Quaternion => new Quaternion().setFromEuler(new Euler(x, y, z, "YXZ"));
  const turn = ([ahead, round, over]: Turn, life = 0): Quaternion => turnedBy(ahead + life * slow, inner * round, -inner * over);
  return {
    hips: new Vector3(inner * pose.hips[0], pose.hips[1], front * unit + pose.hips[2]),
    pelvis: turn(pose.pelvis), chest: turn(pose.chest, .008), head: turnedBy(0, glance, 0).multiply(turn(pose.head, .02)),
    leg(side) {
      const { heel, knee, toes } = pose.legs[side === inner ? 0 : 1];
      return { x: side * heel[0], z: heel[1], knee: new Vector3(side * knee * down, 0, 1), foot: turnedBy(0, side * toes, 0) };
    },
    arm(side) {
      const free = !playing ? 0 : side === inner ? way.inner : way.outer;
      const { girdle: [low, fore], elbow, rest } = pose.arms[side === inner ? 0 : 1];
      return { drop: way.thing, girdle: turnedBy(0, -side * fore * down, -side * low * down), pole: out(side, playing ? mixed(elbow, RAISED, way.thing * (1 - free)) : elbow), free,
        rest: rest && { wrist: out(side, playing ? [rest.wrist[0], rest.wrist[1] + FORWARD[0] * (1 - way.body), rest.wrist[2] + FORWARD[1] * (1 - way.body)] : rest.wrist), way: out(side, rest.way).normalize(), palm: out(side, rest.palm).normalize(), close: lying(rest.close, rest.thumb) } };
    },
  };
}

// The left hand settles on the clothed thigh while the right holds the screen.
export function restReadingHand(rest: NonNullable<ReturnType<Sit["arm"]>["rest"]>, pole: Vector3, tall: boolean) {
  if (tall) {
    pole.set(.8579, -.6687, -.42);
    rest.wrist.set(.0444, .1198, .1295);
    rest.way.add(new Vector3(-.15, -.01, 0)).normalize();
    rest.palm.x -= .1;
  } else {
    pole.set(.5079, -.6687, -.61);
    rest.wrist.set(.0564, .1358, .1015);
    rest.way.add(new Vector3(.07, 0, 0)).normalize();
    rest.palm.x -= .11;
  }
}
