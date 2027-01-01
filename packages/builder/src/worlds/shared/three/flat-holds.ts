import { Euler, Quaternion, Vector3 } from "three";
import { gripFor, type KitchenTool, type Contact } from "./flat-hold-data.ts";
import type { PropFrame } from "./flat-fingers.ts";
import { reading, calling, textLeft, textRight } from "./flat-phone-data.ts";

export interface ToolHold {
  name: KitchenTool;
  turn: Quaternion;
  weight: number;
}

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

export function holdProp(prop: PropFrame, left: boolean, taller: boolean, unit: number, floor: number, weight: number, wrist: Vector3, pole: Vector3) {
  // The drawing frame points to the right hand. Reflect it once into the skeleton frame.
  const centre = new Vector3(-prop.x, prop.y, prop.z).multiplyScalar(unit);
  centre.y += floor;
  const frame = new Quaternion().setFromEuler(new Euler(prop.tilt, prop.yaw ?? 0, -(prop.roll ?? 0), "YXZ"));
  const samples = prop.hold === "texting" ? left ? textLeft : textRight : prop.hold === "calling" ? calling : reading;
  if (prop.hold === "calling") pole.set(-.37, -1, .25);
  return { ...solveGrip(samples[taller ? 1 : 0]!, frame, centre, weight, wrist), contact: undefined };
}

export function holdTool(hold: ToolHold, taller: boolean, centre: Vector3, wrist: Vector3, pole: Vector3, shoulder: Vector3) {
  const sign = hold.name === "pan" || hold.name === "carrot" ? 1 : -1;
  const sample = gripFor(hold.name, taller);
  const { turn, fingers, weight, offset } = solveGrip(sample, counter.clone().multiply(hold.turn), centre, hold.weight, wrist);
  const along = taller ? new Vector3(sign * .079, -.065, .037) : new Vector3(sign * .047, -.077, .041);
  // Guide the elbow from the direction of the palm, with room for the cuff.
  pole.lerp(along.applyQuaternion(turn).normalize().negate().add(new Vector3(...sample.bias)), weight);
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
  return { turn, fingers, contact, weight };
}

/** Spread the turn about the forearm instead of collapsing the cuff at the wrist. */
export function turnWithGrip(held: ReturnType<typeof holdTool | typeof holdProp>, fingers: Quaternion, posedHand: Vector3,
  lower: Quaternion, bindLower: Vector3, posedLower: Vector3): void {
  fingers.slerp(held.turn, held.weight);
  if (held.contact && held.weight < 1) fingers.premultiply(new Quaternion().setFromUnitVectors(
    held.contact.applyQuaternion(fingers).normalize(), posedHand));
  const neutral = new Quaternion().setFromUnitVectors(bindLower.clone().normalize().applyQuaternion(fingers),
    posedLower.clone().normalize()).multiply(fingers);
  lower.slerp(neutral, (held.contact ? .64 : .74) * held.weight);
}
