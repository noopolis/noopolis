// Home furniture reports the point that supports a resident and the aisle used to reach it.
import type { Point3 } from "../../core/index.ts";
import type { RestKind } from "./rest-poses.ts";
import type { RollingChair } from "./chair-types.ts";
import { actShiftOf, homeActOf, type ActShift, type HomeAct } from "./home-acts.ts";

/** What a home place's sitter rests on (body-acting.ts): a sofa (with the side its arm is on, in the sitter's frame), a
 * chair, a table, a desk, a bed or the stove; and its measures from the place, in the place's units (rest-poses.ts
 * RestPlace): the backrest's face behind and its top over the seat, the arm's inner face across and its top, a table's
 * or counter's top, an open window's sill ahead; and what the hands do there (home-acts.ts), where it is more than resting. */
export interface RestTag {
  // A reclining body can still speak and respond.
  awake?: boolean;
  kind: RestKind; armrest?: -1 | 1 | undefined; act?: HomeAct | undefined;
  back?: number | undefined; backTop?: number | undefined; front?: number | undefined; arm?: number | undefined; armTop?: number | undefined;
  top?: number | undefined; sill?: number | undefined;
  // Seated: how far under the seat the floor lies.
  floor?: number | undefined;
  // Seated on a stone step: how far under the seat the tread for the feet lies.
  step?: number | undefined;
  // On a chair: where the eyes go, as a turn to the left (no length).
  look?: number | undefined;
  // Still on the way to `act` from what the hands did before, without getting up.
  shift?: ActShift | undefined;
}
/** Sitting down on a seat that measures its floor, or standing up from it (home walks): how far it has settled, 0
 * standing to 1 seated, where the body stands beside the seat and the way it faces there, in the world, and for a
 * robot how far its legs have bent (robot-sit.ts); on a chair that rolls out to meet the body, that chair (chair-roll.ts). */
export interface SitMotion {
  settled: number; stand: Point3; facing: number; rising?: boolean | undefined; bend?: number | undefined; chair?: RollingChair | undefined;
  // How far that chair is rolled out, 0 tucked in to 1 out and turned to the body (chairSitPose).
  roll?: number | undefined;
  dining?: boolean;
  meal?: boolean;
  reading?: { elapsed: number; remaining: number };
}

/** Whether a seat measures the floor under it, so a body sits down onto it and stands up from it on its own legs. */
export const sitsOnLegs = (rest: RestTag | undefined): boolean => rest?.floor !== undefined && rest.kind !== "bed";

const lengths = ["back", "backTop", "front", "arm", "armTop", "top", "sill", "floor", "step"] as const;

/** A rest tag with its measures scaled by `k` (a place projected into a room or a floor). */
export function scaleRest(tag: RestTag, k: number): RestTag {
  const out: RestTag = { ...tag };
  for (const key of lengths) { const v = tag[key]; if (v !== undefined) out[key] = v * k; }
  return out;
}

const restKinds: readonly RestKind[] = ["sofa", "chair", "table", "bed", "stove", "desk", "stand", "transit"];
/** A rest tag read back from a live pose's loose fields, or undefined. */
export function restTagOf(value: unknown): RestTag | undefined {
  if (!value || typeof value !== "object" || !("kind" in value)) return undefined;
  const kind = restKinds.find((k) => k === value.kind), arm = "armrest" in value ? value.armrest : undefined;
  if (!kind) return undefined;
  const act = homeActOf("act" in value ? value.act : undefined), shift = act && actShiftOf("shift" in value ? value.shift : undefined);
  const out: RestTag = { kind, ...((arm === 1 || arm === -1) && { armrest: arm }), ...(act && { act }), ...(shift && { shift }) };
  for (const key of [...lengths, "look"] as const) {
    const v: unknown = key in value ? Reflect.get(value, key) : undefined;
    if (typeof v === "number" && Number.isFinite(v)) out[key] = v;
  }
  return out;
}

// Metres ahead of the feet, including the case, fingers and sleeves at full reach.
export const STANDING_PHONE_REACH = .52;

export interface HomePlace {
  at: Point3;
  heading: number;
  aisleX: number;
  posture: "seated" | "standing" | "working";
  resident?: string;
  rest?: RestTag | undefined;
  // The fixture this spot works at (interior-kit.ts), whose moving parts a view shows in use while someone stands here.
  use?: KitchenWork | undefined;
  // A place to stand at the window, looking out (home-windows.ts).
  window?: true | undefined;
  phoneAt?: Point3;
  balcony?: { at: Point3; door: Point3; rail: number };
  // Furniture-clear waypoints stepping out from `at` to a clear aisle, projected alongside `at`.
  approach?: readonly Point3[] | undefined;
}

/** Where a cook works: at the stove, at the fridge for what goes on it, or at the sink. */
export type KitchenWork = "stove" | "fridge" | "sink";

export function homeSeat(x: number, top: number, z: number, heading: number, front = .22, aisleX = x, rest?: RestTag): HomePlace {
  // The hips stay on the support, with room in front of its edge for bent shins.
  const offset = front - .10;
  return { at: [x + Math.cos(heading) * offset, top, z + Math.sin(heading) * offset], heading, aisleX, posture: "seated", ...(rest && { rest }) };
}

export function homeStand(x: number, z: number, heading: number, working = false, rest?: RestTag): HomePlace {
  return { at: [x, .14, z], heading, aisleX: x, posture: working ? "working" : "standing", ...(rest && { rest }) };
}

export function projectHomePlace(place: HomePlace, project: (p: Point3) => Point3, spin = 0): HomePlace {
  const [ox, oy, oz] = project([0, 0, 0]), [ux, uy, uz] = project([1, 0, 0]), k = Math.hypot(ux - ox, uy - oy, uz - oz);
  return { ...place, at: project(place.at), aisleX: project([place.aisleX, 0, 0])[0], heading: place.heading + spin,
    ...(place.phoneAt && { phoneAt: project(place.phoneAt) }),
    ...(place.approach?.length && { approach: place.approach.map(project) }),
    ...(place.rest && { rest: scaleRest(place.rest, k) }) };
}
