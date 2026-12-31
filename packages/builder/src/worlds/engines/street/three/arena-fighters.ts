// The people of the sand in the dressed bodies of the house: a murmillo with the long shield against a thraex with the small
// one, an umpire with his staff and the hornblowers. Greaves and arm guard lie on the bones of the body they were fitted
// to; helmet, shield and sword are bones of their own. Metres of the body, +Z ahead and +X to the left of a man.
import { armsOf, blendPose, headsFor, POSE, puppetOf, romanOf, setBone, TINTS, turnOnto, unitVector, type Choice, type Figure, type Puppet, type RomanLook } from "../../../shared/three/index.ts";
import type { Fighting } from "../layout/arena-fights.ts";
import { hash01 } from "../layout/pompeii-venue-crowd.ts";
import { CITY_UNIT as M } from "../layout/city-map-format.ts";
import { blows, ON_HEAD } from "./colosseum-crew-poses.ts";

type P = readonly [x: number, y: number, z: number];
export type Part = "murmillo" | "thraex" | "umpire" | "horn";
/** The file of what each bears (files/roman-arms-<n>.bin, from 0), and what they wear. */
const BEARS: Record<Part, number> = { murmillo: 3, thraex: 4, umpire: 5, horn: 2 }, WEARS: Record<Part, RomanLook> = { murmillo: "murmillo", thraex: "thraex", umpire: "linen", horn: "poor" };
/** Bones of what they bear; the belt hangs on hips and loins, whose own places the shield and the sword take. */
const HELMET = 0, SHIELD = 1, SWORD = 2, BELT = 14, ANKLE = .087, CHANGE = .4;
/** The head on the body the greaves and the arm guard were made for. */
const FITTED = 1, YOUNG = TINTS / 2;

interface Man { readonly wears: Choice; readonly arms: Choice; readonly figure: Figure; readonly pose: Float32Array; readonly last: Float32Array; readonly borne: Float32Array; readonly borneLast: Float32Array; doing: string; since: number; seen: number }
const men = new Map<string, Man>();
function manOf(id: string, part: Part): Man {
  let man = men.get(id);
  if (man) return man;
  const look = WEARS[part], armed = part === "murmillo" || part === "thraex", tint = Math.floor(hash01(id, 5) * YOUNG);
  const wears = romanOf(look, armed ? FITTED : Math.floor(hash01(id, 4) * headsFor(look).count), tint, [hash01(id, 6), hash01(id, 7), hash01(id, 8), hash01(id, 9)]), floats = (): Float32Array => new Float32Array(POSE);
  men.set(id, man = { wears, arms: armsOf(BEARS[part]), figure: { id, x: 0, y: 0, z: 0, ahead: 1, across: 0, unit: 1 / M, act: "stand", stride: 0, room: 0, wears }, pose: floats(), last: floats(), borne: floats(), borneLast: floats(), doing: "", since: -9, seen: -9 });
  return man;
}

/** Somebody of the sand as they are drawn now; undefined while the bodies are not in. `seconds` goes on by itself; `blowing`: the horns sound. */
export function onSandFigure({ id, at: [x, y, z], heading, stride, fights }: Fighting, part: Part, seconds: number, blowing = false): Figure | undefined {
  const man = manOf(id, part), body = puppetOf(man.wears.person), { figure, pose, borne } = man;
  if (!body) return undefined;
  const size = man.wears.size, beat = seconds + hash01(id, 10) * 7, doing = `${fights ?? "-"}${blowing}${stride === undefined}`;
  if (man.doing !== doing || seconds - man.seen > 1) {
    man.last.set(pose); man.borneLast.set(borne);
    man.since = seconds - man.seen > 1 ? -9 : seconds; man.doing = doing;
  }
  man.seen = seconds;
  if (stride !== undefined) body.take("walk", Math.abs(stride) * M / size); else body.take("stand", beat);
  if (part === "horn") blows(body, blowing, borne);
  else if (part === "umpire") staff(body, borne);
  else armed(body, borne, part, fights, stride !== undefined, beat);
  pose.set(body.pose);
  const left = 1 - (seconds - man.since) / CHANGE;
  if (left > 0 && left <= 1) { const k = left * left * (3 - 2 * left); blendPose(pose, man.last, k); blendPose(borne, man.borneLast, k); }
  Object.assign(figure, { x, y, z, ahead: Math.cos(heading), across: Math.sin(heading), pose, bears: { wears: man.arms, pose: borne } });
  return figure;
}

const DOWN: P = [0, -1, 0], mix = (a: P, b: P, k: number): P => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
const crossed = (a: P, b: P): P => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
/** Lays a long thing in the right fist: `way` is where its +Y runs, `edge` where its cutting side (+X) shows. */
function held(borne: Float32Array, bone: number, fist: P, way: P, edge: P): void {
  const flat = unitVector(crossed(edge, way)), side = crossed(way, flat);
  setBone(borne, bone, turnOnto(side, way, flat), fist);
}

function armed(body: Puppet, borne: Float32Array, part: "murmillo" | "thraex", fights: 0 | 1 | undefined, moves: boolean, beat: number): void {
  const long = part === "murmillo";
  // The middle of the shield and where it faces; the fist, the way of the blade and how much of a blow is struck.
  let shield: P = [.40, .86, .10], face: P = unitVector([1, 0, .35]), fist: P = [-.30, .98, .24], way: P = unitVector([.02, .9, .42]), pole: P = [-.7, -1, -.4];
  const palm: P = [1, 0, 0];
  if (fights !== undefined) {
    const swing = beat * 2.4 + Math.sin(beat * .9), blow = fights ? Math.max(0, Math.sin(swing)) ** 3 : 0, draw = fights ? Math.max(0, -Math.sin(swing)) * .5 : 0, sway = Math.sin(beat * 1.3) * .02;
    body.bend(.14 + blow * .16, 0, -.32 + blow * .5 - draw * .15); body.look(-.06, .28 - blow * .4);
    if (!moves) { body.step("left", [.13, ANKLE, .27], [.15, 0, 1]); body.step("right", [-.17, ANKLE, -.20], [-.35, 0, 1]); }
    face = unitVector([.10, .02, 1]);
    shield = long ? [.10, .93 + sway, .43 + blow * .04] : [.13, 1.17 + sway + (fights ? 0 : .08), .47 + blow * .02];
    // The straight sword stabs past the edge of the shield, the bent one comes from above over it.
    fist = long ? mix([-.33, 1.02, .02 - draw * .16], [-.24, 1.22, .56], blow) : mix([-.38, 1.30 + draw * .3, .10 - draw * .1], [-.20, 1.27, .56], blow);
    way = long ? unitVector(mix([.12, .16, 1], [.10, .02, 1], blow)) : unitVector(mix([.05, .95, .35 - draw * .5], [.16, .12, 1], blow));
    pole = [-1, -.8, -.5];
  }
  const right = unitVector([face[2], 0, -face[0]]), grip: P = [shield[0] - face[0] * .055, shield[1], shield[2] - face[2] * .055];
  body.grip("left", grip, right, DOWN, [.9, -.7, -.5], .014); body.grip("right", fist, way, palm, pole, .015);
  borne.set(body.pose);
  borne.set(body.pose.subarray(8, 24), BELT * 8);
  setBone(borne, SHIELD, turnOnto(right, unitVector(crossed(face, right)), face), shield);
  held(borne, SWORD, fist, way, [0, -way[2], way[1]]);
  body.crown(borne, HELMET, ON_HEAD);
}

/** The staff upright before his right shoulder. */
function staff(body: Puppet, borne: Float32Array): void {
  const fist: P = [-.34, 1.12, .26], way: P = unitVector([.03, 1, .05]);
  body.grip("right", fist, way, [.5, 0, .85], [-.8, -1, -.2], .013);
  borne.set(body.pose); held(borne, 0, [fist[0] - way[0] * fist[1], .02, fist[2] - way[2] * fist[1]], way, [1, 0, 0]);
}
