import { vegetable } from "./flat-bites.ts";
// One immutable mesh per movable object. Never build or upload the component shapes during motion.
import { BoxGeometry, BufferAttribute, BufferGeometry, CylinderGeometry, Matrix3, Matrix4, Mesh, Vector2, Vector3,
  type Object3D, type RawShaderMaterial } from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { TorusGeometry } from "three/src/geometries/TorusGeometry.js";
import { SphereGeometry } from "three/src/geometries/SphereGeometry.js";
import { LatheGeometry } from "three/src/geometries/LatheGeometry.js";
import { TubeGeometry } from "three/src/geometries/TubeGeometry.js";
import { CatmullRomCurve3 } from "three/src/extras/curves/CatmullRomCurve3.js";
import type { PlacedFixture } from "../layout/index.ts";
import { carrotHeight, carrotRadius, rotation, worktop, type Placement, type Utensil } from "./flat-hands.ts";

const china = 0xf3eddd, steel = 0xb8c6ce, iron = 0x383c3b, olive = 0x6a7645;
const night = 0x233541, blue = 0x598697;
export class Pieces {
  private xyz: number[] = [];
  private rgb: number[] = [];
  private normals: number[] = [];
  private indices: number[] = [];
  add(g: BufferGeometry, tint: number, x: number, y: number, z: number, tilt = 0, roll = 0) {
    g.rotateX(tilt).rotateZ(roll).translate(x, y, z);
    const start = this.xyz.length / 3;
    this.xyz.push(...g.getAttribute("position").array);
    this.normals.push(...g.getAttribute("normal").array);
    for (let i = 0; i < g.getAttribute("position").count; i++) this.rgb.push(tint >> 16, (tint >> 8) & 255, tint & 255);
    if (g.index) for (const index of g.index.array) this.indices.push(start + index);
    else for (let i = 0; i < g.getAttribute("position").count; i++) this.indices.push(start + i);
    g.dispose();
  }
  box(tint: number, x: number, y: number, z: number, w: number, h: number, d: number, roll = 0) {
    this.add(new BoxGeometry(w, h, d), tint, x, y, z, 0, roll);
  }
  eased(tint: number, x: number, y: number, z: number, w: number, h: number, d: number, radius: number) {
    this.add(new RoundedBoxGeometry(w, h, d, 1, radius), tint, x, y, z);
  }
  round(tint: number, x: number, y: number, z: number, r: number, h: number, d: number, roll = 0) {
    this.add(new SphereGeometry(1, 12, 8).scale(r, h, d), tint, x, y, z, 0, roll);
  }
  /** A rounder one for things held close to the eyes, turned about the upright. */
  smooth(tint: number, x: number, y: number, z: number, r: number, h: number, d: number, yaw = 0) {
    this.add(new SphereGeometry(1, 28, 18).scale(r, h, d).rotateY(yaw), tint, x, y, z);
  }
  cylinder(tint: number, x: number, y: number, z: number, top: number, foot: number, h: number, tilt = 0, roll = 0) {
    this.add(new CylinderGeometry(top, foot, h, 22), tint, x, y, z, tilt, roll);
  }
  ring(tint: number, x: number, y: number, z: number, r: number, radius: number, tilt = Math.PI / 2) {
    this.add(new TorusGeometry(r, radius, 6, 28), tint, x, y, z, tilt);
  }
  /** One smooth bent wire through these places. */
  wire(tint: number, way: readonly (readonly number[])[], radius: number) {
    this.add(new TubeGeometry(new CatmullRomCurve3(way.map(([x, y, z]) => new Vector3(x, y, z))), 8 * way.length, radius, 8), tint, 0, 0, 0);
  }
  vessel(tint: number, x: number, z: number, curve: number[][], width: number, depth: number, recess = 0) {
    const shape = new LatheGeometry(curve.map(([r, h]) => new Vector2(r, h)), 48);
    const start = this.rgb.length;
    this.add(shape.scale(width, 1, depth), tint, x, 0, z);
    if (recess) for (let i = start; i < this.rgb.length; i += 3) {
      const row = curve[((i - start) / 3) % curve.length]!;
      const light = 1 - recess * Math.max(0, -row[1]!);
      for (let k = i; k < i + 3; k++) this.rgb[k] = this.rgb[k]! * light;
    }
  }
  tint(i: number, r: number, g: number, b: number): void {
    this.rgb[i * 3] = r; this.rgb[i * 3 + 1] = g; this.rgb[i * 3 + 2] = b;
  }
  get vertices() { return this.xyz.length / 3; }
  get count(): number { return this.indices.length; }

  // Pack fixed groups into one indexed draw. Each group can keep its own placement frame.
  append(part: Pieces, matrix: Matrix4): void {
    const start = this.xyz.length / 3, v = new Vector3(), normal = new Matrix3().getNormalMatrix(matrix);
    for (let i = 0; i < part.xyz.length; i += 3) {
      v.fromArray(part.xyz, i).applyMatrix4(matrix);
      this.xyz.push(v.x, v.y, v.z);
      v.fromArray(part.normals, i).applyNormalMatrix(normal);
      this.normals.push(v.x, v.y, v.z);
      this.rgb.push(part.rgb[i]!, part.rgb[i + 1]!, part.rgb[i + 2]!);
    }
    for (const index of part.indices) this.indices.push(start + index);
  }

  mesh(material: RawShaderMaterial): Mesh {
    const g = new BufferGeometry();
    g.setIndex(this.indices);
    g.setAttribute("position", new BufferAttribute(new Float32Array(this.xyz), 3));
    g.setAttribute("normal", new BufferAttribute(new Float32Array(this.normals), 3));
    g.setAttribute("color", new BufferAttribute(new Uint8Array(this.rgb), 3, true));
    const mesh = new Mesh(g, material);
    mesh.matrixAutoUpdate = mesh.matrixWorldAutoUpdate = mesh.frustumCulled = false;
    return mesh;
  }
}

export function food(p: Pieces, height: number, radius: number, x = 0, z = 0, count = 21, reverse = false, size = .012) {
  for (let j = 0; j < count; j++) {
    const i = reverse ? count - 1 - j : j;
    const point = vegetable(i, radius, count), tint = [0xba4627, olive, 0xe9a03c, 0xf2da9e][i % 4]!;
    p.round(tint, x + point.x, height, z + point.z, 1.5 * size, size, size, i);
  }
}

export function utensil(name: Utensil): Pieces {
  const p = new Pieces();
  switch (name) {
    case "knife":
      p.cylinder(iron, 0, 0, 0, .0092, .0092, .104, Math.PI / 2);
      p.box(steel, 0, -.015, -.115, .003, .039, .133);
      p.box(0xeff4f4, 0, -.033, -.115, .0033, .003, .133);
      break;
    case "board":
      p.box(0xb5804c, 0, .008, 0, .225, .016, .205);
      for (let i = 0; i < 6; i++) p.box(0xc9945d, i * .039 - .1, .016, 0, .014, .001, .2);
      p.cylinder(0xf28441, -.037, carrotHeight, 0, carrotRadius, carrotRadius, .111, 0, Math.PI / 2);
      for (let i = 0; i < 4; i++) p.cylinder(0xf28441, .049 + .016 * i, carrotHeight, .01 * Math.sin(i), carrotRadius, carrotRadius, .009, 0, Math.PI / 2);
      break;
    case "pan":
      p.cylinder(iron, 0, .025, 0, .122, .103, .05);
      p.cylinder(0x4e473a, 0, .051, 0, .12, .12, .002);
      p.ring(steel, 0, .053, 0, .121, .003);
      p.cylinder(iron, 0, .056, .186, .012, .012, .15, Math.PI / 2, 0);
      p.cylinder(steel, 0, .043, .111, .009, .009, .045, 1.04);
      food(p, .061, .096);
      break;
    case "spoon":
      p.cylinder(0xb8874e, 0, -.031, 0, .0071, .0071, .216);
      p.round(0xb8874e, 0, -.135, 0, .019, .028, .008);
      break;
    case "plate": case "dish":
      p.cylinder(china, 0, .008, 0, .102, .076, .016);
      p.ring(china, 0, .017, 0, .102, .004);
      p.ring(blue, 0, .018, 0, .091, .0016);
      break;
    case "serving":
      food(p, .01, .072);
      break;
    case "sponge":
      p.box(0xf0cd69, 0, 0, 0, .059, .023, .039);
      p.box(olive, 0, -.013, 0, .059, .005, .039);
      break;
    case "soap":
      p.cylinder(0x67998c, 0, .035, 0, .022, .025, .07);
      p.cylinder(china, 0, .038, 0, .024, .025, .034);
      break;
    case "pump":
      p.cylinder(steel, 0, .083, 0, .008, .01, .026);
      p.box(night, .018, .098, 0, .054, .007, .01);
      break;
    case "towel":
      for (let i = -6; i <= 6; i++) {
        const z = i * .009, x = .002 * Math.sin(i * 1.2), h = .217 + .006 * Math.cos(i * .6);
        p.box(0x648f94, x, .01 - h / 2, z, .02, h, .01);
        p.box(china, x + .01, .04 - h, z, .002, .007, .01);
      }
      break;
  }
  return p;
}

export class Tools {
  private readonly models = new Map<Utensil, Mesh>();
  private readonly material: RawShaderMaterial;
  private wood?: RawShaderMaterial;
  constructor(material: RawShaderMaterial) { this.material = material; }
  show(list: Object3D[], f: PlacedFixture, items: readonly Placement[]): void {
    const { point, unit, c, s } = worktop(f);
    for (const part of items) {
      const { name, at, tilt, roll, yaw } = part;
      let m = this.models.get(name);
      if (!m) {
        if (name === "board" && !this.wood) {
          this.wood = this.material.clone();
          this.wood.uniforms = this.material.uniforms;
          this.wood.defines = { ...this.material.defines, ROOM_WOOD: 1 };
        }
        this.models.set(name, m = utensil(name).mesh(name === "board" ? this.wood! : this.material));
      }
      const [x, y, z] = point(at);
      m.matrixWorld.set(-s * unit, 0, -c * unit, x, 0, unit, 0, y, c * unit, 0, -s * unit, z, 0, 0, 0, 1);
      if (tilt || roll || yaw) m.matrixWorld.multiply(new Matrix4().makeRotationFromQuaternion(rotation(part)));
      list.push(m);
    }
  }
  dispose(): void { for (const mesh of this.models.values()) mesh.geometry.dispose(); this.models.clear(); this.wood?.dispose(); }
}
