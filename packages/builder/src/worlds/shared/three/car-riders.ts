// The people in a street car with a cabin: where each sits, leans, holds on and puts the feet, as the targets a
// character's rig takes (person-glb-rig.ts). A driver holds the wheel at a quarter to three, a passenger's hands lie in
// the lap. Metres in the car's own frame: x to its left, y up, z ahead.
import { partFrame, type LimbTargets, type RigTargets, type Triple } from "../layout/index.ts";
import type { StreetCarId } from "./street-car-catalog.ts";

interface Cabin {
  /** The hips over the front seats (left one) and over the bench, and how far their backs lean (radians). */
  readonly front: Triple; readonly rear?: Triple; readonly lean: readonly [front: number, rear: number];
  /** The steering wheel: its middle, the radius of its rim and how far its top tips ahead; the soles' floor and the pedals. */
  readonly wheel: Triple; readonly rim: number; readonly tip: number; readonly floor: number; readonly pedals: number;
}
export const CAR_CABINS: Partial<Record<StreetCarId, Cabin>> = {
  "hatch-compact-b": { front: [.36, .605, -.165], rear: [.325, .600, -.965], lean: [.35, .42], wheel: [.36, .922, .268], rim: .183, tip: .42, floor: .24, pedals: .68 },
  "estate-mid": { front: [.393, .628, .06], rear: [.338, .642, -.892], lean: [.35, .367], wheel: [.393, .958, .509], rim: .181, tip: .384, floor: .249, pedals: .904 },
  "suv-compact-a": { front: [.408, .764, .043], rear: [.342, .774, -.93], lean: [.35, .401], wheel: [.408, 1.095, .464], rim: .181, tip: .384, floor: .345, pedals: .859 },
  "estate-compact": { front: [.353, .603, .035], rear: [.313, .604, -.866], lean: [.35, .401], wheel: [.353, .919, .461], rim: .181, tip: .384, floor: .263, pedals: .856 },
  "suv-compact-b": { front: [.397, .744, .149], rear: [.326, .768, -.876], lean: [.35, .384], wheel: [.397, 1.084, .571], rim: .181, tip: .384, floor: .341, pedals: .966 },
  "hatch-compact-a": { front: [.343, .584, -.081], rear: [.304, .59, -.904], lean: [.35, .384], wheel: [.343, .929, .347], rim: .181, tip: .384, floor: .249, pedals: .742 },
  "hatch-city": { front: [.336, .637, -.184], lean: [.35, .0], wheel: [.336, .976, .219], rim: .181, tip: .384, floor: .257, pedals: .614 },
  "van-delivery-a": { front: [.444, 1.037, 1.039], lean: [.35, .0], wheel: [.444, 1.329, 1.404], rim: .181, tip: .384, floor: .507, pedals: 1.799 },
  "saloon-mid": { front: [.397, .603, .057], rear: [.34, .621, -.897], lean: [.35, .367], wheel: [.397, .946, .481], rim: .181, tip: .384, floor: .248, pedals: .876 },
  "box-city": { front: [.319, .706, .1], rear: [.296, .74, -.781], lean: [.35, .332], wheel: [.319, 1.033, .409], rim: .181, tip: .384, floor: .253, pedals: .804 },
  "hatch-classic": { front: [.344, .569, -.023], rear: [.305, .577, -.828], lean: [.35, .384], wheel: [.344, .885, .39], rim: .181, tip: .384, floor: .228, pedals: .785 },
  "suv-large": { front: [.445, .844, .171], rear: [.382, .859, -.882], lean: [.35, .384], wheel: [.445, 1.188, .587], rim: .181, tip: .384, floor: .433, pedals: .982 },
  "pickup-crew": { front: [.444, .869, .48], rear: [.367, .871, -.528], lean: [.35, .314], wheel: [.444, 1.207, .898], rim: .181, tip: .384, floor: .432, pedals: 1.293 },
};
export type CarSpot = "driver" | "passenger" | "rear-left" | "rear-right";

// The car's frame to a look's: ahead (z) is its +X, its right is the car's -x.
const look = ([x, y, z]: Triple): Triple => [z, y, -x];
const add = (a: Triple, b: Triple): Triple => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];

/** What a rider's body does on `spot`; `right` for a car with its wheel on the right, `turn` how far the wheel is turned,
 * `thrown` how far a blow throws the chest out of the seat: ahead and to the car's left (m). */
export function carRider(id: StreetCarId, spot: CarSpot, right = false, turn = 0, [ahead, aside]: readonly [number, number] = [0, 0]): RigTargets | null {
  const cabin = CAR_CABINS[id];
  if (!cabin) return null;
  const drives = spot === "driver", rear = spot.startsWith("rear"), left = spot === "rear-left" || drives !== right && !rear;
  const seat = rear ? cabin.rear : cabin.front;
  if (!seat) return null;
  const x = (left ? 1 : -1) * seat[0], lean = cabin.lean[rear ? 1 : 0];
  // The lap belt holds the hips; the chest bends over it and the head goes farthest.
  const hips: Triple = [x + aside * .2, seat[1], seat[2] + Math.max(-.02, ahead * .25)], bow = lean - ahead * 1.7, tip = aside * 1.7;
  const back = (a: number, side = 0): ReturnType<typeof partFrame> => partFrame(look([Math.sin(side), Math.cos(a), -Math.sin(a)]), look([-1, Math.sin(side), 0]));
  const shoulders = add(hips, [Math.sin(tip) * .47, Math.cos(bow) * .47, -Math.sin(bow) * .47]), wheelX = right ? -cabin.wheel[0] : cabin.wheel[0];
  const limb = (root: Triple, middle: Triple, end: Triple, tip: Triple): LimbTargets => ({ root: look(root), middle: look(middle), end: look(end), tip: look(tip) });
  const rim = (side: 1 | -1): number => turn + (side > 0 ? Math.PI - .12 : .12);
  const palm = (side: 1 | -1): Triple => look([Math.cos(rim(side)), -Math.sin(rim(side)) * Math.cos(cabin.tip), -Math.sin(rim(side)) * Math.sin(cabin.tip)]);
  const arm = (side: 1 | -1): LimbTargets => {
    const root = add(shoulders, [side * .17, 0, 0]);
    if (drives) {
      // Each hand lies beside the rim, its palm to the middle, and the fingers close over the front of it.
      const angle = rim(side), out = -Math.cos(angle), up = Math.sin(angle);
      const at = (r: number, toward: number): Triple => [wheelX + out * r, cabin.wheel[1] + up * r * Math.cos(cabin.tip) + toward * Math.sin(cabin.tip), cabin.wheel[2] + up * r * Math.sin(cabin.tip) - toward * Math.cos(cabin.tip)];
      return limb(root, add(root, [side * .12, -.26, .14]), at(cabin.rim + .032, .078), at(cabin.rim + .032, -.03));
    }
    const lap: Triple = [x + side * .085, hips[1] + .115, hips[2] + .24];
    return limb(root, add(root, [side * .09, -.27, .02]), lap, add(lap, [-side * .04, -.03, .09]));
  };
  const leg = (side: 1 | -1): LimbTargets => {
    const root = add(hips, [side * .09, 0, 0]);
    const heel = rear ? hips[2] + .43 : drives ? cabin.pedals - .20 : cabin.pedals - .17;
    const foot: Triple = [x + side * (drives ? side > 0 ? .17 : .06 : .10), cabin.floor + .104, heel];
    const tip = add(foot, rear ? [side * .02, -.045, .12] : [0, .015, .12]);
    return limb(root, add(hips, [side * .15, .25, .30]), foot, tip);
  };
  return {
    ...(drives && { palms: [palm(1), palm(-1)] }),
    kind: "standing", pelvis: look(hips), pelvisFrame: back(lean + .12 - ahead * .4), chestFrame: back(bow - .06, tip), headFrame: back(.02 - ahead * 3.2, tip * 1.5),
    arms: [arm(1), arm(-1)], legs: [leg(1), leg(-1)], held: [true, true], ...(drives && { grip: "wheel" as const }),
  };
}
