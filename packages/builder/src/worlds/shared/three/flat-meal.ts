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
    [1.071, 0.416, -2.22, -0, 780, 479, -0.745, -0.013],
    [1.31, 0.337, -2.138, -1, 872, 418, -0.746, -0.102],
    [1.665, 0.183, -2.079, -2, 964, 350, -0.538, -0.237],
    [1.915, -0.064, -2.205, -2, 1056, 277, -0.368, -0.248],
    [2.301, -0.374, -2.595, -3, 1148, 197, -0.38, -0.249],
  ],
  [
    [1.342, 0.445, -2.009, -0, 780, 479, -0.714, -0.043],
    [1.649, 0.325, -1.99, -1, 873, 432, -0.674, -0.15],
    [1.924, 0.141, -2.127, -1, 967, 378, -0.579, -0.224],
    [2.072, -0.064, -2.299, -2, 1060, 318, -0.467, -0.248],
    [2.337, -0.388, -2.777, -3, 1153, 252, -0.469, -0.241],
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

export function seatedWork(sample: BodySample, tall: boolean, prop: "fork" | "laptop", seconds: number, food?: Vector3, weight = 1, size = 1): PropFrame {
  if (prop === "laptop") {
    const keys = propFrame(prop, seconds, .45);
    lean(sample, keys.z - (tall ? .06 : .035), 1);
    for (const shoulder of sample.shoulders) shoulder.identity();
    delete sample.wrists;
    sample.elbows = [new Vector3(.14, -1, -.25), new Vector3(-.14, -1, -.25)];
    return keys;
  }
  const time = (seconds + (tall ? 2.4 : 0)) % (tall ? 6.7 : 6);
  const bite = smooth(1.3, 2.65, time) - smooth(3.05, 4.65, time);
  const press = smooth(.25, .92, time) - smooth(.92, 1.3, time);
  const lift = bite + (1 - bite) * .09 * (1 - press);
  const path = paths[tall ? 1 : 0], u = lift * (path.length - 1);
  const i = Math.min(Math.floor(u), path.length - 2);
  const value = (k: number) => path[i]![k]! * (1 - u + i) + path[i + 1]![k]! * (u - i);
  const yaw = value(0), tilt = value(1), roll = -value(2);
  const rotation = new Quaternion().setFromEuler(new Euler(tilt, yaw, -roll, "YXZ"));
  // Meet the food with the lowest tine and the lips with the fork centre.
  const contact = 1 - lift;
  const centre = new Vector3(-.012 * contact, -.002 * contact, -.1055).applyQuaternion(rotation);
  const reach = (food?.z ?? .479) - .479;
  const scale = (1 + lift * (size - 1)) / 1000;
  centre.x += value(3) * scale + (food?.x ?? 0) * contact;
  centre.y += value(4) * scale + ((food?.y ?? .780) - .780) * contact;
  centre.z += value(5) * scale + reach * contact;
  lean(sample, .367 + reach * contact, weight);
  sample.elbows![1].lerp(new Vector3(value(6), -1, value(7)), weight);
  sample.wrists![1].held = { key: "fork", centre: centre.clone().divideScalar(size), rotation, grip: handContact(tall, "fork")!.propFromWrist, weight: 1 };
  return { x: -centre.x, y: centre.y, z: centre.z, yaw, tilt, roll, width: 0, lift: 0, reach: 0 };
}
