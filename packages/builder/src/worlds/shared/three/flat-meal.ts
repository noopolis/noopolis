import { Euler, Quaternion, Vector3 } from "three";
import { smooth } from "../../core/index.ts";
import type { BodySample } from "./flat-limbs.ts";
import { handContact } from "./flat-hand-data.ts";
import { propFrame } from "./flat-props.ts";
import type { PropFrame } from "./flat-fingers.ts";

// Tine path in millimetres, from the food to the lips. The last two
// columns guide the elbow relative to a unit drop from the shoulder.
const paths = [
  [
    [1.623, 0.455, -1.409, -25, 786, 373, -0.657, -0.158],
    [1.808, 0.298, -1.604, -19, 877, 346, -0.583, -0.223],
    [1.949, 0.133, -1.839, -13, 967, 307, -0.473, -0.25],
    [2.036, -0.08, -2.045, -9, 1058, 256, -0.344, -0.245],
    [2.279, -0.397, -2.455, -3, 1148, 197, -0.401, -0.25],
  ],
  [
    [2.116, 0.37, -1.676, -23, 786, 377, -0.672, -0.143],
    [2.147, 0.252, -1.902, -16, 878, 362, -0.666, -0.185],
    [2.192, 0.129, -2.09, -11, 970, 336, -0.587, -0.23],
    [2.192, -0.051, -2.226, -8, 1061, 298, -0.458, -0.249],
    [2.301, -0.407, -2.684, -3, 1153, 252, -0.49, -0.236],
  ],
] as const;
const forward = new Vector3(1, 0, 0);

// Carry the shoulders towards the work while keeping weight on the seat.
// The keys sit closer than the food. Leave enough room to bend the elbow.
function lean(sample: BodySample, reach: number, weight: number) {
  const pitch = .39 + (reach - .367) / .3;
  sample.chest.slerp(new Quaternion().setFromAxisAngle(forward, pitch), weight);
  sample.head?.slerp(new Quaternion().setFromAxisAngle(forward, pitch + .03), weight);
}

export function seatedWork(sample: BodySample, tall: boolean, prop: "fork" | "laptop", seconds: number, weight = 1): PropFrame {
  if (prop === "laptop") {
    const keys = propFrame(prop, seconds, .45);
    lean(sample, keys.z - (tall ? .06 : .035), 1);
    for (const shoulder of sample.shoulders) shoulder.identity();
    delete sample.wrists;
    sample.elbows = [new Vector3(.14, -1, -.25), new Vector3(-.14, -1, -.25)];
    return keys;
  }
  const time = (seconds + (tall ? 2.4 : 0)) % (tall ? 6.7 : 6);
  const lift = smooth(1.3, 2.65, time) - smooth(3.05, 4.65, time);
  const press = smooth(.25, .92, time) - smooth(.92, 1.3, time);
  const path = paths[tall ? 1 : 0], u = lift * (path.length - 1);
  const i = Math.min(Math.floor(u), path.length - 2);
  const value = (k: number) => path[i]![k]! * (1 - u + i) + path[i + 1]![k]! * (u - i);
  const yaw = value(0), tilt = value(1), roll = -value(2);
  const rotation = new Quaternion().setFromEuler(new Euler(tilt, yaw, -roll, "YXZ"));
  const centre = new Vector3(0, 0, -.1055).applyQuaternion(rotation);
  centre.x += value(3) / 1000;
  centre.y += value(4) / 1000 + .032 * (1 - press) * (1 - lift);
  centre.z += value(5) / 1000 - .014 * press;
  lean(sample, .367, weight);
  sample.elbows![1].lerp(new Vector3(value(6), -1, value(7)), weight);
  sample.wrists![1].held = { key: "fork", centre, rotation, grip: handContact(tall, "fork")!.propFromWrist, weight: 1 };
  return { x: -centre.x, y: centre.y, z: centre.z, yaw, tilt, roll, width: 0, lift: 0, reach: 0 };
}
