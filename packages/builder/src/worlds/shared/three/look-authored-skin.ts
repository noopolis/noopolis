// The skeleton of an authored person without its meshes: what a pose, a leg length or a rider needs before (or without)
// drawing the body. Building the body costs tens of milliseconds a person, this costs none.
import { restSkeleton, robotSeatHeight, type MeshSkin, type Triple } from "../layout/index.ts";
import type { GlbModels } from "./body-glb.ts";
import { bodyModels } from "./body-models.ts";
import type { Person, PersonPose, Physique } from "./look-person-traits.ts";
import type { Carry } from "./people-motion.ts";

export const peopleFile = (close: boolean): string => close ? "people-near" : "people-mid";
type Joint = readonly [string, Triple, number];

export interface BuildFit { width: number; hip: number; waist: number; chest: number; belly: number }

// The standing skeleton uses a longer leg than the compact seat frame.
// Move the joint and its weighted loops together. Keep the sole and palm contacts.
export function stature(y: number, arm = false): number {
  if (arm) return y + .02 + .013 * Math.max(0, 1 - Math.abs(y - .572) / .193);
  if (y < .24) return y + .042 * Math.max(0, (y - .055) / .185);
  if (y < .45) return y + .042 + .02 * (y - .24) / .21;
  return y + .062 - .04 * Math.min(1, (y - .45) / .315);
}

export function modelSkin(file: GlbModels, pose: PersonPose, width: number, scale: number): MeshSkin {
  const measures = { armZ: .118 * width, legZ: .051 * width, legR: .049 * width, tune: .095 * width };
  const raised = pose === "seated" ? robotSeatHeight / scale - (.42 - measures.legR * 1.2) : 0;
  const rest = restSkeleton(pose === "sleeping" ? "lying" : pose, measures, raised);
  if (pose !== "standing") return { rest, measures };
  const joints = (file.extras["joints"] as Joint[]).map(([, [ahead, height, across]], i): Triple =>
    [ahead, stature(height, i >= 3 && i < 9), across * width]);
  joints.unshift([0, 0, 0]);
  joints.push([0, .898, 0]);
  return { rest: { ...rest, joints }, measures };
}

/** What a standing person's hands and shoulder carry; seated and lying hands are free. */
export function carryOf({ bag, tray, cane }: Person, pose: PersonPose, umbrella: boolean | undefined): Carry {
  if (pose !== "standing") return {};
  return { ...(bag !== "none" && { shoulder: bag === "shoulder", left: bag === "tote" || bag === "briefcase" }),
    ...(tray ? { tray: true } : (umbrella !== undefined || cane) && { umbrella, cane: !umbrella && cane }) };
}

export interface PersonFrame { skin: MeshSkin; carry?: Carry }

/** The skeleton the closest authored body of this person is skinned to, and what it carries. */
export function authoredFrame(person: Person, pose: PersonPose, scale: number, umbrella: boolean | undefined): PersonFrame | undefined {
  const file = bodyModels(peopleFile(true));
  if (!file) return undefined;
  const { width } = (file.extras["builds"] as Record<Physique, BuildFit>)[person.physique];
  return { skin: modelSkin(file, pose, width, scale), carry: carryOf(person, pose, umbrella) };
}
