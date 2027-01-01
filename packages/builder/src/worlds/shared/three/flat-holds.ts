import { Quaternion, Vector3 } from "three";
import { holds } from "./flat-hold-data.ts";

export interface ToolHold {
  name: keyof typeof holds;
  turn: Quaternion;
  weight: number;
}

/** Worktop right and towards the cook become body left and forward, both reversed. */
const counter = new Quaternion(0, 1, 0, 0);

export function holdTool(hold: ToolHold, centre: Vector3, wrist: Vector3, pole: Vector3, shoulder: Vector3) {
  const { propFromWrist, fingers } = holds[hold.name];
  const frame = counter.clone().multiply(hold.turn);
  const turn = frame.clone().multiply(new Quaternion().fromArray(propFromWrist.rotation).normalize());
  const offset = new Vector3(...propFromWrist.position).applyQuaternion(frame);
  wrist.lerp(centre.clone().add(offset), hold.weight);
  const sign = hold.name === "pan" ? 1 : -1;
  const along = new Vector3(sign * .079, -.065, .037).applyQuaternion(turn).normalize();
  // Keep the pan elbow down as the handle rises. Let the chopping forearm follow the blade.
  const bias = hold.name === "pan" ? -.682 : hold.name === "knife" ? -.324 : .0794;
  pole.lerp(along.negate().add(new Vector3(hold.name === "spoon" ? -.04 : 0, bias, -.28)), hold.weight);
  // Interpolate the contact in the hand as the fingers open. A straight blend of
  // two rotated offsets would shorten the reach in the middle of the swing.
  const contact = new Vector3(sign * .091, -.083, .058).multiplyScalar(.77)
    .lerp(offset.negate().applyQuaternion(turn.clone().invert()), hold.weight);
  if (hold.weight < 1) {
    // While clear of the tool, pivot the hand on its contact so the elbow stays bent.
    const axis = shoulder.clone().sub(centre), d = axis.length(), radius = contact.length();
    axis.normalize();
    wrist.sub(centre).setLength(radius);
    const reach = Math.min(.451, Math.max(.334, wrist.distanceTo(shoulder.clone().sub(centre))));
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
