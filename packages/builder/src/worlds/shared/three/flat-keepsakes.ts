import type { Mesh, RawShaderMaterial } from "three";
import type { OpenFlat, PlacedFixture } from "../layout/index.ts";
import { Pieces } from "./flat-utensils.ts";

const pearl = 0xe9e4da, paper = 0xece1c3, steel = 0xb9c4cc, teal = 0x426b70, red = 0xb14f35;

function porcelain() {
  const p = new Pieces();
  p.box(0xe6e4db, 0, -.006, 0, .45, .014, .362);
  p.vessel(0xf4f5f2, 0, .009, [[1, .001], [.995, .006], [.979, .01], [.954, .012], [.91, .013],
    [.86, .011], [.82, .008], [.76, .005], [.7, .003], [.56, .002], [.16, .002]], .154, .107);
  p.cylinder(steel, 0, .003, .009, .021, .021, .004);
  p.ring(0x697176, 0, .005, .009, .014, .002);
  for (let i = 0; i < 6; i++) p.cylinder(0x41494b, Math.sin(i * 1.047) * .009, .005, .009 + Math.cos(i * 1.047) * .009, .002, .002, .001);
  p.cylinder(steel, 0, .049, -.152, .014, .018, .096);
  p.cylinder(steel, 0, .1, -.107, .013, .013, .097, Math.PI / 2);
  p.ring(steel, 0, .073, -.048, .01, .003);
  return p;
}

function breakfast() {
  const p = new Pieces();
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
  // Two rings on the tabletop, one still covered by a mug.
  for (const x of [.067, .163]) p.ring(0x9f7753, x, .001, -.093, .032, .001);
  p.cylinder(pearl, .067, .044, -.093, .044, .032, .087);
  p.ring(teal, .067, .086, -.093, .044, .002);
  p.cylinder(0x563622, .067, .087, -.093, .041, .041, .001);
  p.ring(pearl, .115, .052, -.093, .022, .005, 0);
  // Folded paper and two pencils.
  p.box(paper, .115, .003, .085, .152, .006, .176);
  for (let i = 0; i < 6; i++) p.box(0x847962, .099, .0064, .037 + .012 * i, .086 - .014 * Math.sin(i), .0005, .001);
  for (const x of [.173, .183]) p.cylinder(x < .18 ? red : teal, x, .011, .092, .003, .003, .132, Math.PI / 2);
  return p;
}

function hallway() {
  const p = new Pieces();
  // Two pleated face coverings with a folded edge and elastic loops, laid by the keys.
  for (const [i, x] of [-.096, .096].entries()) {
    const cloth = i ? 0x6697ad : 0x9abdc5;
    p.box(cloth, x, .004, .117, .123, .007, .071);
    for (let n = -1; n <= 1; n++) p.box(0xb8d4db, x, .009, .117 + n * .016, .118, .003, .005);
    for (const side of [-1, 1]) {
      p.box(pearl, x + side * .06, .008, .117, .005, .006, .071);
      p.ring(pearl, x + side * .062, .002, .117, .028, .0015);
    }
  }
  p.ring(steel, .147, .003, -.081, .016, .002);
  p.box(steel, .154, .004, -.048, .009, .004, .051);
  p.box(0x343233, .146, .009, -.064, .023, .009, .02);
  p.box(0x272326, -.186, .008, -.111, .067, .014, .124);
  p.box(0x42494e, -.186, .015, -.111, .063, .001, .107);
  return p;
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
export function keepsakes(flat: OpenFlat, material: RawShaderMaterial): Mesh[] {
  const room: Mesh[] = [];
  const set = (f: PlacedFixture, pieces: Pieces, height: number, unit: number, forward = 0) => {
    const mesh = pieces.mesh(material), s = unit * Math.sin(f.heading), c = unit * Math.cos(f.heading);
    mesh.matrixWorld.set(s, 0, c, f.at[0]! + Math.cos(f.heading) * forward, 0, unit, 0, f.at[1]! + height * f.scale[1]!, -c, 0, s, f.at[2]! + Math.sin(f.heading) * forward, 0, 0, 0, 1);
    room.push(mesh);
  };
  for (const f of flat.fixtures) if (f.name === "basin") set(f, porcelain(), .86, f.scale[0]! / .75);
  const top = flat.fixtures.find(f => f.name === "base-60" && !flat.fixtures.some(other =>
    ["sink-60", "cooker-60"].includes(other.name) && Math.hypot(f.at[0]! - other.at[0]!, f.at[2]! - other.at[2]!) < f.scale[0]!));
  if (top) set(top, pantry(), .9, Math.min(top.scale[0]!, top.scale[2]!));
  const table = flat.fixtures.find(f => f.name === "dining-table");
  if (table) set(table, breakfast(), .76, Math.min(table.scale[0]!, table.scale[2]! * .58), table.scale[2]! * .29);
  const low = flat.fixtures.find(f => f.name === "coffee-table");
  if (low) set(low, hallway(), .45, Math.min(low.scale[0]! * 1.8, low.scale[2]!));
  return room;
}
