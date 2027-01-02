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
    [1.48, 0.4777, -3.2498, 0, 780, 479, -0.65, -0.2233],
    [1.65, 0.4084, -3.2049, -1, 872, 418, -0.58, -0.2499],
    [1.7748, 0.2831, -3.3237, -2, 964, 350, -0.3914, -0.2483],
    [2.0385, 0.0449, -3.4262, -1, 1043, 265, -0.4708, -0.2683],
    [2.2655, -0.1019, -3.7018, -1, 1131, 181, -0.4262, -0.2567],
  ],
  [
    [1.5923, 0.4393, -3.4019, 0, 780, 479, -0.6794, -0.1747],
    [1.7918, 0.3738, -3.3166, -1, 873, 432, -0.6136, -0.24],
    [1.9392, 0.2287, -3.1532, -1, 967, 378, -0.4558, -0.2576],
    [2.1455, -0.0039, -3.2416, -1, 1047, 306, -0.5229, -0.2742],
    [2.2684, -0.102, -3.5081, -1, 1136, 236, -0.4188, -0.2545],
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
  const time = seconds % (tall ? 6.7 : 6);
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
  const centre = new Vector3(-.0099 * contact, -.0002 * contact, -.1055).applyQuaternion(rotation);
  const reach = (food?.z ?? .479) - .479;
  const scale = (1 + lift * (size - 1)) / 1000;
  centre.x += value(3) * scale + (food?.x ?? 0) * contact;
  centre.y += value(4) * scale + ((food?.y ?? .780) - .780) * contact;
  centre.z += value(5) * scale + reach * contact;
  lean(sample, .367 + (reach + .002) * contact, weight);
  sample.elbows![1].lerp(new Vector3(value(6), -1, value(7)), weight);
  sample.wrists![1].held = { key: "fork", centre: centre.clone().divideScalar(size), rotation, grip: handContact(tall, "fork")!.propFromWrist, weight: 1 };
  return { x: -centre.x, y: centre.y, z: centre.z, yaw, tilt, roll, width: 0, lift: 0, reach: 0 };
}
