import { Quaternion, Vector3 } from "three";
import { gripFor, type KitchenTool } from "./flat-hold-data.ts";

export interface ToolHold {
  name: KitchenTool;
  turn: Quaternion;
  weight: number;
}

/** Worktop right and towards the cook become body left and forward, both reversed. */
const counter = new Quaternion(0, 1, 0, 0);

export function holdTool(hold: ToolHold, taller: boolean, centre: Vector3, wrist: Vector3, pole: Vector3, shoulder: Vector3) {
  const { propFromWrist, fingers, bias } = gripFor(hold.name, taller);
  const frame = counter.clone().multiply(hold.turn);
  const turn = frame.clone().multiply(new Quaternion().fromArray(propFromWrist.rotation).normalize());
  const offset = new Vector3(...propFromWrist.position).applyQuaternion(frame);
  wrist.lerp(centre.clone().add(offset), hold.weight);
  const sign = hold.name === "pan" || hold.name === "carrot" ? 1 : -1;
  const along = taller ? new Vector3(sign * .079, -.065, .037) : new Vector3(sign * .047, -.077, .041);
  // Guide the elbow from the direction of the palm, with room for the cuff.
  pole.lerp(along.applyQuaternion(turn).normalize().negate().add(new Vector3(...bias)), hold.weight);
  // Interpolate the contact in the hand as the fingers open. A straight blend of
  // two rotated offsets would shorten the reach in the middle of the swing.
  const contact = (taller ? new Vector3(sign * .091, -.083, .058) : new Vector3(sign * .055, -.095, .071)).multiplyScalar(.77)
    .lerp(offset.negate().applyQuaternion(turn.clone().invert()), hold.weight);
  if (hold.weight < 1) {
    // While clear of the tool, pivot the hand on its contact so the elbow stays bent.
    const axis = shoulder.clone().sub(centre), d = axis.length(), radius = contact.length();
    axis.normalize();
    wrist.sub(centre).setLength(radius);
    const reach = Math.min(taller ? .451 : .413, Math.max(taller ? .334 : .303, wrist.distanceTo(shoulder.clone().sub(centre))));
    const along = (radius ** 2 + d ** 2 - reach ** 2) / (2 * d);
    wrist.addScaledVector(axis, -axis.dot(wrist)).setLength(Math.sqrt(Math.max(0, radius ** 2 - along ** 2)))
      .addScaledVector(axis, Math.min(radius, Math.max(-radius, along))).add(centre);
  }
  return { turn, fingers, contact, weight: hold.weight };
}

/** Spread the turn about the forearm instead of collapsing the cuff at the wrist. */
export function turnWithGrip(held: ReturnType<typeof holdTool>, fingers: Quaternion, posedHand: Vector3,
  lower: Quaternion, bindLower: Vector3, posedLower: Vector3): void {
  fingers.slerp(held.turn, held.weight);
  if (held.weight < 1) fingers.premultiply(new Quaternion().setFromUnitVectors(
    held.contact.applyQuaternion(fingers).normalize(), posedHand));
  const neutral = new Quaternion().setFromUnitVectors(bindLower.clone().normalize().applyQuaternion(fingers),
    posedLower.clone().normalize()).multiply(fingers);
  lower.slerp(neutral, .64 * held.weight);
}
