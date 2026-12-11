// Home furniture reports the point that supports a resident and the aisle used to reach it.
import type { Point3 } from "../../core/index.ts";
import type { RestKind } from "./rest-poses.ts";

/** What a home place's sitter rests on (body-acting.ts): a sofa (with the side its arm is on, in the sitter's frame), a
 * chair, a table, a desk, a bed or the stove; and its measures from the place, in the place's units (rest-poses.ts
 * RestPlace): the backrest's face behind and its top over the seat, the arm's inner face across and its top, a table's
 * or counter's top. */
export interface RestTag {
  kind: RestKind; armrest?: -1 | 1 | undefined;
  back?: number | undefined; backTop?: number | undefined; front?: number | undefined; arm?: number | undefined; armTop?: number | undefined;
  top?: number | undefined;
}
const lengths = ["back", "backTop", "front", "arm", "armTop", "top"] as const;

/** A rest tag with its measures scaled by `k` (a place projected into a room or a floor). */
export function scaleRest(tag: RestTag, k: number): RestTag {
  const out: RestTag = { ...tag };
  for (const key of lengths) { const v = tag[key]; if (v !== undefined) out[key] = v * k; }
  return out;
}

const restKinds: readonly RestKind[] = ["sofa", "chair", "table", "bed", "stove", "desk"];
/** A rest tag read back from a live pose's loose fields, or undefined. */
export function restTagOf(value: unknown): RestTag | undefined {
  if (!value || typeof value !== "object" || !("kind" in value)) return undefined;
  const kind = restKinds.find((k) => k === value.kind), arm = "armrest" in value ? value.armrest : undefined;
  if (!kind) return undefined;
  const out: RestTag = { kind, ...((arm === 1 || arm === -1) && { armrest: arm }) };
  for (const key of lengths) {
    const v: unknown = key in value ? Reflect.get(value, key) : undefined;
    if (typeof v === "number" && Number.isFinite(v)) out[key] = v;
  }
  return out;
}

export interface HomePlace {
  at: Point3;
  heading: number;
  aisleX: number;
  posture: "seated" | "standing" | "working";
  resident?: string;
  rest?: RestTag | undefined;
  // The fixture this spot works at (interior-kit.ts), whose moving parts a view shows in use while someone stands here.
  use?: KitchenWork | undefined;
}

/** What a cook does at the start of a meal: at the stove, or at the fridge for what goes on it. */
export type KitchenWork = "stove" | "fridge";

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
    ...(place.rest && { rest: scaleRest(place.rest, k) }) };
}
