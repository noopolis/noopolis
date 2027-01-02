import { Euler, Quaternion, Vector3 } from "three";
import type { Triple } from "../layout/index.ts";
import { gripFor, type KitchenTool, type Contact } from "./flat-hold-data.ts";
import { limitWrist, type WristSample } from "./flat-limbs.ts";
import { handContact } from "./flat-hand-data.ts";
import type { HandProp, PropFrame } from "./flat-fingers.ts";
import { reading, calling, textLeft, textRight } from "./flat-phone-data.ts";

export type ToolHold = { turn: Quaternion; weight: number } & (
  | { name: KitchenTool }
  // Delta from the contact to the object origin, in worktop axes and the same units as the hand target.
  | { handKey: string; name?: undefined; origin?: Readonly<Triple> }
);

/** Worktop right and towards the cook become body left and forward, both reversed. */
const counter = new Quaternion(0, 1, 0, 0);

export function reachCounter(contact: Vector3, shoulder: Vector3, sign: number, taller: boolean, wrist: Vector3) {
  const radius = (taller ? .136 : .131) * .77;
  const axis = contact.clone().sub(shoulder), distance = axis.length();
  axis.normalize();
  // Intersect the reach sphere with the palm radius at the handle. Select
  // the forward solution, with the wrist above the grip and the elbow free.
  const forward = new Vector3(-sign * .25, -.58, 1).normalize();
  const along = forward.dot(axis);
  const projection = (reach: number) => (distance ** 2 + radius ** 2 - reach ** 2) / (2 * distance * radius);
  const dot = Math.max(-1, Math.min(1, Math.min(projection(.351), Math.max(projection(.431), along))));
  const tangent = forward.addScaledVector(axis, -along).normalize();
  const palm = axis.multiplyScalar(dot).addScaledVector(tangent, Math.sqrt(1 - dot ** 2));
  wrist.copy(contact).addScaledVector(palm, -radius);
}

function solveGrip({ propFromWrist, fingers }: Contact, frame: Quaternion, centre: Vector3, weight: number, wrist: Vector3) {
  const turn = frame.clone().multiply(new Quaternion().fromArray(propFromWrist.rotation).normalize());
  const offset = new Vector3(...propFromWrist.position).applyQuaternion(frame);
  wrist.lerp(centre.clone().add(offset), weight);
  return { turn, fingers, weight, offset };
}

/** Preserve the free motion. While holding, correct the wrist in the object's moving frame. */
export function followWrist(sample: WristSample, wrist: Vector3, floor: number, taller = false, fitted = false) {
  const { position, rotation, held } = sample;
  const hand = fitted && held?.key ? handContact(taller, held.key) : undefined;
  const fingers = hand?.fingers ?? sample.fingers ?? [];
  wrist.copy(position);
  const turn = rotation.clone();
  if (held && held.weight > 0) {
    const fit = solveGrip(hand ?? { propFromWrist: held.grip, fingers }, held.rotation, held.centre, held.weight, wrist);
    turn.slerp(fit.turn, held.weight);
  }
  wrist.y += floor;
  return { turn, fingers, weight: 1, contact: undefined, fitted: !!hand };
}

export function contactKey(name: HandProp, prop: PropFrame, left: boolean) {
  if (prop.hold === "texting") return left ? "textLeft" : "textRight";
  if (prop.hold || name === "fork") return left ? undefined : prop.hold ?? name;
  return name + (left ? "Left" : "Right");
}

export function holdProp(name: HandProp, prop: PropFrame, left: boolean, taller: boolean, unit: number,
  floor: number, weight: number, wrist: Vector3, pole: Vector3 | undefined, fitted = false) {
  const key = contactKey(name, prop, left);
  if (!key || weight <= 0) return;
  const hand = fitted ? handContact(taller, key) : undefined;
  if (!hand && !prop.hold) return;
  // The drawing frame points to the right hand. Reflect it once into the skeleton frame.
  const centre = new Vector3(-prop.x, prop.y, prop.z).multiplyScalar(unit);
  centre.y += floor;
  const frame = new Quaternion().setFromEuler(new Euler(prop.tilt, prop.yaw ?? 0, -(prop.roll ?? 0), "YXZ"));
  const samples = prop.hold === "texting" ? left ? textLeft : textRight : prop.hold === "calling" ? calling : reading;
  if (hand) pole?.lerp(new Vector3(...hand.pole), weight);
  else if (prop.hold === "calling") pole?.set(-.37, -1, .25);
  return { ...solveGrip(hand ?? samples[taller ? 1 : 0]!, frame, centre, weight, wrist), contact: undefined, fitted: !!hand };
}

export function holdTool(hold: ToolHold, taller: boolean, centre: Vector3, wrist: Vector3, pole: Vector3, shoulder: Vector3, fitted = false, scale = 1) {
  if (!hold.name) {
    const hand = fitted && handContact(taller, hold.handKey);
    if (!hand || !hold.weight) return;
    if (hold.origin) centre = centre.clone().add(new Vector3(...hold.origin).divideScalar(scale).applyQuaternion(counter));
    pole.lerp(new Vector3(...hand.pole), hold.weight);
    return { ...solveGrip(hand, counter.clone().multiply(hold.turn), centre, hold.weight, wrist), contact: undefined, fitted: true };
  }
  const sign = hold.name === "pan" || hold.name === "carrot" ? 1 : -1;
  const hand = fitted ? handContact(taller, hold.name) : undefined;
  const sample = hand ?? gripFor(hold.name, taller);
  const { turn, fingers, weight, offset } = solveGrip(sample, counter.clone().multiply(hold.turn), centre, hold.weight, wrist);
  const along = taller ? new Vector3(sign * .079, -.065, .037) : new Vector3(sign * .047, -.077, .041);
  // Guide the elbow from the direction of the palm, with room for the cuff.
  pole.lerp("pole" in sample ? new Vector3(...sample.pole) : along.applyQuaternion(turn).normalize().negate().add(new Vector3(...sample.bias)), weight);
  // Interpolate the contact in the hand as the fingers open. A straight blend of
  // two rotated offsets would shorten the reach in the middle of the swing.
  const contact = (taller ? new Vector3(sign * .091, -.083, .058) : new Vector3(sign * .055, -.095, .071)).multiplyScalar(.77)
    .lerp(offset.negate().applyQuaternion(turn.clone().invert()), weight);
  if (weight < 1) {
    // While clear of the tool, pivot the hand on its contact so the elbow stays bent.
    const axis = shoulder.clone().sub(centre), d = axis.length(), radius = contact.length();
    axis.normalize();
    wrist.sub(centre).setLength(radius);
    const reach = Math.min(taller ? .451 : .413, Math.max(taller ? .334 : .303, wrist.distanceTo(shoulder.clone().sub(centre))));
    const along = (radius ** 2 + d ** 2 - reach ** 2) / (2 * d);
    wrist.addScaledVector(axis, -axis.dot(wrist)).setLength(Math.sqrt(Math.max(0, radius ** 2 - along ** 2)))
      .addScaledVector(axis, Math.min(radius, Math.max(-radius, along))).add(centre);
  }
  return { turn, fingers, contact, weight, fitted: !!hand };
}

/** Spread the turn about the forearm instead of collapsing the cuff at the wrist. */
export function turnWithGrip(held: NonNullable<ReturnType<typeof holdTool | typeof holdProp | typeof followWrist>>, fingers: Quaternion, posedHand: Vector3,
  lower: Quaternion, bindLower: Vector3, posedLower: Vector3, drop = 0): void {
  fingers.slerp(held.turn, held.weight);
  if (held.contact && held.weight < 1) fingers.premultiply(new Quaternion().setFromUnitVectors(
    held.contact.applyQuaternion(fingers).normalize(), posedHand));
  if (held.fitted && held.weight < 1) limitWrist(fingers, bindLower.clone().normalize().applyQuaternion(fingers), posedLower);
  const neutral = new Quaternion().setFromUnitVectors(bindLower.clone().normalize().applyQuaternion(fingers),
    posedLower.clone().normalize()).multiply(fingers);
  // Share more twist with the sleeve as the palms roll over the handles.
  lower.slerp(neutral, (held.contact ? .64 : .74 + .65 * drop * (1 - drop)) * held.weight);
}
