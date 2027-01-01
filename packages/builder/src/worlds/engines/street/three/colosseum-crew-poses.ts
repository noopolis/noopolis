// The men of the show with ships in the dressed bodies of the house, each posed for what he does: hands closed round the
// oar he pulls, a shield on the forearm and a spear in the fist, a stroke in the water. Metres of the body, +Z ahead of a
// man and +X to his left; a man on board leans with his ship.
import { aboutAxis, armsOf, blendPose, headsFor, POSE, puppetOf, romanOf, setBone, TINTS, turnOnto, unitVector, type Choice, type Figure, type Puppet, type RomanLook } from "../../../shared/three/index.ts";
import { hash01 } from "../layout/pompeii-venue-crowd.ts";
import type { Hand, HandAt } from "../layout/colosseum-ships-crew.ts";

type P = readonly [x: number, y: number, z: number];
/** What a man holds on his ship: two places on a bar and the way it runs, in his own frame, metres of the world. */
export interface Hold { readonly at: readonly [left: P, right: P]; readonly way: P; readonly thick: number }
export interface Moment {
  readonly at: HandAt; readonly t: number;
  /** Metres of the world from the origin of a man to the boards under his feet. */
  readonly floor: number;
  readonly hold?: Hold | undefined;
  /** How far the ship has rolled. */
  readonly list: number;
}

/** How high somebody sits in the pose they take on a seat, metres of the body, and how high an ankle is over the sole. */
export const SITTING = .41;
const ANKLE = .087, CHANGE = .35;
/** What is borne by its number in the file of arms, and where the helmet sits from the joint of the head. */
export const ON_HEAD: P = [0, -.122, -.005];
const HELMET = 0, SHIELD = 1, SPEAR = 2, BUTT = .776;
/** The number of the file of the trumpet, and how far from its mouthpiece the hands are. */
const TRUMPET = 2, HANDS = [.2, .52] as const;

interface Man {
  readonly wears: Choice; readonly wet: Choice; readonly figure: Figure; readonly arms: Choice | undefined;
  readonly pose: Float32Array; readonly last: Float32Array; readonly borne: Float32Array; readonly borneLast: Float32Array;
  doing: HandAt["doing"] | undefined; since: number; seen: number;
}
/** The colours of hair and skin before the hair is light or grey: they row and fight. */
const YOUNG = TINTS / 2;
const men = new Map<string, Man>();
/** Who a man of the show is, the same in every show. Fighters have a head that fits under a helmet. */
function manOf(hand: Hand, fleet: number): Man {
  let man = men.get(hand.id);
  if (man) return man;
  const { id, job } = hand, dry: RomanLook = job === "fight" ? fleet ? "corcyrean" : "corinthian" : job === "row" ? hash01(id, 3) < .55 ? "rower" : "mate" : "mate", wet: RomanLook = dry === "rower" ? "soakedrower" : "soaked";
  const head = Math.min(headsFor(dry).count - 1, job === "fight" ? (hand.n + hand.ship) % 3 : Math.floor(hash01(id, 4) * headsFor(dry).count)), tint = Math.floor(hash01(id, 5) * YOUNG), rolls = [hash01(id, 6), hash01(id, 7), hash01(id, 8), hash01(id, 9)] as const;
  const wears = romanOf(dry, head, tint, rolls), arms = job === "fight" ? armsOf(fleet) : job === "horn" ? armsOf(TRUMPET) : undefined;
  men.set(id, man = { wears, wet: romanOf(wet, head, tint, rolls), arms, figure: { id, x: 0, y: 0, z: 0, ahead: 1, across: 0, unit: 1, act: "stand", stride: 0, room: 0, wears }, pose: new Float32Array(POSE), last: new Float32Array(POSE), borne: new Float32Array(POSE), borneLast: new Float32Array(POSE), doing: undefined, since: 0, seen: -9 });
  return man;
}

/** The man as he is drawn at this moment; the caller sets his place. Undefined while the bodies are not in. */
export function crewman(hand: Hand, fleet: number, m: Moment): Figure | undefined {
  const man = manOf(hand, fleet), body = puppetOf(man.wears.person), { figure } = man, { at, t } = m;
  if (!body) return undefined;
  // A change of what he does runs over a third of a second, from where his limbs were.
  if (man.doing !== at.doing || Math.abs(t - man.seen) > 1) {
    man.last.set(man.pose); man.borneLast.set(man.borne);
    man.since = man.doing === undefined || Math.abs(t - man.seen) > 1 ? -9 : t; man.doing = at.doing;
  }
  man.seen = t;
  const water = at.doing === "swim" || at.doing === "climb", size = man.wears.size;
  pose(body, hand, m, size, man.arms && !water ? man.borne : undefined);
  if (at.aboard) { const turn = at.aboard.turn; body.whole(aboutAxis([Math.sin(turn), 0, Math.cos(turn)], m.list), [0, 0, 0], man.arms && man.borne); }
  man.pose.set(body.pose);
  const left = 1 - (t - man.since) / CHANGE;
  if (left > 0 && left <= 1) { const k = left * left * (3 - 2 * left); blendPose(man.pose, man.last, k); if (man.arms) blendPose(man.borne, man.borneLast, k); }
  figure.pose = man.pose; figure.wears = water ? man.wet : man.wears; figure.bears = man.arms && !water ? { wears: man.arms, pose: man.borne } : undefined;
  return figure;
}

const DOWN: P = [0, -1, 0], UP: P = [0, 1, 0];
function pose(body: Puppet, hand: Hand, { at, t, floor, hold }: Moment, size: number, borne: Float32Array | undefined): void {
  const beat = t + (hand.n * .37 + hand.ship * .61) % 5, sole = floor / size + ANKLE, { doing } = at, k = 1 / size;
  if (hand.job === "row" && at.aboard) {
    const feet = (ahead: number): void => { body.step("left", [.13, sole, ahead], [.12, .5, 1]); body.step("right", [-.13, sole, ahead], [-.12, .5, 1]); };
    if (doing === "row" && hold) {
      // The back swings after the handle, and the arms do the rest.
      const [l, r] = hold.at, away = (l[2] + r[2]) / 2 * k, lean = Math.min(.68, Math.max(-.34, (away - .4) * 1.85));
      body.take("sit"); body.bend(lean); body.look(-lean * .7 + .05, Math.sin(beat * .31) * .12);
      body.grip("left", [l[0] * k, l[1] * k, l[2] * k], hold.way, DOWN, [.7, -.9, -.3], hold.thick * k); body.grip("right", [r[0] * k, r[1] * k, r[2] * k], hold.way, DOWN, [-.7, -.9, -.3], hold.thick * k);
      return feet(.5);
    }
    body.take("sit", beat); body.bend(.12 + Math.sin(beat) * .03, 0, Math.sin(beat * .7) * .25); body.look(.05, Math.sin(beat * .7) * .45);
    return feet(.42);
  }
  if (doing === "swim") return swim(body, at.gone ?? 0);
  if (doing === "walk") body.take("walk", (at.gone ?? 0) * k); else body.take("stand", beat);
  if (doing === "steer") {
    body.bend(.06, 0, Math.sin(beat * .4) * .06); body.look(0, Math.sin(beat * .4) * .3);
    if (hold) for (const [n, side] of (["left", "right"] as const).entries()) { const p = hold.at[n]!; body.grip(side, [p[0] * k, p[1] * k, p[2] * k], hold.way, DOWN, [n ? -.6 : .6, -1, -.4], hold.thick * k); }
  } else if (doing === "jump") {
    body.bend(.25); body.reach("left", [.45, 1.55, .3], [1, 0, -.4]); body.reach("right", [-.45, 1.6, .2], [-1, 0, -.4]);
    body.step("left", [.13, .34, .22]); body.step("right", [-.14, .22, -.12]);
  } else if (doing === "climb") {
    body.bend(.35); body.look(-.25); body.reach("left", [.24, 1.3, .52], [.6, -1, 0]); body.reach("right", [-.24, 1.24, .5], [-.6, -1, 0]); body.step("right", [-.15, .42, .34]);
  }
  if (borne && hand.job === "horn") blows(body, doing === "horn", borne);
  else if (borne) armed(body, doing, beat, hand.n, borne, size);
}

/** A fighter with a round shield on his forearm, a spear in his fist and a helmet. */
function armed(body: Puppet, doing: HandAt["doing"], beat: number, n: number, borne: Float32Array, size: number): void {
  // Where the shield faces; the bar in the fist, the way of the spear and how far the fist is from its middle.
  let face: P = unitVector([.75, .05, .65]), rim: P = [.3, 1, .2], fist: P = [-.33, 1.12, .2], way: P = [0, 1, .02], along = 1.12 - BUTT / size, palm: P = [.6, 0, .8], out: P = [-.7, -1, -.3];
  if (doing === "fence") {
    // The shield before the breast, and a blow over its rim every second or so.
    const blow = Math.max(0, Math.sin(beat * 4.3 + Math.sin(beat * 1.7))) ** 2;
    body.bend(.1 + blow * .14, 0, -.3 + blow * .45); body.look(.02, .22 - blow * .3);
    body.step("left", [.12, ANKLE, .24], [.2, 0, 1]); body.step("right", [-.17, ANKLE, -.13], [-.4, 0, 1]);
    face = unitVector([.12, .04, 1]); rim = [-.06, 1.2, .36 + blow * .05]; fist = [-.3 + blow * .04, 1.62 - blow * .06, -.02 + blow * .4]; way = unitVector([-.16, .07 + (n % 2) * .05 - blow * .05, 1]); along = .2; palm = UP; out = [-1, -.1, -.3];
  } else if (doing === "cheer") {
    const up = Math.sin(beat * 6) * .07; body.look(-.25); fist = [-.34, 1.86 + up, .1]; along = .1; way = unitVector([.1, 1, .12]); palm = [.3, 0, 1]; out = [-1, 0, .2];
  } else if (doing === "jump") { fist = [-.42, 1.62, .2]; along = .1; way = unitVector([-.2, 1, .3]); }
  body.grip("left", rim, UP, face, doing === "fence" ? [1, -.45, .1] : [.9, -.8, -.5], .015);
  body.grip("right", fist, way, palm, out, .018);
  const e = body.elbow("left"), w = body.wrist("left"), x = unitVector([face[2], 0, -face[0]]);
  setBone(borne, SHIELD, turnOnto(x, unitVector([face[1] * x[2] - face[2] * x[1], face[2] * x[0] - face[0] * x[2], face[0] * x[1] - face[1] * x[0]]), face), [(e[0] + w[0]) / 2 + face[0] * .055, (e[1] + w[1]) / 2 + face[1] * .055, (e[2] + w[2]) / 2 + face[2] * .055]);
  const side = unitVector([way[1], -way[0], 0]), across: P = [way[1] * side[2] - way[2] * side[1], way[2] * side[0] - way[0] * side[2], way[0] * side[1] - way[1] * side[0]];
  setBone(borne, SPEAR, turnOnto(side, way, [-across[0], -across[1], -across[2]]), [fist[0] - way[0] * along, fist[1] - way[1] * along, fist[2] - way[2] * along]);
  body.crown(borne, HELMET, ON_HEAD);
}

/** The long trumpet at his lips, or upright before his shoulder until it is time. */
export function blows(body: Puppet, calls: boolean, borne: Float32Array): void {
  if (calls) { body.bend(-.1); body.look(-.06); }
  const from: P = calls ? body.lips() : [-.2, .72, .24], way: P = calls ? unitVector([-.04, .16, 1]) : unitVector([-.1, 1, .06]), on = (d: number): P => [from[0] + way[0] * d, from[1] + way[1] * d, from[2] + way[2] * d];
  body.grip("right", on(HANDS[0]), way, calls ? [0, 1, .2] : [.4, 0, .9], [-1, -.8, -.2], .012); body.grip("left", on(HANDS[1]), way, calls ? [0, 1, 0] : [-.5, 0, .85], [1, -.8, -.2], .012);
  const side = unitVector([way[1], -way[0], 0]);
  setBone(borne, 0, turnOnto(side, way, [side[1] * way[2] - side[2] * way[1], side[2] * way[0] - side[0] * way[2], side[0] * way[1] - side[1] * way[0]]), from);
}

/** A crawl: the body flat with the face ahead, one arm over and one under, the legs beating. His origin lies in the waterline. */
function swim(body: Puppet, gone: number): void {
  const k = gone * 2.6, flat = 1.42, hips = .95;
  body.bend(-.1, 0, Math.sin(k) * .3); body.look(-.75, -Math.sin(k) * .3);
  for (const [n, side] of (["left", "right"] as const).entries()) {
    const a = k + n * Math.PI, x = n ? -.2 : .2;
    body.reach(side, [x * 1.1, 1.42 + Math.cos(a) * .5, .05 - Math.sin(a) * .42], [x * 3, 0, -.6]);
    body.step(side, [x * .55, .11, Math.sin(k * 2.4 + n * Math.PI) * .09], [0, 0, 1], .9);
  }
  body.whole(aboutAxis([1, 0, 0], flat), [0, -.1 - Math.cos(flat) * hips, -Math.sin(flat) * hips]);
}
