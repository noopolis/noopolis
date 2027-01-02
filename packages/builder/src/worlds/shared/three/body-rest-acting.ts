// People at rest in a frame: what each rests on, who sits beside whom on one sofa, and each one's bone matrices from
// the acting (body-acting.ts), for the painters to skin their near and close models with. Looks only.
import { act, bone, drawnMouth, fixtureSheet, poseFloats, scaleRest, skinMatrices, sofaMeasures,
  type Gesture, type MeshSkin, type PhoneScreen, type Point, type PosedGesture, type Prop, type RestPlace, type RestTag } from "../layout/index.ts";
import type { Posture } from "./city-mesh.ts";
import type { SpeechPose } from "../../core/index.ts";

/** The stance beside the stove while cutting, half a body scale to the cook's left. */
export function boardStance([x = 0, y = 0, z = 0]: Point, [c = 1, s = 0]: readonly number[], scale: number): Point {
  return [x + s * scale / 2, y, z - c * scale / 2];
}

/** A person drawn close enough to pose: where it is, which way it faces (cos, sin) and what it rests on. */
export interface Resting { id: string; at: Point; scale: number; turn: readonly number[]; posture: Posture; rest?: RestTag | undefined }

/** What a resting body of world size `size` rests on: its furniture's tag (measures from world units to the model's),
 * else a chair for anyone seated and a bed for a sleeper. Standing bodies are posed only at a stove, or where they
 * stand doing something at home (a sink, a window). */
export function restPlaceOf(posture: Posture, rest: RestTag | undefined, size: number): RestPlace | undefined {
  if (posture === "sleeping") return { kind: "bed" };
  const tag = rest && scaleRest(rest, 1 / Math.max(size, 1e-6));
  if (posture === "seated") return tag && tag.kind !== "stove" && tag.kind !== "bed" && tag.kind !== "stand" ? tag : { kind: "chair" };
  return tag?.kind === "stove" || tag?.kind === "stand" ? tag : undefined;
}

export interface Mate { id: string; side: -1 | 1; gap: number }
/** How a frame's people at rest act: who sits beside whom and who is talking. */
export interface FrameActing {
  mates: Map<string, Mate>; talking(id: string): boolean; speech?: ReadonlyMap<string, SpeechPose> | undefined;
  // What a person's phone shows now (phone-screen.ts), for the phone in their hand.
  phone?: ((id: string) => PhoneScreen | undefined) | undefined;
  // A sip, a nod or a thing handed over or taken now, over whatever else they do.
  gesture?: ((id: string, size: number) => PosedGesture | undefined) | undefined;
}

/** The gestures of a frame, each turned toward the other person when that one is drawn too, for a body of world size
 * `size`. Two hands meet halfway, and a little ahead where both look the same way, as on a sofa. */
export function gesturesOf(motion: unknown, list: readonly Pick<Resting, "id" | "at" | "turn">[]): FrameActing["gesture"] {
  if (!motion || typeof motion !== "object" || !("gesture" in motion) || typeof motion.gesture !== "function") return undefined;
  const now = motion.gesture as (id: string) => Gesture | undefined;
  return (id, size) => {
    const gesture = now(id), me = gesture?.other && list.find((r) => r.id === id), other = me && list.find((r) => r.id === gesture.other);
    if (!gesture || !me || !other) return gesture;
    const [c = 1, s = 0] = me.turn, dx = (other.at[0] ?? 0) - (me.at[0] ?? 0), dz = (other.at[2] ?? 0) - (me.at[2] ?? 0);
    const ahead = c * dx + s * dz, right = c * dz - s * dx, [oc = 1, os = 0] = other.turn, out = .07 * Math.hypot(dx, dz);
    return { ...gesture, yaw: -Math.atan2(right, ahead), meet: [(ahead / 2 + out * (1 + c * oc + s * os)) / size, (right / 2 + out * (c * os - s * oc)) / size] };
  };
}

/** Who sits beside whom on a sofa: the nearest other sofa sitter facing the same way, side by side within a sofa's
 * length. `gap` and `side` are in the sitter's own model frame (+Z its right). */
export function matesOf(list: readonly Resting[]): Map<string, Mate> {
  const sofa = list.filter((r) => r.posture === "seated" && r.rest?.kind === "sofa"), mates = new Map<string, Mate>();
  for (const a of sofa) {
    const [c = 1, s = 0] = a.turn;
    let best: Mate | undefined;
    for (const b of sofa) {
      if (b === a || (b.turn[0] ?? 1) * c + (b.turn[1] ?? 0) * s < .95) continue;
      const dx = (b.at[0] ?? 0) - (a.at[0] ?? 0), dz = (b.at[2] ?? 0) - (a.at[2] ?? 0), scale = Math.max(a.scale, 1e-6);
      const ahead = (c * dx + s * dz) / scale, across = (c * dz - s * dx) / scale;
      if (Math.abs(ahead) > .25 || Math.abs(across) > 1.4 || Math.abs((b.at[1] ?? 0) - (a.at[1] ?? 0)) > .1 * scale) continue;
      if (!best || Math.abs(across) < best.gap) best = { id: b.id, side: across < 0 ? -1 : 1, gap: Math.abs(across) };
    }
    if (best) mates.set(a.id, best);
  }
  return mates;
}

// Bodies drawn small sample their pose ten times a second, cached; close ones every frame.
export interface Posed { pose: Float32Array; props: readonly Prop[] }
const coarseStep = .1, cache = new Map<string, { t: number; done: number | undefined; pose: Float32Array<ArrayBuffer>; props: readonly Prop[] }>();

/** The bone matrices of a resting person at idle second `t` and what it holds, or undefined when its model has no skin. */
export function restingPose(skin: MeshSkin | undefined, id: string, place: RestPlace, t: number, mate: Mate | undefined,
  talking: (id: string) => boolean, coarse: boolean, voices?: ReadonlyMap<string, SpeechPose>, gesture?: PosedGesture): Posed | undefined {
  if (!skin) return undefined;
  const speech = voices?.get(id), listener = mate && voices?.get(mate.id);
  const moves = !!speech || !!listener || !!gesture, at = coarse && !moves ? Math.floor(t / coarseStep) * coarseStep : t;
  const done = place.shift?.done, key = [id, place.kind, place.act, place.shift?.from, place.front, place.back, place.backTop, place.arm, place.armrest, place.armTop, place.top, place.step,
    mate?.id, mate?.side, mate?.gap, skin.rest.kind, skin.measures.armZ, skin.rest.seat, !!skin.buffer].join("|");
  const kept = cache.get(key);
  if (kept && kept.t === at && kept.done === done && !moves) return kept;
  const full: RestPlace = mate ? { ...place, mate: { side: mate.side, gap: mate.gap } } : place;
  const acted = act({ id, t: at, rest: skin.rest, measures: skin.measures, place: full, mateId: mate?.id, talking: talking(id),
    mateTalking: !!mate && talking(mate.id), speech, listening: listener?.attention, gesture, mouth: drawnMouth(id) });
  if (place.kind === "sofa" && place.front !== undefined) {
    const joints = acted.solved.at, clearance = skin.measures.legR * 1.8;
    const pelvisX = joints[bone.pelvis]![0];
    const maxSlide = Math.max(0, place.front - .04 - pelvisX);
    let slide = 0;
    for (const side of [0, 1]) {
      const knee = joints[bone.shin[side]!]!, ankle = joints[bone.foot[side]!]!;
      const down = Math.max(0, Math.min(1, (skin.rest.seat - ankle[1]) / .15));
      const need = Math.max(place.front + clearance - knee[0], place.front + skin.measures.legR - ankle[0]);
      slide = Math.max(slide, Math.max(0, need) * down);
    }
    slide = Math.min(slide, maxSlide);
    if (slide > 0) for (const point of joints) point[0] += slide;
  }
  if (cache.size > 256) cache.clear();
  const pose = kept?.pose ?? new Float32Array(poseFloats), entry = { t: moves ? NaN : at, done, pose, props: acted.props };
  skinMatrices(skin.rest, acted.solved, pose);
  if (place.kind === "sofa") {
    const seat = skin.rest.seat, front = place.front ?? sofaMeasures.front, back = place.back ?? sofaMeasures.back;
    // The cushion rises 15 mm from the seat contact to its welt. Scale the profile with the seat tag.
    const rise = .015 * (front + back) / fixtureSheet("sofa-seat").seatDepth!;
    pose.set([seat, front, back, seat + (place.backTop ?? sofaMeasures.backTop),
      place.arm ?? sofaMeasures.arm, place.armrest ?? 0, seat + (place.armTop ?? sofaMeasures.armTop), rise]);
  }
  cache.set(key, entry);
  return entry;
}
