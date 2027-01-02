// The legs of somebody under a blanket. The blanket's own shape shows where they lie (bed-cover.ts), and a character's
// legs and shoes are thicker than that shape leaves room for, so they fold away into the hips until the cloth is turned down.
import type { PersonRig } from "./person-glb-rig.ts";

/** Draws `shown` of both legs: 1 all of them, 0 none. */
export function showLegs(rig: PersonRig, shown = 1): void {
  for (const side of ["L", "R"]) rig.bones.get("thigh." + side)?.scale.setScalar(Math.max(shown, .001));
}
