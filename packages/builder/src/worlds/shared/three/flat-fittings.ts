import { BufferGeometry, Float32BufferAttribute, Mesh, PlaneGeometry, Vector3,
  type Object3D, type RawShaderMaterial } from "three";
import { CatmullRomCurve3 } from "three/src/extras/curves/CatmullRomCurve3.js";
import { TubeGeometry } from "three/src/geometries/TubeGeometry.js";
import type { PlacedFixture } from "../layout/index.ts";
import { dishCentre, worktop } from "./flat-hands.ts";
import { waterMaterial } from "./flat-finish.ts";
import { Pieces } from "./flat-utensils.ts";

const ceramic = 0xf3f1ea, steel = 0xb5c4d2, dark = 0x38414a;
const tap = -.048, drain = .004;

// A rectangular surround with an elliptical hole. The inner lip rolls down into the waste.
function surround(): BufferGeometry {
  const pos = [], index = [], n = 64;
  for (let i = 0; i <= n; i++) {
    const a = i * Math.PI * 2 / n, s = Math.sin(a), c = Math.cos(a);
    const outer = 1 / Math.max(Math.abs(s / .232), Math.abs(c / .183));
    pos.push(.162 * s, .004, .115 * c + drain, outer * s, .004, outer * c, outer * s, -.035, outer * c);
    if (i < n) for (let j = 0; j < 2; j++) {
      const k = 3 * i + j;
      index.push(k, k + 1, k + 3, k + 1, k + 4, k + 3);
    }
  }
  const g = new BufferGeometry();
  g.setAttribute("position", new Float32BufferAttribute(pos, 3));
  g.setIndex(index); g.computeVertexNormals();
  return g;
}

export function washstand(): Pieces {
  const p = new Pieces();
  // The door fronts stay in the kit. Hollow sides leave room for the bottom of the bowl.
  for (const side of [-1, 1]) p.box(0xd1cabc, side * .215, -.266, -.012, .018, .463, .339);
  p.box(0xc9c4b8, 0, -.269, -.168, .412, .467, .015);
  // Keep the glass ledge beneath the toothbrush cup and leave room for the lever.
  p.box(0xb9cbd0, .103, .1035, -.148, .131, .0085, .087);
  p.add(surround(), ceramic, 0, 0, 0);
  p.vessel(ceramic, 0, drain, [[.115, -.092], [.18, -.091], [.32, -.088], [.5, -.081], [.69, -.069],
    [.8, -.055], [.87, -.036], [.91, -.018], [.935, -.004], [.96, .002], [.98, .004], [1, .004]].reverse(), .162, .115, 2.45);
  p.cylinder(steel, 0, -.094, drain, .019, .018, .006);
  p.ring(dark, 0, -.09, drain, .014, .0014);
  for (let i = 0; i < 6; i++) p.cylinder(0x282e31, Math.sin(i * 1.047) * .009, -.09, drain + Math.cos(i * 1.047) * .009, .002, .002, .001);
  p.vessel(steel, 0, -.152, [[.024, .004], [.024, .007], [.019, .011], [.017, .085],
    [.017, .105], [.016, .109], [.012, .11], [.002, .111]], 1, 1);
  p.ring(0x687785, 0, .107, -.152, .016, .0014);
  p.cylinder(steel, 0, .115, -.152, .016, .016, .012);
  p.round(steel, 0, .122, -.133, .013, .004, .039);
  // A continuous bend keeps the highlight across the elbow and the spout.
  const path = new CatmullRomCurve3([
    new Vector3(0, .091, -.144), new Vector3(0, .092, -.09), new Vector3(0, .088, -.06), new Vector3(0, .078, tap)]);
  p.add(new TubeGeometry(path, 23, .011, 22, false), steel, 0, 0, 0);
  p.cylinder(steel, 0, .079, tap, .012, .011, .014);
  p.ring(0x677780, 0, .073, tap, .009, .001);
  return p;
}

export function runningWater() {
  const p = new Pieces();
  // One narrowing column touches the upper palm. The water leaves the lower fingers as
  // a shallow ribbon, with a pinched waist and only a few loose drops at the lip.
  p.vessel(0xfafcff, 0, tap, [[.0037, .024], [.004, .041], [.0046, .062], [.0053, .073]], 1, 1);
  p.vessel(0xfafcff, 0, -.028, [[.013, -.087], [.008, -.068], [.005, -.046],
    [.006, -.029], [.009, -.012], [.014, .009], [.012, .023]], 1, .105);
  return p;
}

function drops(): Pieces {
  const p = new Pieces();
  for (let i = 0; i < 9; i++) {
    const a = i * 2.4;
    p.round(0xb2edf1, .023 * Math.cos(a), i * .003, -.02 + .009 * Math.sin(a), .001, .002, .001);
  }
  return p;
}

// The cabinet top beneath the kitchen cutout is removed, exposing the kit's steel bowl and waste.
function kitchenTap(): Pieces {
  const p = new Pieces();
  const path = new CatmullRomCurve3([
    new Vector3(0, .003, -.247), new Vector3(0, .139, -.247), new Vector3(0, .194, -.191),
    new Vector3(0, .197, -.089), new Vector3(0, .17, -.042)]);
  p.add(new TubeGeometry(path, 32, .012, 18, false), steel, 0, 0, 0);
  p.cylinder(steel, 0, .164, -.042, .014, .014, .014);
  p.cylinder(steel, 0, .016, -.247, .021, .023, .032);
  p.cylinder(steel, .063, .029, -.247, .014, .017, .058);
  p.round(steel, .063, .058, -.22, .009, .008, .041);
  return p;
}

function jet(radius: number): Pieces {
  const p = new Pieces();
  p.cylinder(0x9fe0e5, 0, -.5, 0, radius, radius * .85, 1);
  return p;
}

export const workingBurner = { x: -.14, z: .13, knob: 0 };
export function stoveControls(on: boolean): Pieces {
  const p = new Pieces();
  if (on) {
    p.ring(0xb04822, workingBurner.x, .0021, workingBurner.z, .064, .0019);
    // Warm light reflected around the foot of the pan, beyond the element.
    p.ring(0xf69542, workingBurner.x, .002, workingBurner.z, .111, .0024);
    p.ring(0xfc7f2a, workingBurner.x, .0027, workingBurner.z, .051, .0018);
  }
  for (let i = 0; i < 5; i++) {
    const x = -.22 + i * .11, y = -.057, active = on && i === workingBurner.knob;
    const angle = active ? -1.05 : 0;
    p.cylinder(dark, x, y, .304, .026, .027, .025, Math.PI / 2);
    p.cylinder(steel, x, y, .318, .021, .023, .009, Math.PI / 2);
    p.box(active ? 0xf2702d : dark, x - Math.sin(angle) * .009, y + Math.cos(angle) * .009, .323, .0035, .015, .002, angle);
  }
  return p;
}

// A single skin with the heat visible through tinted glass. Never draw the old rectangular light over it.
export function ovenPane(f: PlacedFixture, on: boolean): Pieces {
  const p = new Pieces(), scale = f.scale[1]! / f.scale[0]!;
  const plane = new PlaneGeometry(.4, .3 * scale, 32, 24);
  p.add(plane, 0x222930, 0, -.43 * scale, .314);
  if (on) {
    const a = plane.getAttribute("position");
    for (let i = 0; i < a.count; i++) {
      const x = a.getX(i), y = a.getY(i) / scale + .43;
      const light = Math.exp(-((x - .1) ** 2 * 53 + (y - .07) ** 2 * 93));
      p.tint(i, 41 + 129 * light, 36 + 59 * light, 34 + 9 * light);
    }
  }
  return p;
}

export class Fittings {
  private water: RawShaderMaterial | undefined;
  private readonly models = new Map<string, Mesh>();

  emit(list: Object3D[], f: PlacedFixture, on: boolean, t: number, material: RawShaderMaterial): void {
    const { point, unit, c, s } = worktop(f);
    const add = (name: string, draw: () => Pieces, rise = 0, length = 1, right = 0, front = 0, wet = false) => {
      const id = f.id + "/" + name;
      let m = this.models.get(id);
      if (!m) this.models.set(id, m = draw().mesh(wet ? this.water ??= waterMaterial(material) : material));
      const [x, y, z] = point([right, rise, front]);
      m.matrixWorld.set(-s * unit, 0, -c * unit, x, 0, length * unit, 0, y, c * unit, 0, -s * unit, z, 0, 0, 0, 1);
      list.push(m);
    };
    const flow = (name: string, draw: () => Pieces, rise = 0, length = 1, right = 0, front = 0) =>
      add(name, draw, rise, length, right, front, true);
    if (f.name === "basin") {
      add("sink", washstand);
      if (on && t % 18 > 3.1 && t % 18 < 12.5) {
        flow("water", runningWater);
        flow("drops", drops, -.018 - .066 * ((t * 6) % 1) ** 2);
      }
    } else if (f.name === "sink-60") {
      add("mixer", kitchenTap);
      if (on) {
        const [x, y, z] = dishCentre(t), rim = y + .017 - .102 * Math.sin(.25);
        flow("jet", () => jet(.0045), .157, .157 - y - .016 - x * Math.tan(.25), 0, -.042);
        flow("runoff", () => jet(.0024), rim, rim + .191 * f.scale[1]! / unit, x + .103, z);
      }
    } else if (f.name === "cooker-60") {
      add("pane/" + on, () => ovenPane(f, on));
      add("knobs/" + on, () => stoveControls(on));
    }
  }
  warm(fixtures: readonly PlacedFixture[], material: RawShaderMaterial): Mesh[] {
    const out: Mesh[] = [], list: Object3D[] = [];
    for (const f of fixtures) {
      if (!f.id || (f.name !== "cooker-60" && f.name !== "basin" && f.name !== "sink-60")) continue;
      this.emit(list, f, f.name === "basin", 6, material);
    }
    const seen = new Set<RawShaderMaterial>();
    for (const obj of list) {
      const mesh = obj as Mesh, mat = mesh.material as RawShaderMaterial;
      if (!seen.has(mat)) { seen.add(mat); out.push(mesh); }
    }
    return out;
  }
  dispose(): void {
    for (const m of this.models.values()) m.geometry.dispose();
    this.models.clear();
    this.water?.dispose(); this.water = undefined;
  }
}
