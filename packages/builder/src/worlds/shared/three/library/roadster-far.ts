// The roadster from forty metres on, and a smaller one from eighty: frame, wheels and cranks in one light mesh, so a street
// full of riders is one draw.
// Metres of the file of the full one (roadster.ts), whose sizes it takes with the same fit.
import { Vector3 } from "three";
import { MODEL_PER_METRE as scale } from "../../layout/index.ts";
import { cityMesh, type CityMesh } from "../city-mesh.ts";

type Point = readonly [x: number, y: number, z?: number];
type Ink = (y: number, up: number) => readonly [number, number, number];
const flat = (r: number, g: number, b: number): Ink => () => [r, g, b];
const enamel: Ink = (y) => [-(1 + .18 * Math.max(0, 1 - y / .4)), 0, 0];
const nickel: Ink = (_, up) => { const v = .235 + .117 * up; return [v, v * 1.01, -5 - v * 1.015]; };
const rubber = flat(.048, .048, .047), canvas = flat(.074, .073, .069), leather = flat(.061, .057, .055);
const glass = flat(1, .934, -1.72), ruby = flat(.86, .06, -3.04), reflector = flat(.86, .06, .04), white = flat(.84, .84, .8), wood = flat(.55, .385, .22);

const TYRE = .355, RIM = .318, HALF = .021, SIDES = 12, HUB = .579;

class Light {
  readonly mesh: CityMesh = cityMesh();
  private readonly normals: number[] = [];
  private readonly fit: (p: Vector3) => void;
  private reach = 0;
  constructor(fit: (p: Vector3) => void) { this.fit = fit; }

  corner(p: Vector3, n: Vector3, ink: Ink): void {
    const at = p.clone();
    this.fit(at);
    at.multiplyScalar(scale);
    this.reach = Math.max(this.reach, at.lengthSq());
    this.mesh.vertices.push(at.x, at.y, at.z, ...ink(p.y, n.y));
    this.normals.push(n.x, n.y, n.z);
  }

  /** A face lit from the side `n`, or as the plane it lies in. */
  face(corners: readonly Vector3[], ink: Ink, n?: Vector3): void {
    n ??= new Vector3().crossVectors(corners[1]!.clone().sub(corners[0]!), corners[2]!.clone().sub(corners[0]!)).normalize();
    for (let i = 2; i < corners.length; i++) for (const c of [0, i - 1, i]) this.corner(corners[c]!, n, ink);
  }

  /** A tube of three sides, lit round. */
  tube(a: Point, b: Point, wide: number, ink: Ink): void {
    const from = new Vector3(a[0], a[1], a[2] ?? 0), to = new Vector3(b[0], b[1], b[2] ?? 0), along = to.clone().sub(from).normalize();
    const side = new Vector3(0, 0, 1).addScaledVector(along, -along.z).normalize(), up = new Vector3().crossVectors(along, side);
    const out = [0, 1, 2, 0].map((k) => up.clone().multiplyScalar(Math.cos(k * Math.PI * 2 / 3)).addScaledVector(side, Math.sin(k * Math.PI * 2 / 3)));
    for (let k = 0; k < 3; k++) {
      const ring = [from, to].map((p) => [k, k + 1].map((i) => p.clone().addScaledVector(out[i]!, wide * .58)));
      for (const [end, i] of [[0, 0], [1, 0], [1, 1], [0, 0], [1, 1], [0, 1]] as const) this.corner(ring[end]![i]!, out[k + i]!, ink);
    }
  }

  /** A shape cut from a sheet, this thick across the bike. */
  plate(shape: readonly Point[], z0: number, z1: number, ink: Ink, rim = true): void {
    const [near, far] = [z1, z0].map((z) => shape.map(([x, y]) => new Vector3(x, y, z)));
    this.face(near!, ink, new Vector3(0, 0, 1));
    this.face(far!, ink, new Vector3(0, 0, -1));
    if (rim) for (let i = 0; i < shape.length; i++) {
      const j = (i + 1) % shape.length;
      this.face([near![i]!, far![i]!, far![j]!, near![j]!], ink);
    }
  }

  box(x0: number, x1: number, y0: number, y1: number, half: number, ink: Ink): void { this.plate([[x0, y0], [x1, y0], [x1, y1], [x0, y1]], -half, half, ink); }

  /** A strip bent round a wheel, from one angle to another. */
  guard(x: number, from: number, to: number, steps: number): void {
    const at = (k: number, z: number): Vector3 => { const a = from + (to - from) * k / steps; return new Vector3(x + .378 * Math.cos(a), TYRE + .378 * Math.sin(a), z); };
    for (let k = 0; k < steps; k++) this.face([at(k, -.03), at(k, .03), at(k + 1, .03), at(k + 1, -.03)], enamel);
  }

  wheel(x: number): void {
    const at = (k: number, r: number, z: number): Vector3 => { const a = k * 2 * Math.PI / SIDES; return new Vector3(x + r * Math.cos(a), TYRE + r * Math.sin(a), z); };
    for (let k = 0; k < SIDES; k++) {
      this.face([at(k, TYRE, -HALF), at(k, TYRE, HALF), at(k + 1, TYRE, HALF), at(k + 1, TYRE, -HALF)], rubber);
      for (const z of [HALF, -HALF]) this.face([at(k, RIM, z * .6), at(k, TYRE, z), at(k + 1, TYRE, z), at(k + 1, RIM, z * .6)], rubber, new Vector3(0, 0, Math.sign(z)));
    }
    // Four wide spokes hold as much light as the fourteen thin ones.
    for (let k = 0; k < 4; k++) this.face([at(k * 1.5 - .06, RIM, 0), at(k * 1.5 + .06, RIM, 0), at(k * 1.5 + 5.94, RIM, 0), at(k * 1.5 + 6.06, RIM, 0)], nickel, new Vector3(0, 0, 1));
  }

  /** A wheel as a flat ring, with a strip across it for who sees it from the front. */
  ring(x: number): void {
    const n = 8, at = (k: number, r: number): Vector3 => new Vector3(x + r * Math.cos(k * 2 * Math.PI / n), TYRE + r * Math.sin(k * 2 * Math.PI / n), 0);
    for (let k = 0; k < n; k++) this.face([at(k, RIM), at(k, TYRE), at(k + 1, TYRE), at(k + 1, RIM)], rubber, new Vector3(0, 0, 1));
    this.face([[0, -HALF], [2 * TYRE, -HALF], [2 * TYRE, HALF], [0, HALF]].map(([y, z]) => new Vector3(x, y, z)), rubber, new Vector3(1, 0, 0));
  }

  done(): CityMesh {
    const { mesh } = this;
    mesh.radius = Math.sqrt(this.reach);
    mesh.normals = Float32Array.from(this.normals);
    mesh.triangleIndices = Uint16Array.from({ length: this.normals.length / 3 }, (_, i) => i);
    return mesh;
  }
}

export function farRoadster(fit: (p: Vector3) => void): CityMesh {
  const m = new Light(fit), pi = Math.PI;
  m.wheel(HUB); m.wheel(-HUB);
  m.guard(-HUB, -.1, pi * .95, 6); m.guard(HUB, pi * .55, pi * 1.08, 3);
  m.tube([-.14, .434], [-.233, .901], .032, enamel); // seat tube
  m.tube([-.047, .39], [.346, .708], .034, enamel);
  for (const [a, b] of [[[-.14, .458], [.072, .499]], [[.072, .499], [.203, .599]], [[.203, .599], [.252, .921]]] as const) m.tube(a, b, .026, enamel);
  m.tube([.252, .933], [.362, .677], .05, enamel); // head
  for (const z of [.06, -.06]) {
    m.tube([-.233, .895], [-HUB, TYRE, z], .017, enamel);
    m.tube([.362, .677, z * .7], [HUB, TYRE, z], .034, enamel);
    m.tube([.187, 1.086], [.244, 1.134, z * 3.5], .024, nickel);
    m.tube([.244, 1.134, z * 3.5], [.399, 1.123, z * 4.6], .042, leather);
  }
  m.tube([.252, .933], [.187, 1.086], .03, nickel);
  m.tube([-.233, .901], [-.212, .987], .026, nickel);
  m.plate([[-.365, 1.015], [-.1, .985], [-.1, 1.003], [-.365, 1.042]], -.075, .075, leather);
  m.plate([[-.62, .395], [-.62, .3], [-.08, .215], [-.02, .26], [-.02, .365], [-.08, .408]], .035, .065, enamel);
  for (const z of [.05, -.05]) m.plate([[-.745, .63], [-.6, .489], [-.23, .489], [-.32, .646], [-.58, .7]], z, z, canvas, false);
  m.box(-.85, -.38, .749, .765, .07, enamel); // rack
  m.box(-.864, -.848, .708, .77, .05, reflector);
  m.box(-.955, -.9, .54, .585, .025, ruby);
  m.plate([[-.94, .53], [-.905, .395], [-.89, .395], [-.89, .53]], -.03, .03, white, false);
  m.box(.299, .345, .925, .99, .038, leather); m.box(.345, .362, .925, .99, .036, glass);
  m.box(-.26, .06, .305, .325, .1, nickel); // cranks
  return m.done();
}

/** The same bicycle from eighty metres on, where it is under twelve pixels high: its lines and colours in flat pieces. */
export function smallRoadster(fit: (p: Vector3) => void): CityMesh {
  const m = new Light(fit);
  m.ring(HUB); m.ring(-HUB);
  m.plate([[-.955, TYRE + .3], [-.75, TYRE + .39], [-.38, .765], [-.23, .489], [-.6, .489]], 0, 0, canvas, false);
  m.tube([-.14, .4], [-.212, .987], .032, enamel);
  m.tube([-.14, .4], [.346, .708], .034, enamel);
  m.tube([-.14, .458], [.252, .921], .026, enamel);
  m.tube([.187, 1.13], [HUB, TYRE], .034, enamel);
  m.tube([.3, 1.128, -.276], [.3, 1.128, .276], .04, leather);
  m.plate([[-.62, .4], [-.62, .3], [-.02, .24], [-.02, .38]], .05, .05, enamel, false);
  const across = (x: number, y0: number, y1: number, half: number, ink: Ink, n: number): void =>
    m.face([new Vector3(x, y0, -half), new Vector3(x, y1, -half), new Vector3(x, y1, half), new Vector3(x, y0, half)], ink, new Vector3(n, 0, 0));
  across(.362, .925, .99, .036, glass, 1); across(-.955, .54, .585, .025, ruby, -1);
  m.face([[-.365, -.075], [-.1, -.075], [-.1, .075], [-.365, .075]].map(([x, z]) => new Vector3(x, 1.02, z)), leather, new Vector3(0, 1, 0));
  return m.done();
}

/** The crate on the rack, its slats as one block. */
export function farCrate(): CityMesh {
  const m = new Light(() => {});
  m.box(-.834, -.477, .765, .957, .15, wood);
  return m.done();
}
