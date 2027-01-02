// The held poses of the acts at a post (post-acts.ts), on the feet and on a chair, and the motion over them, in the body
// frame of home-poses.ts (+X ahead, +Z to the right, the left hand first). Looks only.
import type { BodyPose } from "./body-pose.ts";
import type { Triple } from "./body-skeleton.ts";
import type { HomeAct } from "./home-acts.ts";
import { swing } from "./idle-signals.ts";
import type { HandGoal, HeldPose, RestPlace } from "./rest-poses.ts";

const at = (offset: Triple, pole: Triple, turn: Triple = [0, 0, 0], on: "chest" | "head" = "chest"): HandGoal => ({ on, offset, pole, turn });
const other = (hands: HeldPose["hands"]): HeldPose["hands"] => [mirrored(hands[1]), mirrored(hands[0])];
const across = ([x, y, z]: Triple): Triple => [x, y, -z];
// The same place of a hand on the other side of the body.
function mirrored(hand: HandGoal): HandGoal {
  if (!("on" in hand)) return hand;
  const { turn = [0, 0, 0] } = hand;
  return { ...hand, offset: across(hand.offset), pole: across(hand.pole), turn: [turn[0], -turn[1], -turn[2]] };
}
// Where the eyes of somebody on a chair go: the head turns most of the way, the chest a little.
function lookTo(p: HeldPose, look = 0): HeldPose {
  const turn = Math.max(-1.2, Math.min(1.2, look));
  p.chest = [p.chest[0], p.chest[1], p.chest[2] + .3 * turn];
  p.head = [.04, p.head[1], .6 * turn];
  return p;
}

/** What somebody at their post does, held, over `p` (on the feet or on a chair); undefined for another act. `v` (0 to 1) picks the side. */
export function postActPose(act: HomeAct, p: HeldPose, place: RestPlace, v: number): HeldPose | undefined {
  const s: -1 | 1 = v < .5 ? -1 : 1, stands = place.kind === "stand";
  const sided = (hands: HeldPose["hands"]): HeldPose["hands"] => s > 0 ? hands : other(hands);
  switch (act) {
    case "till": {
      // Both hands on the counter, or on its edge where it is too high to lean on its top; the weight on them and on one leg.
      if (!stands) return undefined;
      const top = place.top ?? .62, high = top > .7, x = (place.front ?? .15) + (high ? -.02 : .05), y = high ? .6 : top + .03;
      p.hands = [{ at: [x, y, -.17], pole: [-.4, -.4, -1], turn: [-.2, 0, -.35] }, { at: [x, y, .17], pole: [-.4, -.4, 1], turn: [-.2, 0, .35] }];
      p.pelvis = [-.08, 0, s * .06]; p.chest = [-.16, 0, 0]; p.head = [.16, 0, 0];
      return p;
    }
    case "shelf":
      // One hand on the shelf beside them at the height of the shoulder, the other hangs.
      if (!stands) return undefined;
      p.hands = s > 0 ? [p.hands[0], at([.06, .06, .33], [-.2, -1, .5], [0, 0, -.3])] : [at([.06, .06, -.33], [-.2, -1, -.5], [0, 0, .3]), p.hands[1]];
      p.pelvis = [0, 0, s * .08]; p.chest = [.02, 0, -s * .05];
      return p;
    case "street":
    case "watch":
      // The arms folded before the chest, the head up.
      p.hands = sided([at([.17, -.07, .07], [-.2, -1, -1], [0, 0, -.9]), at([.2, -.03, -.06], [-.2, -1, 1], [0, 0, .9])]);
      p.pelvis = [p.pelvis[0], p.pelvis[1], stands ? s * .05 : 0];
      return lookTo(p, place.look);
    case "flask":
      // The flask upright in the right hand before the chest; the sips come over it (body-acting.ts).
      p.hands = [p.hands[0], at([.2, -.14, .09], [-.3, -1, .5], stands ? [-.35, 0, 0] : [0, 0, 0])];
      p.props = ["flask"];
      return p;
    case "read":
      if (!stands) return undefined;
      p.hands = [at([.22, -.03, -.07], [-.3, -1, -.6], [0, 0, .4]), at([.22, -.02, .07], [-.3, -1, .6], [0, 0, -.4])];
      p.head = [-.42, 0, 0]; p.pelvis = [0, 0, s * .05];
      p.props = ["book"];
      return p;
    default:
      return undefined;
  }
}

/** The motion over it at idle second `t`: the eyes wander over the street or after people. */
export function postActMotion(act: string, t: number, out: BodyPose, seed: number): void {
  if (act === "street" || act === "watch") out.head[2] += (act === "watch" ? .45 : .28) * swing(t, act === "watch" ? .09 : .06, seed + 2, .4, .5);
  else if (act === "till") {
    // Now and then the weight goes from one hand to the other.
    const shift = swing(t, .05, seed + 1, .3, .5);
    out.root[2] += .015 * shift; out.head[2] += .2 * shift;
  }
}
/** When somebody with a flask in the hand sips, in seconds into the sip of a gesture, or undefined between two. */
export function flaskSip(t: number, seed: number, lasts: number): number | undefined {
  const every = 20 + 10 * seed, now = (t + seed * 97) % every;
  return now < lasts ? now : undefined;
}
