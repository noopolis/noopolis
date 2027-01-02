// The held poses of what people do with their hands at home (home-acts.ts), and the motion over them: on their feet at a
// window (a call, applause, a phone, the view, a curtain set straight), washing up at the sink, and seated with a book, a repair on the table, a
// game controller, a phone held out to show a meme, or leaning in to laugh at it. Built on the resting poses
// (rest-poses.ts) in the same body frame and model units: +X ahead, +Z to the right, hands left (-Z) first. Looks only.
import { bone, type RestSkeleton, type Triple } from "./body-skeleton.ts";
import { restPose, type BodyPose } from "./body-pose.ts";
import { beat, pulse, swing } from "./idle-signals.ts";
import { chairPose, counterPose, sofaPose, type HandGoal, type HeldPose, type RestPlace } from "./rest-poses.ts";
import type { HomeAct } from "./home-acts.ts";
import { postActMotion, postActPose } from "./post-poses.ts";
import { windowActMotion, windowActPose } from "./window-acts.ts";

type Vec3 = Triple;
// What someone does leaning out of an open window, when its sill is ahead of them.
const OUT_ACTS: ReadonlySet<HomeAct> = new Set(["applaud", "cheer", "pots", "window"]);
const at = (offset: Vec3, pole: Vec3, turn: Vec3 = [0, 0, 0], on: "chest" | "head" = "chest"): HandGoal => ({ on, offset, pole, turn });

/** Standing straight, arms down: the rest pose with its own hands and feet. */
export function standing(r: RestSkeleton): HeldPose {
  const p = restPose(r);
  return { ...p, hands: [p.hands[0], p.hands[1]] };
}
// Seated where the place says, a little back.
const seated = (r: RestSkeleton, place: RestPlace, v: number): HeldPose =>
  place.kind === "sofa" ? sofaPose("settled", r, place, v) : chairPose("back", r, v, place.top);

/** What someone does at home with their hands, held: undefined when the act has no pose of its own where they are. */
export function homeActPose(act: HomeAct, r: RestSkeleton, place: RestPlace, v: number): HeldPose | undefined {
  const m = place.mate?.side ?? 0;
  if (place.kind === "stand") {
    const p = standing(r), out = place.sill !== undefined && OUT_ACTS.has(act);
    if (out) {
      // At an open window (the sill a step ahead): the chest leans out over it, the head up to the street and across.
      p.chest = [-.32, 0, 0];
      p.head = [.3, 0, 0];
    }
    switch (act) {
      case "call":
        // The phone at the right ear, the left hand on the hip, the head tipped to the phone.
        p.hands = [at([-.01, -.17, -.17], [-.5, 0, -1]), at([.03, -.02, .085], [0, -1, .6], [0, 0, 0], "head")];
        p.head = [-.06, .1, 0];
        p.props = ["phone"];
        return p;
      case "applaud":
        // Hands up before the chest, palms facing; the motion claps them (out past the sill when leaning out).
        p.hands = [at([.25, .14, -.05], [0, -1, -1], [0, 0, 1.2]), at([.25, .14, .05], [0, -1, 1], [0, 0, -1.2])];
        if (!out) p.head = [.12, 0, 0];
        return p;
      case "cheer":
        // Both arms up over the head, ready to wave; the head back to the street and the windows across.
        p.hands = [at([.06, .62, -.2], [0, 0, -1], [0, 0, 1.4]), at([.06, .62, .2], [0, 0, 1], [0, 0, -1.4])];
        if (out) p.chest = [-.18, 0, 0];
        p.head = [.25, 0, 0];
        return p;
      case "pots":
        // A saucepan held out before the chest in the left hand, a spoon in the right to bang it.
        p.hands = [at([.26, .02, -.06], [0, -1, -1], [0, 0, .4]), at([.3, .1, .06], [0, -1, 1], [0, 0, -.8])];
        p.place = [.36, (r.joints[bone.pelvis]?.[1] ?? .45) + .38, -.05];
        if (!out) p.head = [.1, 0, 0];
        p.props = ["saucepan", "spoon"];
        return p;
      case "window":
        // Hands on the sill, leaning out a little to look up and down the street (further over an open one).
        p.chest = [out ? -.36 : -.12, 0, 0];
        p.hands = [at([.26, -.1, -.17], [-.3, -1, -.6]), at([.26, -.1, .17], [-.3, -1, .6])];
        p.head = [out ? .35 : .15, 0, 0];
        return p;
      case "curtain":
        // The right hand up at the side at shoulder height, holding the curtain's edge; the left hangs.
        p.hands = [p.hands[0], at([.1, .13, .3], [-.3, -1, .8], [0, 0, -.6])];
        p.head = [-.05, 0, 0];
        return p;
      case "scroll":
        p.hands = [at([.2, -.04, -.025], [-.4, -1, -.6], [.2, 0, .3]), at([.2, -.03, .045], [-.4, -1, .6], [.2, 0, -.3])];
        p.head = [-.45, 0, 0];
        p.props = ["phone"];
        // Her weight on one hip, the other knee eased.
        p.pelvis = [0, 0, (v < .5 ? -1 : 1) * .06];
        return p;
      case "linen": {
        p.pelvis = [-.34, 0, 0];
        p.chest = [-.56, 0, 0];
        p.head = [-.18, 0, 0];
        p.hands = [-1, 1].map(side => ({ at: [.31, (place.top ?? .31) + .09, side * .14], pole: [-.4, 0, side] })) as [HandGoal, HandGoal];
        return p;
      }
      case "freshen": {
        // At the bathroom basin: slight lean over the bowl, both hands inside the water stream under the tap.
        const front = place.front ?? .24, top = (place.top ?? .50) - .05;
        p.pelvis = [-.06, 0, 0];
        p.chest = [-.16, 0, 0];
        p.head = [-.28, 0, 0];
        p.hands = [
          { at: [front + .06, top, -.01], pole: [-.5, -1, -.65], turn: [-.25, 0, .45] },
          { at: [front + .06, top, .01], pole: [-.5, -1, .65], turn: [-.25, 0, -.45] },
        ];
        return p;
      }
      default:
        return windowActPose(act, p, v) ?? postActPose(act, p, place, v);
    }
  }
  switch (act) {
    case "wash": {
      // At the sink: both hands down in it, a plate in the right.
      const p = counterPose(r, v, place.top, place.front), front = place.front ?? .26, top = (place.top ?? .62) + (r.joints[bone.pelvis]?.[1] ?? .45) - .45;
      p.hands = [{ at: [front + .1, top + .04, -.08], pole: [-.6, -1, -.6], turn: [-.2, 0, .4] },
        { at: [front + .12, top + .06, .07], pole: [-.6, -1, .6], turn: [-.2, 0, -.4] }];
      p.props = ["dish"];
      delete p.place;
      return p;
    }
    case "eat":
      // Only where there is a table for the plate.
      return place.kind === "table" ? chairPose("eat", r, v, place.top) : undefined;
    case "read": {
      const p = seated(r, place, v);
      p.hands = [at([.24, .02, -.07], [-.3, -1, -.6], [0, 0, .4]), at([.24, .03, .07], [-.3, -1, .6], [0, 0, -.4])];
      p.head = [-.42, 0, 0];
      p.props = ["book"];
      return p;
    }
    case "tinker": {
      // A repair on the tabletop: the appliance before them, the hands at it.
      const p = chairPose("type", r, v, place.top);
      p.props = ["mixer"];
      p.head = [-.3, 0, 0];
      return p;
    }
    case "game": {
      // The controller in both hands over the lap, the eyes on the screen.
      const p = seated(r, place, v);
      p.hands = [at([.25, -.1, -.06], [-.3, -1, -.7], [.3, 0, .3]), at([.25, -.09, .06], [-.3, -1, .7], [.3, 0, -.3])];
      p.head = [.04, 0, 0];
      p.props = ["controller"];
      return p;
    }
    case "tv": {
      // Settled back on the sofa facing the television, head up toward the screen.
      const p = place.kind === "sofa" ? sofaPose(v < .5 ? "back" : "settled", r, place, v) : seated(r, place, v);
      p.head = [.05, 0, 0];
      return p;
    }
    case "rest":
      return place.kind === "sofa" ? sofaPose(v < .5 ? "back" : "slouch", r, place, v) : seated(r, place, v);
    case "lie":
      // Along the sofa where it is long enough and nobody sits beside them.
      return place.kind !== "sofa" ? seated(r, place, v) : sofaPose(!place.mate && place.armrest && (place.arm ?? 0) >= .42 ? "lie" : "back", r, place, v);
    case "scroll": {
      if (place.kind === "sofa") return sofaPose("phone", r, place, v);
      // Rest both feet on the floor and hold the phone above the lap.
      const p = chairPose("settled", r, v, place.top);
      p.hands = [at([.205, .054, -.027], [-.55, -1, -.86], [.3, 0, .3]), at([.205, .062, .043], [-.55, -1, .86], [.3, 0, -.3])];
      p.head = [-.5, 0, 0];
      p.chest = [-.06, 0, 0];
      p.props = ["phone"];
      return p;
    }
    case "meme": {
      // The phone held out toward the partner, screen to them, the head turned to watch them see it.
      const p = place.kind === "sofa" ? sofaPose("phone", r, place, v) : seated(r, place, v);
      p.hands = [{ thigh: 0, u: .55 }, at([.27, .08, (m || 1) * .14], [-.2, -1, (m || 1) * .8], [-.5, 0, -(m || 1) * 1.1])];
      p.head = [-.15, 0, -m * .45];
      p.props = ["meme"];
      return p;
    }
    case "laugh": {
      // Leaning in to the partner's phone, then laughing at it (the motion shakes it).
      const p = seated(r, place, v);
      p.root = [p.root[0], p.root[1], m * .1];
      p.chest = [p.chest[0] - .08, m * .18, 0];
      p.head = [-.25, m * .1, -m * .5];
      p.hands = [at([.18, .02, -.02], [-.2, -1, -.4]), { thigh: 1, u: .6 }];
      return p;
    }
    default:
      return postActPose(act, seated(r, place, v), place, v);
  }
}

/** The motion over a home act's held pose at idle second `t`: claps, scrubbing, turning pages, a repair's small moves,
 * thumbs on a controller, laughter. `chest` maps a point in the chest's frame to the body's. */
export function homeActMotion(act: string, t: number, out: BodyPose, seed: number, chest: (offset: readonly number[]) => Vec3): void {
  const [left, right] = out.hands;
  switch (act) {
    case "applaud": {
      // Two to three claps a second, each person at their own pace and now and then a short rest.
      const rest = pulse(t, [6, 14], 1.2, seed + 6), open = rest > .5 ? 1 : .5 + .5 * Math.cos(t * 2 * Math.PI * (2 + .9 * seed) + seed * 6);
      for (const [g, s] of [[left, -1], [right, 1]] as const) g.at = chest([.25, .14 + .01 * open, s * (.012 + .05 * open)]);
      out.head[1] += .04 * swing(t, .2, seed, .3, .3);
      return;
    }
    case "cheer": {
      // Waving both arms over the head, out of step with each other and with everyone else.
      const rate = .9 + .7 * seed;
      for (const [g, s] of [[left, -1], [right, 1]] as const) g.at = [g.at[0], g.at[1] + .03 * Math.sin(t * 7 * rate + s), g.at[2] + s * .1 * swing(t, rate, seed + s, .2, .5)];
      out.head[1] += .1 * swing(t, .3, seed, .3, .5);
      return;
    }
    case "pots": {
      // The spoon comes down on the pan about three times a second.
      const hit = Math.max(0, Math.sin(t * 2 * Math.PI * (2.6 + .8 * seed)));
      right.at = [right.at[0], right.at[1] + .07 * hit, right.at[2]];
      return;
    }
    case "wash": {
      const a = t * 2 * Math.PI * .9;
      left.at = [left.at[0] + .025 * Math.cos(a), left.at[1], left.at[2] + .02 * Math.sin(a)];
      right.at = [right.at[0] + .03 * Math.cos(a + 1.3), right.at[1] + .01 * Math.sin(a * 2), right.at[2] + .025 * Math.sin(a + 1.3)];
      return;
    }
    case "freshen": {
      // Alternate between washing hands under the tap (phase 0..0.5) and brushing teeth at the mirror (phase 0.5..1).
      const cycle = ((t + seed * 17) % 16) / 16;
      const brush = cycle > .45 && cycle < .92 ? Math.sin(((cycle - .45) / .47) * Math.PI) : 0;
      if (brush > .05) {
        const stroke = Math.sin(t * 2 * Math.PI * 3.2);
        const mouth = chest([.14, .23, .028 + .018 * stroke]);
        right.at = [
          right.at[0] + (mouth[0] - right.at[0]) * brush,
          right.at[1] + (mouth[1] - right.at[1]) * brush,
          right.at[2] + (mouth[2] - right.at[2]) * brush,
        ];
        left.at = [left.at[0] - .03 * brush, left.at[1] + .02 * brush, left.at[2] - .05 * brush];
        out.head[0] += .18 * brush;
        out.head[2] += .04 * stroke * brush;
      } else {
        const a = t * 2 * Math.PI * 1.15, rub = .5 + .5 * Math.sin(t * 2 * Math.PI * .55);
        left.at = [left.at[0] + .015 * Math.cos(a), left.at[1] + .007 * Math.sin(a * 2), left.at[2] + .014 * rub + .008 * Math.sin(a)];
        right.at = [right.at[0] + .015 * Math.cos(a + Math.PI), right.at[1] + .007 * Math.sin(a * 2), right.at[2] - .014 * rub - .008 * Math.sin(a)];
      }
      return;
    }
    case "tinker": {
      const fiddle = pulse(t, [3, 8], 2, seed + 3);
      right.at = [right.at[0] + .03 * fiddle, right.at[1] + .025 * Math.max(0, beat(t, 2.2, seed)), right.at[2] - .02 * fiddle];
      left.at[1] += .01 * Math.max(0, beat(t, 1.3, seed + 1));
      return;
    }
    case "game": {
      for (const g of [left, right]) g.at[1] += .008 * Math.max(0, beat(t, 4.2, seed + g.at[2]));
      // Leaning into a tight moment now and then.
      const tense = pulse(t, [6, 18], 3, seed + 5);
      out.chest[0] -= .1 * tense;
      out.head[0] += .06 * tense;
      return;
    }
    case "tv": {
      // Relaxed shifts while following a broadcast or movie on the screen.
      out.head[1] += .05 * swing(t, .14, seed + 7, .25, .4);
      out.head[0] += .03 * pulse(t, [14, 30], 2.5, seed + 8);
      return;
    }
    case "read": {
      // A page turned now and then.
      const turn = pulse(t, [20, 45], 1.4, seed + 2);
      right.at = [right.at[0], right.at[1] + .03 * turn, right.at[2] - .1 * turn];
      return;
    }
    case "laugh": {
      // Laughter in bouts: the head back, the shoulders shaking.
      const bout = Math.max(.35, pulse(t, [4, 9], 3.5, seed + 4)), shake = Math.sin(t * 2 * Math.PI * 4.5);
      out.chest[0] += bout * (.1 + .04 * shake);
      out.head[0] += bout * (.35 + .05 * shake);
      left.at = [left.at[0], left.at[1] + .02 * bout * shake, left.at[2]];
      return;
    }
    case "curtain": {
      // Now and then a small tug to set the fold straight.
      const tug = pulse(t, [5, 12], 1.2, seed + 6);
      right.at = [right.at[0] - .03 * tug, right.at[1] - .015 * tug, right.at[2] + .02 * tug];
      return;
    }
    case "meme":
      // Holding it steady for the partner, a small nudge to make them look.
      right.at[1] += .015 * Math.max(0, beat(t, .8, seed));
      return;
    default:
      windowActMotion(act, t, out, seed, chest);
      postActMotion(act, t, out, seed);
  }
}
