import { restingCup } from "./flat-sip.ts";
import { dinnerFork } from "./flat-fork.ts";
import { type Box3, Euler, type Object3D, Matrix4, Vector3, type Mesh, type RawShaderMaterial } from "three";
import { smooth } from "../../core/index.ts";
import type { RestTag, Triple } from "../layout/index.ts";
import type { TrafficItem } from "./scene-input.ts";
import type { HandProp, PropFrame } from "./flat-fingers.ts";
import type { Lounge } from "./flat-sit.ts";
import { phoneFrame } from "./flat-phone.ts";
import { Pieces } from "./flat-utensils.ts";

interface HeldAction { prop: HandProp; hold?: PropFrame["hold"] }
const reading = { prop: "phone", hold: "reading" } as const;
const actions = new Map<string, HeldAction>([
  ["read", { prop: "book" }], ["game", { prop: "controller" }], ["tinker", { prop: "lamp" }],
  ["eat", { prop: "fork" }], ["call", { prop: "phone", hold: "calling" }],
  ["scroll", reading], ["meme", reading], ["read on the phone", reading], ["scroll on the phone", reading],
  ["write messages on the phone", { prop: "phone", hold: "texting" }],
]);

export function handAction(act?: string, kind?: RestTag["kind"]): HeldAction | undefined {
  // Someone can sit at a table without eating there.
  if (act === "sit") return undefined;
  return (act ? actions.get(act) : undefined) ?? (kind === "desk" ? { prop: "laptop" } : kind === "table" ? { prop: "fork" } : undefined);
}

export function handProp(rest: RestTag | undefined): HandProp | undefined {
  return handAction(rest?.act, rest?.kind)?.prop;
}

// Only props resting on the surface claim a place. A held utensil can touch the food.
const onTable = {
  laptop: { x: 0, y: .75, z: .385, tilt: 0, width: .067, lift: .049, reach: -.025 },
  lamp: { x: 0, y: .75, z: .36, tilt: 0, width: .057, lift: .16, reach: -.025 },
};

// The outside hand keeps the book while the other returns to the lap.
// A reader picks it up and puts it down along the same path.
export function bookFrame(book: PropFrame, side: number, seconds: number): PropFrame {
  const away = 1 - smooth(.45, 1.95, seconds);
  const outside = smooth(.08, .45, seconds), inside = smooth(1.95, 2.45, seconds);
  return { ...book, x: side * .35 * Math.sin(away * Math.PI / 2),
    y: book.y + (.577 - book.y) * away + .078 * Math.sin(Math.PI * away),
    z: book.z + (.036 - book.z) * away, tilt: book.tilt * (1 - away), yaw: -side * away * 2.25,
    bookGrip: side > 0 ? [inside, outside] : [outside, inside] };
}

export function propFrame(prop: HandProp, seconds: number, seat: number, lounge?: Lounge): PropFrame {
  const pulse = Math.sin(seconds * 2.4);
  switch (prop) {
    case "laptop": case "lamp": return { ...onTable[prop] };
    case "book": return { x: 0, y: seat + .36 + .008 * pulse, z: .312, tilt: -.63, width: .123, lift: .007, reach: -.011 };
    case "phone": return phoneFrame(false, seconds, "reading", seat, lounge);
    case "controller": {
      return { ...(lounge ? { x: -.0327 * lounge.inner, y: seat + .2366, z: .5417, tilt: -.35 + .05 * pulse * (1 - (lounge.away ?? 0)), yaw: .1 * lounge.inner, roll: -.07 - .0175 * lounge.inner } : { x: 0, y: seat + .263, z: .294, tilt: -.37 + .094 * pulse }), width: .0616, lift: .012, reach: -.0135,
      grasp: { fingers: [-.09, -.48, .87], palm: [.99, 0, .1], close: { fingers: [[.05, .84], [.32, .58], [.72, .55], [1.25, 1.14]], thumb: { root: [.09, -.75, -.25], bend: [.14, .4] } } } };
    }
    case "cup": return restingCup(false);
    case "fork": return { x: .114, y: .87 + .033 * pulse, z: .294, tilt: .32 + .14 * pulse, width: 0, lift: .003, reach: -.035 };
  }
}

export function makeProp(prop: HandProp): Pieces {
  const p = new Pieces(), dark = 0x242c38, steel = 0x939ba1, brass = 0xb47c42, paper = 0xf6e6c6;
  switch (prop) {
    case "cup": {
      const glaze = 0x5b7a8c;
      p.vessel(glaze, 0, 0, [[.001, -.0475], [.036, -.0475], [.04, -.0425], [.04, .0455],
        [.039, .0475], [.036, .0475], [.036, -.0405], [.001, -.0405]], 1, 1);
      p.ring(0xa8c6ce, 0, .0455, 0, .038, .0016);
      p.cylinder(0x563622, 0, .0085, 0, .036, .036, .001);
      const arc = [[.037, .026], [.061, .022], [.070, .011], [.07, -.009], [.064, -.021], [.037, -.024]] as const;
      p.wire(glaze, arc.map(([d, y]) => [d * Math.cos(Math.PI / 6), y, -d / 2]), .0048);
      break;
    }
    case "book":
      for (const side of [-1, 1]) {
        p.box(0x913933, .066 * side, -.011, 0, .134, .005, .192, side * .08);
        p.box(paper, .065 * side, 0, 0, .126, .017, .184, side * .08);
        for (let i = 0; i < 10; i++) p.box(0x998474, .065 * side, .009, .063 - i * .013, i === 9 ? .066 : .096, .001, .002, side * .08);
      }
      break;
    case "phone":
      p.box(dark, 0, 0, 0, .076, .01, .15);
      p.box(0x759cb2, 0, .005, 0, .067, .0004, .132);
      for (let i = 0; i < 4; i++) p.box(i % 2 ? 0xbee3d2 : paper, (i % 2 - .5) * .014, .0052, .041 - .027 * i, .044, .0002, .016);
      p.round(0x111823, -.024, -.005, .055, .009, .00065, .009);
      break;
    case "controller":
      p.smooth(dark, 0, 0, .01, .07, .0185, .034);
      for (const side of [-1, 1]) {
        p.smooth(dark, .046 * side, .001, .012, .032, .0185, .034);
        p.smooth(dark, .058 * side, -.008, -.026, .0185, .0185, .053, -.26 * side); // the handle
        p.smooth(0x1a202a, .047 * side, -.004, .042, .018, .012, .012);
        p.cylinder(0x1a202a, .027 * side, .02, -.012, .0055, .0075, .012);
        p.cylinder(steel, .027 * side, .0275, -.012, .0088, .0075, .004);
        p.cylinder(dark, .027 * side, .0297, -.012, .0062, .0072, .0008);
      }
      for (let i = 0; i < 4; i++) p.cylinder([0xc35542, 0xd5a95b, 0x73a87c, 0x6995ba][i]!,
        .05 + .0105 * Math.sin(i * 1.57), .0185, .016 + .0105 * Math.cos(i * 1.57), .0043, .0043, .005);
      p.box(steel, -.05, .019, .016, .022, .003, .007);
      p.box(steel, -.05, .019, .016, .007, .003, .022);
      break;
    case "laptop":
      p.box(steel, 0, .008, 0, .324, .016, .222);
      for (let i = 0; i < 5; i++) p.box(dark, 0, .017, .055 - .02 * i, .282, .003, .016);
      p.box(0x75797c, 0, .016, -.072, .096, .002, .051);
      p.box(dark, 0, .116, .106, .321, .212, .012);
      p.box(0x789bac, 0, .12, .099, .302, .182, .002);
      p.box(0xdce5df, -.049, .123, .097, .157, .14, .001);
      break;
    case "lamp":
      p.cylinder(dark, 0, .013, 0, .079, .081, .026);
      p.cylinder(brass, 0, .087, .016, .009, .009, .145);
      p.cylinder(0x3b675f, 0, .179, 0, .043, .088, .086);
      p.ring(brass, 0, .136, 0, .087, .003);
      p.round(paper, 0, .142, 0, .029, .042, .029);
      break;
    case "fork":
      p.add(dinnerFork(), steel, 0, 0, 0);
  }
  return p;
}

/** From metres around a person (+x to the right hand, y from the floor, +z forward) to the world. */
export function bodyFrame(item: Pick<TrafficItem, "at" | "turn">, unit: number, floor: number): Matrix4 {
  const [c, s] = item.turn;
  return new Matrix4().set(-s!, 0, c!, item.at[0]!, 0, 1, 0, floor, c!, 0, s!, item.at[2]!, 0, 0, 0, 1).scale(new Vector3(unit, unit, unit));
}

/** From the thing's own frame to metres around the person. */
export const propMatrix = ({ x, y, z, tilt, yaw = 0, roll = 0 }: PropFrame): Matrix4 =>
  new Matrix4().makeRotationFromEuler(new Euler(tilt, -yaw, roll, "YXZ")).setPosition(x, y, z);

export function placeProp(mesh: Mesh, item: TrafficItem | Pick<TrafficItem, "at" | "turn">, unit: number, floor: number, frame: PropFrame): void {
  mesh.matrixWorld.copy(bodyFrame(item, unit, floor)).multiply(propMatrix(frame));
}

/** Where a hand holds a thing: the wrist, a point ahead of it along the hand and where the palm looks, in the body's own
 *  frame (+x to its left) and its own metres, `unit` to one of the room. `side`: 1 the left hand, -1 the right. */
export function handOn(prop: HandProp, frame: PropFrame, seconds: number, side: 1 | -1, unit: number, floor: number): { wrist: Vector3; tip: Vector3; palm?: Vector3 } {
  const { width, lift, reach, grasp } = frame, matrix = propMatrix(frame), keys = prop === "laptop", tap = keys ? .004 * Math.sin(seconds * 8 + side) : 0;
  const contact = new Vector3(-side * width, lift, reach).applyMatrix4(matrix).multiply(mirror);
  contact.y += tap;
  contact.multiplyScalar(unit).y += floor;
  if (!grasp) {
    const axis = new Vector3(-side * (keys ? .25 : .4), keys ? -.34 : .05, 1).normalize(), wrist = contact.addScaledVector(axis, keys ? -.119 : -.091);
    return { wrist, tip: wrist.clone().add(axis) };
  }
  const own = ([inward, off, along]: Triple): Vector3 => new Vector3(side * inward, off, along).transformDirection(matrix).multiply(mirror);
  const fingers = own(grasp.fingers), palm = own(grasp.palm);
  // The middle of the palm touches: 75 mm from the wrist, 17 mm under the bones.
  const wrist = contact.addScaledVector(fingers, -.075).addScaledVector(palm, -.017);
  return { wrist, tip: wrist.clone().add(fingers), palm };
}
const mirror = new Vector3(-1, 1, 1);

const bounds = new WeakMap<Object3D, Box3>();
export const propBounds = (object: Object3D) => bounds.get(object);

// Measure the bedding under the cover of an open book. A wash or a sleeper
// can change the support while the book stays in the same corner.
export function bookSupport(book: Mesh, pad: Mesh, sheet?: Mesh): number {
  const local = book.matrixWorld.clone().invert(), p = new Vector3();
  let top = -Infinity;
  for (const cloth of [pad, sheet]) {
    if (!cloth) continue;
    const points = cloth.geometry.getAttribute("position");
    const transform = local.clone().multiply(cloth.matrixWorld);
    for (let i = 0; i < points.count; i++) {
      p.fromBufferAttribute(points, i).applyMatrix4(transform);
      if (Math.abs(p.x) < .133 && Math.abs(p.z) < .096) top = Math.max(top, p.y);
    }
  }
  const m = book.matrixWorld.elements;
  return m[13]! + (Number.isFinite(top) ? (top + .019) * m[5]! : 0);
}

export class HeldProps {
  private meshes = new Map<HandProp, Mesh>();
  get(prop: HandProp, material: RawShaderMaterial) {
    let mesh = this.meshes.get(prop);
    if (!mesh) {
      mesh = makeProp(prop).mesh(material);
      if (prop in onTable) {
        mesh.geometry.computeBoundingBox();
        bounds.set(mesh, mesh.geometry.boundingBox!);
      }
      this.meshes.set(prop, mesh);
    }
    mesh.material = material;
    return mesh;
  }
  dispose(): void {
    for (const mesh of this.meshes.values()) mesh.geometry.dispose();
    this.meshes.clear();
  }
}
