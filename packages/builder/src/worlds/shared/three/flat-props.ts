import { Matrix4, type Mesh, type RawShaderMaterial } from "three";
import type { RestTag } from "../layout/index.ts";
import type { TrafficItem } from "./scene-input.ts";
import { Pieces } from "./flat-utensils.ts";

export type HandProp = "book" | "phone" | "controller" | "laptop" | "lamp" | "fork";

export function handProp(rest: RestTag | undefined, held?: readonly boolean[]): HandProp | undefined {
  if (rest?.act === "read") return "book";
  if (rest?.act === "game") return "controller";
  if (rest?.act === "scroll" || rest?.act === "call" || rest?.act === "meme") return "phone";
  if (rest?.act === "tinker") return "lamp";
  if (rest?.kind === "desk") return "laptop";
  if (rest?.kind === "table" && held?.[1]) return "fork";
}

// In metres, +x towards the right hand, +z forward. The same transform places
// the prop and both hand contacts, including the small movements in the wrists.
export function propFrame(prop: HandProp, seconds: number, seat: number) {
  const pulse = Math.sin(seconds * 2.4);
  switch (prop) {
    case "laptop": return { x: 0, y: .75, z: .318, tilt: 0, width: .067, lift: .049, reach: -.025 };
    case "lamp": return { x: 0, y: .75, z: .321, tilt: 0, width: .057, lift: .16, reach: -.025 };
    case "book": return { x: 0, y: seat + .36 + .008 * pulse, z: .312, tilt: -.63, width: .123, lift: .007, reach: -.011 };
    case "phone": return { x: .026, y: seat + .365, z: .282, tilt: -1.03 + .055 * pulse, width: .039, lift: .005, reach: -.012 };
    case "controller": return { x: 0, y: seat + .263, z: .294, tilt: -.37 + .094 * pulse, width: .07, lift: .003, reach: -.011 };
    case "fork": return { x: .114, y: .87 + .033 * pulse, z: .294, tilt: .32 + .14 * pulse, width: 0, lift: .003, reach: -.035 };
  }
}

export function makeProp(prop: HandProp): Pieces {
  const p = new Pieces(), dark = 0x242c38, steel = 0x939ba1, brass = 0xb47c42, paper = 0xf6e6c6;
  switch (prop) {
    case "book":
      for (const side of [-1, 1]) {
        p.box(0x913933, .066 * side, -.011, 0, .134, .005, .192, side * .08);
        p.box(paper, .065 * side, 0, 0, .126, .017, .184, side * .08);
        for (let i = 0; i < 10; i++) p.box(0x998474, .065 * side, .009, .063 - i * .013, i === 9 ? .066 : .096, .001, .002, side * .08);
      }
      break;
    case "phone":
      p.box(dark, 0, 0, 0, .076, .012, .15);
      p.box(0x759cb2, 0, .006, 0, .067, .002, .132);
      for (let i = 0; i < 4; i++) p.box(i % 2 ? 0xbee3d2 : paper, (i % 2 - .5) * .014, .007, .041 - .027 * i, .044, .001, .016);
      p.round(0x111823, -.024, -.006, .055, .009, .003, .009);
      break;
    case "controller":
      p.round(dark, 0, 0, .006, .093, .023, .044);
      for (const side of [-1, 1]) {
        p.round(dark, .066 * side, -.008, -.019, .026, .027, .054, side * .22);
        p.cylinder(steel, .036 * side, .024, 0, .014, .012, .013);
      }
      for (let i = 0; i < 4; i++) p.cylinder([0xc35542, 0xd5a95b, 0x73a87c, 0x6995ba][i]!,
        .062 + .011 * Math.sin(i * 1.57), .018, .014 + .011 * Math.cos(i * 1.57), .005, .005, .006);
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
      p.box(steel, 0, 0, 0, .012, .005, .155);
      p.box(steel, 0, 0, .075, .027, .005, .015);
      for (const x of [-.012, -.004, .004, .012]) p.box(steel, x, 0, .092, .003, .004, .027);
  }
  return p;
}

export function placeProp(mesh: Mesh, item: TrafficItem, unit: number, floor: number, frame: ReturnType<typeof propFrame>): void {
  const [c, s] = item.turn, { x, y, z, tilt } = frame;
  mesh.matrixWorld.set(-s!, 0, c!, item.at[0]!, 0, 1, 0, floor, c!, 0, s!, item.at[2]!, 0, 0, 0, 1);
  mesh.matrixWorld.multiply(new Matrix4().makeScale(unit, unit, unit))
    .multiply(new Matrix4().makeRotationX(tilt).setPosition(x, y, z));
}

export class HeldProps {
  private meshes = new Map<HandProp, Mesh>();
  get(prop: HandProp, material: RawShaderMaterial) {
    let mesh = this.meshes.get(prop);
    if (!mesh) this.meshes.set(prop, mesh = makeProp(prop).mesh(material));
    mesh.material = material;
    return mesh;
  }
  dispose(): void {
    for (const mesh of this.meshes.values()) mesh.geometry.dispose();
    this.meshes.clear();
  }
}
