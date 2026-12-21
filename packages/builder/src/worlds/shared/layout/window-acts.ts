// What a woman in a red-light window does on her feet (home-acts.ts), as press photographs of the windows show it: she
// stands in the doorway with a hand up on the frame, leans a shoulder on the frame, fixes her hair at the mirror on the
// side wall, knocks on the glass at someone passing, or chats through the door left ajar. The held pose and the motion
// over it, in the body frame of home-poses.ts (+X ahead, +Z to the right, the left hand first). Looks only.
import type { BodyPose, LimbGoal } from "./body-pose.ts";
import type { Triple } from "./body-skeleton.ts";
import { beat, pulse, swing } from "./idle-signals.ts";
import type { HandGoal, HeldPose } from "./rest-poses.ts";

const at = (offset: Triple, pole: Triple, turn: Triple = [0, 0, 0], on: "chest" | "head" = "chest"): HandGoal => ({ on, offset, pole, turn });
// A hand resting on the hip, the elbow out to the side: s is -1 for the left, 1 for the right.
const onHip = (s: -1 | 1): HandGoal => at([-.02, -.17, s * .16], [-.5, 0, s], [0, 0, -s * .4]);

/** A window act's held pose over standing `p`, or undefined for an act that is not one. `v` (0 to 1) picks her side. */
export function windowActPose(act: string, p: HeldPose, v: number): HeldPose | undefined {
  const s: -1 | 1 = v < .5 ? -1 : 1;
  switch (act) {
    case "doorway":
      // One arm out to the door frame beside her, the hand on it at shoulder height, the other on her hip, her weight on
      // one leg. She stands by that side of the door (red-window-figures.ts).
      p.hands = s < 0 ? [at([.04, .04, -.34], [-.2, -1, -.4], [0, 0, .3]), onHip(1)] : [onHip(-1), at([.04, .04, .34], [-.2, -1, .4], [0, 0, -.3])];
      p.pelvis = [0, 0, s * .08];
      p.chest = [.02, 0, -s * .05];
      p.head = [.04, -s * .12, -s * .06];
      return p;
    case "lean": {
      // A shoulder against the frame beside her, the hip out the other way, one hand on it.
      p.root = [0, 0, s * .05];
      p.pelvis = [0, 0, -s * .1];
      p.chest = [0, s * .1, s * .12];
      p.head = [.02, -s * .2, s * .1];
      // Move the hanging wrist with the leaning shoulder. Leaving the hand
      // at its world-space rest point puts it inside the shifted thigh.
      const wrist = p.hands[s < 0 ? 0 : 1]!;
      const reach = "at" in wrist ? Math.abs(wrist.at[2]) : .118;
      const down = at([.031, -.102, s * (reach + .046)], [-1, -.4, s * .25]);
      p.hands = s < 0 ? [down, onHip(1)] : [onHip(-1), down];
      return p;
    }
    case "mirror":
      // A hand mirror held up before her face in the left hand, the right at her hair.
      p.hands = [at([.17, -.03, -.05], [-.3, -1, -.6], [-.6, 0, .4], "head"), at([-.01, .1, .07], [0, -1, 1], [0, 0, -.6], "head")];
      p.head = [-.05, 0, s * .08];
      p.chest = [-.03, 0, 0];
      p.props = ["phone"];
      return p;
    case "knock":
      // At the glass: the right hand raised to it, the left on her hip, leaning in a little.
      p.hands = [onHip(-1), at([.3, .12, .07], [-.2, -1, .6], [0, 0, -.6])];
      p.chest = [-.08, 0, 0];
      p.head = [.06, 0, 0];
      return p;
    case "chat":
      // Turned to the door left ajar, a hand on its edge, talking to someone outside; the other hand talks too.
      p.hands = [at([.2, -.05, -.06], [-.3, -1, -.6], [0, 0, .5]), at([.26, .02, .2], [-.3, -1, .8], [0, 0, -.5])];
      p.chest = [-.04, .3, 0];
      p.head = [.06, .5, 0];
      p.pelvis = [0, 0, .06];
      return p;
    default:
      return undefined;
  }
}

/** The motion over a window act's held pose at idle second `t`, seeded so no two neighbours move together. */
export function windowActMotion(act: string, t: number, out: BodyPose, seed: number, chest: (offset: readonly number[]) => Triple): void {
  const [left, right] = out.hands as [LimbGoal, LimbGoal];
  switch (act) {
    case "doorway":
    case "lean": {
      // Her weight shifts from hip to hip now and then; the head turns to watch the street.
      const shift = pulse(t, [6, 14], 3, seed + 1), look = swing(t, .05, seed + 2, .4, .5);
      out.pelvis[2] -= .1 * shift * Math.sign(out.pelvis[2] || 1);
      out.head[1] += .3 * look;
      return;
    }
    case "mirror": {
      // Strokes through her hair, then a pause to look.
      const stroke = Math.max(0, beat(t, .7, seed)) * (1 - pulse(t, [5, 9], 2.5, seed + 3));
      left.at = [left.at[0], left.at[1] - .03 * stroke, left.at[2] - .01 * stroke];
      right.at = [right.at[0] - .01 * stroke, right.at[1] - .04 * stroke, right.at[2]];
      out.head[2] += .06 * swing(t, .12, seed + 1, .3, .5);
      return;
    }
    case "knock": {
      // A few quick taps on the glass in bouts, the head nodding to whoever she calls.
      const bout = pulse(t, [3, 7], 1.4, seed + 4), tap = Math.max(0, Math.sin(t * 2 * Math.PI * 4.2));
      right.at = [right.at[0] + .03 * bout * tap, right.at[1], right.at[2]];
      out.head[0] += .05 * bout;
      return;
    }
    case "chat": {
      // Talking: the head nods, the free hand turns as she speaks.
      const talk = .5 + .5 * swing(t, .4, seed + 5, .3, .4);
      out.head[0] += .05 * Math.sin(t * 2 * Math.PI * .9 + seed) * talk;
      left.at = chest([.2 + .03 * talk, -.05 + .04 * talk * Math.sin(t * 2.3 + seed), -.06]);
      return;
    }
  }
}
