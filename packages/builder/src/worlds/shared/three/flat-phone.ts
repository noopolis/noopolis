import { Euler, Quaternion, Vector3 } from "three";
import type { PhoneHold, PropFrame } from "./flat-fingers.ts";
import { mix } from "./flat-shift.ts";
import type { Lounge } from "./flat-sit.ts";

export function phoneFrame(tall: boolean, seconds: number, hold: PhoneHold, seat?: number, lounge?: Lounge): PropFrame {
  const grip = { hold, width: 0, lift: 0, reach: 0 }, pulse = Math.sin(seconds * 2.4);
  if (hold === "calling")
    return { ...grip, x: 0, y: 0, z: 0, tilt: -.925, yaw: Math.PI + .09, roll: -Math.PI / 2 };
  if (seat !== undefined) return lounge
    ? { ...grip, x: .05, y: seat + .45, z: .12, tilt: -.95 + .03 * pulse, yaw: lounge.inner * mix(.12, .3, lounge.shared) }
    : { ...grip, x: .026, y: seat + .365, z: .282, tilt: -1.03 + .055 * pulse };
  return { ...grip, x: hold === "texting" ? 0 : .073, y: tall ? 1.33 : 1.23, z: .439,
    yaw: hold === "texting" ? 0 : .15, tilt: -.74 + .025 * pulse };
}

// The arm and the drawn case share this frame. Locate it only after the neck has settled.
export function atEar(frame: PropFrame, tall: boolean, neck: Vector3, head: Quaternion, size: number, floor: number) {
  head.setFromAxisAngle(new Vector3(0, 0, 1), .10472);
  const ear = new Vector3(tall ? -.093 : -.088, .134, tall ? .035 : .036).applyQuaternion(head).add(neck);
  ear.y -= floor;
  ear.multiplyScalar(size).x *= -1;
  ear.sub(new Vector3(0, .011, .070).applyEuler(new Euler(frame.tilt, -frame.yaw!, frame.roll, "YXZ")));
  frame.x = ear.x; frame.y = ear.y; frame.z = ear.z;
}

export function phonePosture(frame: PropFrame, hips: Vector3, root: Vector3, pelvis: Quaternion, chest: Quaternion, head: Quaternion, seated: boolean) {
  if (!seated) hips.copy(root);
  pelvis.identity();
  chest.setFromAxisAngle(new Vector3(1, 0, 0), seated ? .12 : 0);
  head.identity();
  if (frame.hold !== "calling") {
    chest.setFromAxisAngle(new Vector3(1, 0, 0), .06);
    head.setFromEuler(new Euler(.56, frame.hold === "texting" ? 0 : -.14, 0, "YXZ"));
  }
}

// Aim from the neck with room for the eyes to finish the downward turn.
export function readScreen(frame: PropFrame, neck: Vector3, head: Quaternion, unit: number, floor: number, amount: number) {
  const x = -frame.x * unit - neck.x, y = frame.y * unit + floor - neck.y, z = frame.z * unit - neck.z;
  const pitch = Math.min(.62, Math.atan2(-y, Math.hypot(x, z)) + .15);
  head.slerp(new Quaternion().setFromEuler(new Euler(pitch, Math.atan2(x, z), 0, "YXZ")), amount);
}
