import {
  BufferAttribute, BufferGeometry, CustomBlending, DstColorFactor, GLSL3, Matrix4, Mesh, OneFactor,
  PlaneGeometry, RawShaderMaterial, Shape, ShapeGeometry, Vector2, Vector3, ZeroFactor,
} from "three";
import { eyeDepth, eyeDepthUniform } from "./eye-depth.ts";
import { halfWindow, lintel, pendants, sill } from "./flat-light.ts";
import { crossing, insideRoom, wallAt, type Pair, type Plan, type Wall } from "./flat-plan.ts";
import { Pieces } from "./flat-utensils.ts";

const plaster = 0xf0e7d6, paint = 0xf8f2e7, shadow = 0x997d60, brass = 0xb88b54;
const opening = 2.275;

export function planMatrix({ frame, floor, unit }: Plan): Matrix4 {
  return new Matrix4().makeRotationY(-frame.yaw).scale(new Vector3(unit, unit, unit)).setPosition(frame.x, floor, frame.z);
}

function jamb(p: Pieces, length: number, height: number) {
  // Wood lining through the opening, with a rebated stop and a moulding on either face.
  for (const x of [.018, length - .018]) {
    p.box(shadow, x, opening / 2, 0, .036, opening, .155);
    p.box(paint, x, opening / 2, 0, .062, opening, .031);
  }
  for (const z of [-.086, .086]) {
    for (const x of [-.02, length + .02]) {
      p.box(paint, x, opening / 2, z, .086, opening, .027);
      p.box(0xdac7ac, x, opening / 2, z * 1.18, .012, opening, .009);
    }
    p.box(paint, length / 2, opening + .032, z, length + .126, .078, .027);
  }
  if (height > opening) p.box(plaster, length / 2, (height + opening) / 2, 0, length, height - opening, .124);
  p.box(shadow, length / 2, opening - .012, 0, length, .024, .155);
}

function casement(p: Pieces, t: number, height: number) {
  const width = halfWindow * 2, top = Math.min(height - .08, lintel), mid = (sill + top) / 2;
  p.box(plaster, t, sill / 2, .103, width, sill, .166);
  p.box(plaster, t, (height + top) / 2, .103, width, height - top, .166);
  p.box(paint, t, sill, .162, width + .16, .046, .245);
  p.box(0xcfbfa8, t, sill - .052, .193, width + .06, .048, .042);
  for (const y of [sill + .04, top]) p.box(paint, t, y, .115, width + .14, .065, .135);
  for (const x of [t - halfWindow, t, t + halfWindow]) {
    p.box(paint, x, mid, .115, .052, top - sill, .146);
    p.box(0xb9ac94, x, mid, .19, .013, top - sill, .01);
  }
  p.box(brass, t, mid - .12, .207, .02, .112, .027);
  p.box(brass, t + .046, mid - .15, .235, .107, .016, .018);
  // The shutter is outside the glazing. Its winding strap runs down the inside jamb.
  p.box(0xdac7ac, t, top + .111, .123, width + .16, .183, .175);
  for (let i = 0; i < 6; i++) p.box(0xc9c1ad, t, top - .015 - i * .033, .031, width, .03, .015);
  p.box(0xbdaa8a, t + halfWindow + .043, mid, .19, .024, top - sill, .009);
  p.cylinder(0x795b43, t, top + .047, .263, .013, .013, width + .55, 0, Math.PI / 2);
  for (const side of [-1, 1]) {
    const cloth = new PlaneGeometry(1, 1, 24, 8), v = cloth.getAttribute("position");
    for (let i = 0; i < v.count; i++) {
      const u = v.getX(i) + .5, drop = .5 - v.getY(i), wave = 33 * u + .56 * drop;
      v.setXYZ(i, t + side * .69 + (u - .5) * (.31 + .092 * drop),
        top + .045 - drop * (top - sill + .096 + .012 * Math.cos(wave)),
        .283 + (.026 + drop * .014) * Math.sin(wave) + .019 * drop);
    }
    cloth.computeVertexNormals();
    p.add(cloth, 0xf9f4e8, 0, 0, 0);
  }
}

function plate(p: Pieces, x: number, y: number, z: number, light: boolean) {
  p.box(0xd2c7af, x, y, z, .081, .123, .013);
  p.box(paint, x, y, z + .007, .074, .117, .006);
  if (light) {
    p.box(0xb2a58f, x, y, z + .011, .042, .054, .003);
    p.box(paint, x, y, z + .014, .039, .05, .006);
  } else for (const offset of [-.024, .024]) {
    for (const side of [-1, 1]) p.box(0x514b43, x + side * .01, y + offset + .005, z + .011, .003, .01, .003, side * .52);
    p.box(0x514b43, x, y + offset - .01, z + .011, .003, .01, .003);
  }
}

function trim(p: Pieces, lo: number, hi: number, wall: Wall, height: number) {
  const x = (lo + hi) / 2, width = hi - lo;
  if (width <= 0) return;
  const z = wall.outer ? .103 : 0;
  p.box(plaster, x, (height - .01) / 2, z, width, height + .01, wall.outer ? .166 : .134);
  for (const s of wall.outer ? [1] : [-1, 1]) {
    const front = wall.outer ? .186 : .062;
    p.box(0xdac5a5, x, .052, s * (front + .014), width, .122, .034);
    p.box(paint, x, .123, s * (front + .018), width, .025, .035);
    p.box(0xe0d4c3, x, height - .064, s * (front + .019), width, .09, .038);
    p.box(paint, x, height - .034, s * (front + .039), width, .057, .045);
  }
}

export function doors(walls: Wall[]): Wall[] {
  const result: Wall[] = [];
  for (const w of walls) {
    if (w.outer) continue;
    const start = wallAt(w, w.length), [x, z] = w.along;
    for (const other of walls) {
      if (other.outer || Math.abs(x * other.along[0] + z * other.along[1] - 1) > .001) continue;
      const dx = other.start[0] - start[0], dz = other.start[1] - start[1], length = x * dx + z * dz;
      if (length > .68 && length < 1.85 && Math.abs(dx * z - dz * x) < .01) result.push({ ...w, start, length });
    }
  }
  return result;
}

// The street and the room are both lit for their own viewing conditions. The camera meters the
// bright plaster indoors, losing the much higher daylight exposure through an open casement.
// Restore that ratio before tone mapping. Depth keeps the gain off the sill, curtains and occupants.
function windowLight(plan: Plan, base: RawShaderMaterial, gain: { value: number }) {
  const vertices: number[] = [], indices: number[] = [];
  const top = Math.min(plan.height - .08, lintel);
  for (const w of plan.walls) for (const t of w.windows) {
    const [x, z] = wallAt(w, t - halfWindow), [u, v] = wallAt(w, t + halfWindow);
    const i = vertices.length / 3;
    vertices.push(x, sill, z, u, sill, v, u, top, v, x, top, z);
    indices.push(i, i + 1, i + 2, i, i + 2, i + 3);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(new Float32Array(vertices), 3));
  geometry.setIndex(indices);
  const material = new RawShaderMaterial({
    glslVersion: GLSL3, transparent: true, depthWrite: false, blending: CustomBlending,
    blendSrc: DstColorFactor, blendDst: ZeroFactor, blendSrcAlpha: ZeroFactor, blendDstAlpha: OneFactor,
    uniforms: { eyeDepth: base.uniforms["eyeDepth"]!, gain },
    vertexShader: `precision highp float;
in vec3 position;
uniform mat4 projectionMatrix, modelMatrix;
${eyeDepthUniform}
void main(){
  gl_Position=projectionMatrix*modelMatrix*vec4(position,1.);
  ${eyeDepth}
}`,
    fragmentShader: `precision highp float;
uniform float gain;
out vec4 fragColor;
void main(){ fragColor=vec4(vec3(gain),0.); }`,
  });
  const mesh = new Mesh(geometry, material);
  mesh.matrixAutoUpdate = mesh.matrixWorldAutoUpdate = false;
  mesh.matrixWorld.copy(planMatrix(plan));
  return mesh;
}

interface Panel { wall: Wall; from: number; end: number; open: boolean }

export class FlatWalls {
  readonly mesh: Mesh;
  readonly windows: ReturnType<typeof windowLight>;
  private readonly gain = { value: 1 };
  private readonly panels: Panel[] = [];
  private readonly source: Uint32Array;
  private readonly ceiling: number;
  private readonly plan: Plan;
  private covered = false;

  constructor(plan: Plan, material: RawShaderMaterial) {
    this.plan = plan;
    const all = new Pieces(), h = plan.height;
    const add = (wall: Wall, p: Pieces) => {
      const [x, z] = wall.along, [a, b] = wall.start, from = all.count;
      all.append(p, new Matrix4().set(x, 0, -z, a, 0, 1, 0, 0, z, 0, x, b, 0, 0, 0, 1));
      this.panels.push({ wall, from, end: all.count, open: false });
    };
    for (const w of plan.walls) {
      const p = new Pieces();
      let left = 0;
      for (const t of w.windows) {
        trim(p, left, t - halfWindow, w, h);
        casement(p, t, h);
        left = t + halfWindow;
      }
      trim(p, left, w.length, w, h);
      if (w.outer) p.box(paint, w.length / 2, .063, .197, w.length, .14, .028);
      if (!w.outer && w.length > 1.5) {
        plate(p, w.length - .242, 1.16, .074, true);
        plate(p, .394, .327, .074, false);
      }
      add(w, p);
    }
    for (const w of doors(plan.walls)) {
      const p = new Pieces();
      jamb(p, w.length, h);
      add(w, p);
    }
    this.ceiling = all.count;
    const ring = plan.frame.rings[0]!.map(([x, z]) => new Vector2(x / plan.unit, -z / plan.unit));
    const outline = new Shape(ring);
    all.add(new ShapeGeometry(outline), 0xfaf5eb, 0, h, 0, -Math.PI / 2);
    all.add(new ShapeGeometry(outline), 0xd8be92, 0, .001, 0, -Math.PI / 2);
    for (const { box, wet } of plan.zones) if (wet) {
      const [l = 0, r = 0, b = 0, f = 0] = box;
      all.box(0xd8be92, (l + r) / 2, .009, (b + f) / 2, r - l, .01, f - b);
    }
    for (const [x, z] of pendants(plan)) {
      all.cylinder(shadow, x, h - .022, z, .072, .072, .044);
      all.cylinder(0x574a39, x, h - .152, z, .004, .004, .232);
      all.cylinder(0xcb9258, x, h - .315, z, .081, .214, .169);
      all.cylinder(0xffdf9a, x, h - .402, z, .21, .21, .008);
    }
    this.windows = windowLight(plan, material, this.gain);
    this.mesh = all.mesh(material);
    this.mesh.matrixWorld.copy(planMatrix(plan));
    const geometry = this.mesh.geometry;
    this.source = new Uint32Array(geometry.index!.array);
    geometry.setDrawRange(0, this.ceiling);
  }

  // Change the single draw's index range only as a sight line crosses a partition.
  reveal(eye: Pair | undefined, y: number, people: Pair[], daylight = 0): void {
    const covered = insideRoom(this.plan, eye, y);
    this.mesh.visible = covered;
    this.windows.visible = covered && daylight > 0;
    // The scene stores display RGB. One stop doubles linear light, with gamma 2.2.
    this.gain.value = 2 ** (3.75 * daylight / 2.2);
    let changed = covered !== this.covered;
    this.covered = covered;
    for (const p of this.panels) {
      const open = !covered && !!eye && people.some(point => crossing(p.wall, eye, point) >= 0);
      if (open !== p.open) { p.open = open; changed = true; }
    }
    if (!changed) return;
    const g = this.mesh.geometry, index = g.index!;
    let i = 0;
    for (const p of this.panels) if (!p.open) {
      index.array.set(this.source.subarray(p.from, p.end), i);
      i += p.end - p.from;
    }
    if (covered) {
      index.array.set(this.source.subarray(this.ceiling), i);
      i += this.source.length - this.ceiling;
    }
    g.setDrawRange(0, i);
    index.needsUpdate = true;
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    this.windows.geometry.dispose();
    this.windows.material.dispose();
  }
}
