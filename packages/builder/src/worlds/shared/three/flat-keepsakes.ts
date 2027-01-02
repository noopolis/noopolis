import { biteCentre, biteHeight, portions, servingEnd, type Serving } from "./flat-bites.ts";
import { roomMetre, tableSetting } from "./flat-furniture.ts";
import { Box3, Matrix4, type Mesh, type Object3D, type RawShaderMaterial, Vector3 } from "three";
import type { OpenFlat, PlacedFixture } from "../layout/index.ts";

import { chargedPhone } from "./flat-household.ts";
import { propBounds } from "./flat-props.ts";
import { food, Pieces } from "./flat-utensils.ts";

const pearl = 0xe9e4da, paper = 0xece1c3, steel = 0xb9c4cc, teal = 0x426b70, red = 0xb14f35;

const plateRadius = .145;

function breakfast(width: number, back: number) {
  const p = new Pieces();
  function plate(x: number) {
    p.vessel(pearl, x, back, [[.002, .003], [.084, .003], [.105, .011], [.143, .024],
      [plateRadius, .028], [.141, .031], [.104, .02], [.082, .012], [.002, .012]], 1, 1);
    p.ring(teal, x, .029, back, .138, .002);

  }
  food(p, biteCentre, .066, -width, back, portions, false, biteHeight);
  const vertices = p.vertices, indices = p.count / portions;
  plate(-width);
  const start = p.count;
  // A gourd, a metal straw and an enamel flask with its screw cap.
  p.ring(0x51341d, -.11, .006, .08, .036, .005);
  p.round(0x825131, -.11, .048, .08, .047, .047, .047);
  p.cylinder(steel, -.11, .089, .08, .036, .038, .016);
  p.cylinder(0x687137, -.11, .099, .08, .032, .032, .006);
  p.cylinder(steel, -.096, .149, .08, .004, .003, .13, 0, -.26);
  p.cylinder(0x42514a, -.105, .121, -.096, .05, .051, .236);
  for (const h of [.006, .222]) p.ring(steel, -.105, h, -.096, .05, .004);
  p.cylinder(steel, -.105, .248, -.096, .038, .05, .023);
  p.cylinder(0x372c29, -.105, .28, -.096, .038, .039, .043);
  // Keep the coffee above the ceramic cap to avoid competing depth values.
  p.cylinder(pearl, .067, .043, -.093, .044, .032, .086);
  p.ring(teal, .067, .086, -.093, .044, .002);
  p.cylinder(0x563622, .067, .087, -.093, .041, .041, .001);
  p.ring(pearl, .115, .052, -.093, .022, .005, 0);
  // Folded paper and two pencils.
  p.box(paper, .115, .003, .085, .152, .006, .176);
  for (let i = 0; i < 6; i++) p.box(0x847962, .099, .0064, .037 + .012 * i, .086 - .014 * Math.sin(i), .0005, .001);
  for (const x of [.173, .183]) p.cylinder(x < .18 ? red : teal, x, .011, .092, .003, .003, .132, Math.PI / 2);
  const end = p.count;
  plate(width);
  const last = p.vertices;
  food(p, biteCentre, .066, width, back, portions, true, biteHeight);
  return { p, start, end, vertices, indices, last };
}

interface Ornament extends Mesh {
  makeRoom?: (list: readonly Object3D[], first: number, meals?: ReadonlyMap<number, Serving>) => void;
}

// Each setting occupies one end of the index buffer. Clear either place by
// shortening the draw, without moving vertices or making another mesh.
function settings(mesh: Ornament, width: number, back: number, layout: ReturnType<typeof breakfast>) {
  const { start, end, vertices, indices, last } = layout;
  const a = servingEnd(mesh, 0, -width, back, vertices), b = servingEnd(mesh, last, width, back, vertices);
  const local = mesh.matrixWorld.clone().invert(), transform = new Matrix4(), box = new Box3();
  const plate = (x: number) => new Box3(new Vector3(x - plateRadius, 0, back - plateRadius), new Vector3(x + plateRadius, .035, back + plateRadius));
  const left = plate(-width), right = plate(width), total = mesh.geometry.index!.count;
  mesh.makeRoom = (list, first, meals) => {
    let from = a(meals?.get(-1)) * indices, to = total - b(meals?.get(1)) * indices;
    for (let i = first; i < list.length; i++) {
      const object = list[i]!, bounds = propBounds(object);
      if (!bounds) continue;
      box.copy(bounds).applyMatrix4(transform.multiplyMatrices(local, object.matrixWorld));
      if (box.intersectsBox(left)) from = start;
      if (box.intersectsBox(right)) to = end;
    }
    mesh.geometry.setDrawRange(from, to - from);
  };
}

function pantry() {
  const p = new Pieces();
  p.cylinder(0xa06649, .116, .03, .082, .127, .073, .06);
  p.ring(0xd7b383, .116, .06, .082, .125, .005);
  for (let i = 0; i < 7; i++) {
    const a = i * Math.PI / 3, x = .116 + (i ? .074 * Math.sin(a) : 0), z = .082 + (i ? .074 * Math.cos(a) : 0);
    p.round([0xc88022, 0xb9431e, 0xadac42][i % 3]!, x, i ? .084 : .112, z, .038, .036, .038);
    p.cylinder(0x6a612e, x, i ? .12 : .15, z, .002, .002, .014, 0, .23);
  }
  for (const x of [-.2, -.09]) {
    const tint = x < -.1 ? 0x8c7953 : 0x557043;
    p.cylinder(tint, x, .078, -.16, .035, .036, .156);
    p.cylinder(tint, x, .172, -.16, .014, .035, .034);
    p.cylinder(tint, x, .215, -.16, .013, .014, .056);
    p.cylinder(0x49332b, x, .243, -.16, .015, .015, .014);
    p.cylinder(paper, x, .083, -.16, .036, .037, .069);
    p.ring(red, x, .105, -.16, .036, .002);
  }
  return p;
}

// One mesh per occupied surface, oriented like its host. Keep ornaments off the work area and dining seats.
export function keepsakes(flat: OpenFlat, material: RawShaderMaterial): Ornament[] {
  const room: Ornament[] = [];
  const set = (f: PlacedFixture, pieces: Pieces, height: number, unit: number, forward = 0) => {
    const mesh = pieces.mesh(material), s = unit * Math.sin(f.heading), c = unit * Math.cos(f.heading);
    mesh.matrixWorld.set(s, 0, c, f.at[0]! + Math.cos(f.heading) * forward, 0, unit, 0, f.at[1]! + height * f.scale[1]!, -c, 0, s, f.at[2]! + Math.sin(f.heading) * forward, 0, 0, 0, 1);
    room.push(mesh);
    return mesh;
  };
  const top = flat.fixtures.find(f => f.name === "base-60" && !flat.fixtures.some(other =>
    ["sink-60", "cooker-60"].includes(other.name) && Math.hypot(f.at[0]! - other.at[0]!, f.at[2]! - other.at[2]!) < f.scale[0]!));
  if (top) set(top, pantry(), .9, Math.min(top.scale[0]!, top.scale[2]!));
  const table = flat.fixtures.find(f => f.name === "dining-table");
  const bed = flat.beds[0]?.plan.keeper;
  const tableTop = bed && table ? .75 * roomMetre(flat) / table.scale[1]! : .76;
  if (table) {
    const { width: offset, unit } = tableSetting(table), forward = table.scale[2]! * .29;
    const width = offset / unit, back = -forward / unit;
    const layout = breakfast(width, back);
    settings(set(table, layout.p, tableTop, unit, forward), width, back, layout);
  }
  const low = flat.fixtures.find(f => f.name === "coffee-table");
  if (low) {
    const phone = new Pieces();
    chargedPhone(phone);
    set(low, phone, .45, Math.min(low.scale[0]! * 1.8, low.scale[2]!));
  }
  return room;
}
