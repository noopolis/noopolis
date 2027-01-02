// The small moves a body makes inside a longer act, over whatever pose it holds: a page turned, a look up, a shift in the
// seat, a yawn. The person who lives the act says which one and when (personal-asides.ts). Looks only.
import type { RestSkeleton, Triple } from "./body-skeleton.ts";
import { chestFrame, type BodyPose } from "./body-pose.ts";
import { ASIDES, type Aside } from "./asides.ts";
import { toLips } from "./gesture-pose.ts";

type Vec3 = Triple;
type Move = (out: BodyPose, rest: RestSkeleton, k: number, u: number, mouth?: Vec3, yaw?: number) => void;

const mix = (a: readonly number[], b: readonly number[], k: number): Vec3 => [a[0]! + (b[0]! - a[0]!) * k, a[1]! + (b[1]! - a[1]!) * k, a[2]! + (b[2]! - a[2]!) * k];
const clamp = (v: number): number => Math.max(0, Math.min(1, v));
const ease = (v: number): number => { const k = clamp(v); return k * k * (3 - 2 * k); };
const moved = (v: Vec3, x: number, y: number, z: number): Vec3 => [v[0] + x, v[1] + y, v[2] + z];
// The right hand to a place on the head, from the chest; the elbow down and out.
function toHead(out: BodyPose, rest: RestSkeleton, offset: Vec3, k: number): void {
  const hand = out.hands[1];
  out.hands[1] = { ...hand, at: mix(hand.at, chestFrame(rest, out)(offset), k), pole: mix(hand.pole, [.1, -1, .7], k) };
}

/** Each move: `k` is how far it is in (0 to 1 and back), `u` how much of it has passed. */
const MOVES: Record<Aside, Move> = {
  page: (out, _rest, k, u) => {
    const hand = out.hands[1], across = Math.sin(Math.PI * clamp(u * 1.2));
    out.hands[1] = { ...hand, at: moved(hand.at, .01 * k, .045 * across, -.11 * across) };
  },
  // Toward whoever it is; without knowing where that is, nobody turns.
  glance: (out, _rest, k, _u, _mouth, yaw = 0) => { out.head[2] += (Math.max(-1.1, Math.min(1.1, yaw)) - out.head[2]) * k * (yaw ? 1 : 0); out.head[0] += .05 * k * (yaw ? 1 : 0); },
  yawn: (out, rest, k) => {
    out.head[0] += .2 * k; out.chest[0] += .05 * k;
    toHead(out, rest, [.14, .27, .05], k);
  },
  face: (out, rest, k, u) => {
    out.head[0] -= .12 * k;
    toHead(out, rest, [.13, .33 + .012 * Math.sin(u * 28), .045 + .012 * Math.cos(u * 28)], k);
  },
  mouth: (out, rest, k, _u, mouth) => { toLips(out, rest, { tip: [.07, 0, -.02], ahead: .012, yaw: 1.2, tilt: .1 }, mouth, k); },
  around: (out, _rest, k, u) => { out.head[0] += .12 * k; out.head[2] += .55 * Math.sin(2 * Math.PI * u) * k; },
  up: (out, _rest, k) => { out.head[0] += (.16 - out.head[0]) * .8 * k; out.head[2] += .12 * k; },
  shift: (out, _rest, k, u) => {
    const side = Math.sin(2 * Math.PI * u) * k;
    out.root = moved(out.root, 0, .008 * k, .014 * side); out.chest[1] += .05 * side; out.head[1] -= .04 * side;
  },
  legs: (out, rest, k) => {
    if (rest.kind !== "seated") return;
    out.feet = out.feet.map((foot, i) => ({ ...foot, at: moved(foot.at, .09 * k, 0, (i ? .012 : -.012) * k) })) as typeof out.feet;
    out.chest[0] += .05 * k;
  },
  closer: (out, _rest, k) => { out.chest[0] -= .14 * k; out.head[0] -= .08 * k; },
  back: (out, _rest, k) => { out.chest[0] += .09 * k; out.head[0] += .07 * k; },
  reach: (out, _rest, k) => {
    const hand = out.hands[1];
    out.hands[1] = { ...hand, at: moved(hand.at, .07 * k, -.03 * k, .03 * k) }; out.chest[0] -= .06 * k; out.head[0] -= .08 * k;
  },
  stir: (out, _rest, k, u) => {
    const hand = out.hands[1], turn = 2 * Math.PI * 2 * u;
    out.hands[1] = { ...hand, at: moved(hand.at, .03 * Math.cos(turn) * k, .012 * k, .03 * Math.sin(turn) * k) };
  },
};

/** Lays a small move over a pose at rest, `t` seconds after it began. In place. */
export function asidePose(out: BodyPose, rest: RestSkeleton, kind: Aside, t: number, mouth?: Vec3, yaw?: number): void {
  const u = t / ASIDES[kind].lasts;
  // Each part is the pose's own before it changes: a held pose is shared between pictures.
  out.head = [...out.head]; out.chest = [...out.chest];
  MOVES[kind](out, rest, ease(u / .28) * ease((1 - u) / .32), u, mouth, yaw);
}
