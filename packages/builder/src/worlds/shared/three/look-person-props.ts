// What a person at rest uses (rest-poses.ts Prop), drawn in the model's rest frame and skinned whole to one bone: a
// phone, a fork or a spoon in the right hand at its rest wrist, and a laptop, a plate or a pot at the origin of the
// prop bone, which the acting places on the table or the stove. Looks only.
import { bone, type MeshSink, type Prop, type RestSkeleton } from "../layout/index.ts";

/** The bone a prop rides on. */
export const propBone = (prop: Prop): number => prop === "phone" || prop === "fork" || prop === "spoon" || prop === "cup" ? bone.hand[1]! : bone.prop;

/** Draws a prop where its bone lies at rest. */
export function drawProp(m: MeshSink, prop: Prop, rest: RestSkeleton): void {
  const [x, y, z] = rest.joints[bone.hand[1]!]!, seated = rest.kind === "seated";
  switch (prop) {
    case "phone":
      // Flat under the palm, reaching toward the other hand.
      m.box(x + .045, y - .024, z - .025, .075, .008, .042, "#1d2126");
      m.box(x + .045, y - .016, z - .025, .066, .001, .034, "#4f7fa8");
      break;
    case "fork":
      m.box(x + .07, y - .016, z, .12, .006, .012, "#c9ccd0");
      m.box(x + .14, y - .016, z, .03, .005, .022, "#c9ccd0");
      break;
    case "spoon":
      if (seated) m.box(x + .08, y - .016, z, .14, .008, .012, "#9a6b43");
      else m.box(x + .012, y - .14, z, .012, .14, .012, "#9a6b43");
      break;
    case "cup":
      m.box(x + .05, y - .07, z - .02, .055, .075, .055, "#e8e1d4");
      break;
    case "laptop":
      m.box(0, 0, 0, .21, .012, .3, "#8c9399");
      m.box(-.03, .012, 0, .1, .002, .26, "#2d3135");
      // The screen stands up at the far edge, a little open past upright.
      m.box(.1, .012, 0, .012, .2, .3, "#5f666c");
      m.box(.093, .03, 0, .002, .16, .26, "#9bc3e0");
      break;
    case "plate":
      m.oval(0, .004, 0, .11, .11, "#f1ede4", 14);
      m.oval(.01, .01, -.01, .06, .05, "#c98a4b", 10);
      m.oval(-.03, .012, .03, .03, .028, "#7da05a", 8);
      break;
    case "pot":
      m.box(0, 0, 0, .18, .11, .18, "#40464c");
      m.box(0, .11, 0, .15, .004, .15, "#b5773f");
      m.box(-.15, .085, 0, .14, .015, .025, "#2b2f33");
      break;
  }
}
