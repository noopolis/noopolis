import { Matrix4, TubeGeometry, CatmullRomCurve3, Vector3, type Mesh, type RawShaderMaterial } from "three";
import type { WorkSteps } from "../../core/index.ts";
import type { OpenFlat, PlacedFixture } from "../layout/index.ts";
import { drainingBoard, fixtureFrame, fridgeBase, fridgeDoor, kitchenModule, loaf } from "./flat-kitchen.ts";
import { hamper, toilet, vanity } from "./flat-bath.ts";
import { local, type Plan } from "./flat-plan.ts";
import { kettle } from "./flat-vessels.ts";
import { Pieces } from "./flat-utensils.ts";
import { doors, planMatrix } from "./flat-walls.ts";

const ceramic = 0xede9da, teal = 0x34716d, rust = 0xb06043, iron = 0x4c4941, cream = 0xe7d2a4;

function leaves(p: Pieces, x: number, y: number, z: number) {
  p.cylinder(rust, x, y + .079, z, .093, .074, .158);
  p.cylinder(0x563c2a, x, y + .16, z, .086, .086, .005);
  p.cylinder(0xd6845f, x, y + .142, z, .1, .099, .024);
  for (let i = 0; i < 13; i++) {
    const theta = i * 2.4, r = .02 + .009 * i, h = .46 - .016 * i;
    const dx = Math.cos(theta) * r, dz = Math.sin(theta) * r;
    const branch = new Pieces();
    branch.cylinder(0x667044, r * .5, (h + .16) / 2, 0, .002, .003, Math.hypot(r, h - .16), 0, -Math.atan2(r, h - .16));
    branch.round([0x4e753e, 0x597c47, 0x728a47][i % 3]!, r, h, 0, .046, .078, .013, -i * .17);
    p.append(branch, new Matrix4().makeRotationY(-Math.atan2(dz, dx)).setPosition(x, y, z));
  }
}

function shoe(p: Pieces, x: number, z: number, paint: number) {
  p.round(0xeee7d6, x, .018, z, .055, .022, .138);
  p.round(paint, x, .043, z, .053, .038, .132);
  p.round(paint, x, .075, z - .047, .052, .043, .081);
  p.round(0x393435, x, .1, z - .066, .035, .022, .044);
  for (let i = 0; i < 4; i++) p.box(ceramic, x, .115 - .009 * i, z - .017 + .017 * i, .06, .005, .006, .08 * i);
}

function laundry(p: Pieces, x: number, z: number, height: number) {
  p.cylinder(iron, x, height, z, .003, .003, 1.36, 0, Math.PI / 2);
  for (const i of [-1, 1]) p.cylinder(iron, x + .68 * i, height, z - .071, .008, .008, .158, Math.PI / 2);
  for (let i = 0; i < 3; i++) {
    const at = x + (i - 1) * .418, h = [.39, .48, .315][i]!, tint = [teal, cream, rust][i]!;
    for (let j = 0; j < 11; j++) {
      const px = at + (j - 5) * .029, sag = .024 * (1 - ((j - 5) / 5) ** 2);
      p.box(tint, px, height - h / 2 - sag, z + .009 * Math.sin(j * 2), .032, h, .021);
      p.box(ceramic, px, height - h - sag + .036, z + .012 + .009 * Math.sin(j * 2), .032, .011, .004);
    }
    for (const s of [-1, 1]) p.box(0x996c40, at + .137 * s, height + .014, z + .014, .014, .071, .041, .03);
  }
}

function hallway() {
  const p = new Pieces(), steel = 0xb9c4cc, pearl = 0xf0efe7;
  p.eased(0x996543, 0, -.014, .012, .532, .028, .348, .004);
  for (const x of [-.173, .173]) {
    p.box(iron, x, -.116, -.15, .023, .2, .012);
    p.box(iron, x, -.034, -.022, .023, .012, .26);
  }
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
  p.cylinder(0x8db6a9, -.137, .051, -.085, .03, .03, .102);
  p.cylinder(ceramic, -.137, .052, -.085, .031, .031, .045);
  p.cylinder(teal, -.137, .115, -.085, .012, .012, .027);
  p.box(ceramic, -.125, .132, -.085, .045, .008, .013);
  return p;
}

function frontDoor(plan: Plan, p: Pieces) {
  const door = doors(plan.walls).find(w => w.along[0] > .99 && w.length > 1.3);
  if (!door) return;
  const [x, z] = door.start;
  const pair = new Pieces();
  shoe(pair, -.19, .23, teal);
  shoe(pair, -.323, .25, 0x285e5a);
  p.append(pair, new Matrix4().setPosition(x - .19, 0, z));
  p.append(hallway(), new Matrix4().setPosition(x - .46, .922, z + .228));
}

// Hang two small framed prints on the solid wall beside the dining table.
function print(p: Pieces, x: number, y: number, w: number, h: number, reverse: boolean) {
  const scale = reverse ? -1 : 1;
  p.box(0x5f4636, x, y, .012, w, h, .026);
  p.box(0xf5ebd6, x, y, .026, w - .03, h - .03, .003);
  p.box(reverse ? 0x879ea5 : 0xe9c89c, x, y, .028, w - .119, h - .12, .002);
  p.cylinder(reverse ? cream : rust, x - scale * .082, y + .091, .03, .056, .056, .002, Math.PI / 2);
  for (let i = 0; i < 3; i++) {
    const base = y - h * .5 + .06, height = .145 - .039 * i;
    p.box([0x799086, 0x476665, 0x354752][i]!, x, base + height / 2, .031 + i * .002, w - .119, height, .002);
    p.round([0x799086, 0x476665, 0x354752][i]!, x + scale * (.084 - .08 * i), base + height, .031 + i * .002, .078, .056, .001);
  }
}

function diningWall(plan: Plan, table: PlacedFixture, fixed: Pieces) {
  const [x, z] = local(plan, table.at);
  for (const w of plan.walls) {
    if (!w.outer || w.windows.length) continue;
    const dx = x - w.start[0], dz = z - w.start[1], [u, v] = w.along;
    const d = u * dz - v * dx, at = u * dx + v * dz;
    if (d < .5 || d > 2 || at < 2.45 || at > w.length - 2.45) continue;
    const wall = new Pieces();
    print(wall, -.38, 1.59, .54, .69, false);
    print(wall, .256, 1.61, .49, .584, true);
    const shelf = -1.6;
    wall.box(0x976441, shelf, 1.511, .118, 1.254, .034, .236);
    for (const side of [-1, 1]) {
      wall.box(iron, shelf + side * .468, 1.399, .011, .023, .19, .022);
      wall.box(iron, shelf + side * .468, 1.484, .103, .023, .021, .206);
    }
    let left = shelf - .508;
    for (let i = 0; i < 14; i++) {
      const paper = .031 + .015 * Math.sin(i * 3.8), h = .232 + .038 * Math.cos(i * 7.3);
      const cx = left + paper / 2, edge = .171 + .016 * Math.sin(i * 1.83);
      wall.box([teal, cream, iron, rust, 0x637b8a, 0x8c4e3b][i % 6]!, cx, 1.528 + h / 2, edge - .074, paper, h, .148);
      wall.box(0xe5d9bb, cx, 1.528 + h, edge - .075, paper - .004, .002, .135);
      wall.box(i % 3 ? cream : iron, cx, 1.566 + .008 * (i % 3), edge, paper - .004, .005, .002);
      left += paper + .002;
    }
    leaves(wall, shelf + .397, 1.528, .121);
    // Enamel wall heater with upper vents and two controls.
    wall.eased(0xeee7d7, 1.97, .472, .085, .755, .57, .17, .013);
    for (let i = 0; i < 9; i++) wall.box(0x584d42, 1.92, .546 + i * .021, .17, .558, .009, .004);
    for (const y of [.608, .683]) wall.cylinder(iron, 2.272, y, .181, .023, .023, .023, Math.PI / 2);
    fixed.append(wall, new Matrix4().set(u, 0, -v, x + v * (d - .186), 0, 1, 0, 0, v, 0, u, z - u * (d - .186), 0, 0, 0, 1));
    break;
  }
}

function sittingRoom(f: PlacedFixture, unit: number) {
  const p = new Pieces(), w = f.scale[0]! / unit, d = f.scale[2]! / unit;
  leaves(p, -.38 * w, .76 * f.scale[1]! / unit, .14 * d);
  for (let i = 0; i < 4; i++) {
    const x = .19 * w + .012 * Math.sin(i), y = .76 * f.scale[1]! / unit + i * .039;
    p.box([rust, iron, teal, 0xb28e50][i]!, x, y + .019, -.08, .206, .038, .264);
    p.box(cream, x, y + .019, -.076, .202, .029, .263);
  }
  return p;
}

export interface Household { mesh: Mesh; door: ReturnType<typeof fridgeDoor> | undefined }

export function* household(flat: OpenFlat, plan: Plan, material: RawShaderMaterial, split: boolean): WorkSteps<Household> {
  const all = new Pieces(), fixed = new Pieces(), unit = plan.unit;
  const bases = flat.fixtures.filter(f => f.name === "base-60");
  const near = (a: PlacedFixture, b: PlacedFixture) =>
    Math.hypot(a.at[0]! - b.at[0]!, a.at[2]! - b.at[2]!) < .72 * a.scale[0]!;
  const sink = flat.fixtures.find(f => f.name === "sink-60");
  const hob = flat.fixtures.find(f => f.name === "cooker-60");
  const fridge = flat.fixtures.find(f => f.name === "fridge");
  const rack = bases.find(f => sink && near(f, sink) && !(hob && near(f, hob)));
  const bread = bases.find(f => hob && near(f, hob) && f !== rack);
  for (const f of flat.fixtures) {
    if (f.name === "base-60" || f.name === "sink-60" || f.name === "cooker-60") {
      const matrix = fixtureFrame(f);
      all.append(kitchenModule(f, unit), matrix);
      if (f === rack) all.append(drainingBoard(), matrix);
      if (f === bread) {
        all.append(loaf(), matrix.clone().multiply(new Matrix4().makeTranslation(.038, 0, -.24)));
        all.append(kettle(), matrix.clone().multiply(new Matrix4().makeTranslation(-.12, .9, -.119))
          .scale(new Vector3(unit / f.scale[0]!, 1, unit / f.scale[2]!)));
      }
    }
    if (f.name === "fridge") all.append(fridgeBase(), fixtureFrame(f));
    if (f.name === "toilet") all.append(toilet(), fixtureFrame(f));
    if (f.name === "basin") all.append(vanity(f), fixtureFrame(f));
    if (f.name === "shower") {
      const [x, z] = local(plan, f.at);
      const zone = plan.zones.find(q => q.wet && q.box[0]! < x && q.box[1]! > x && q.box[2]! < z && q.box[3]! > z);
      if (zone && zone.box[1]! - zone.box[0]! > 2) {
        fixed.append(hamper(), new Matrix4().setPosition(zone.box[0]! + .36, 0, zone.box[3]! - .35));
        const rail = new Pieces();
        laundry(rail, 0, .16, 1.98);
        fixed.append(rail, new Matrix4().makeRotationY(Math.PI).setPosition((zone.box[0]! + zone.box[1]!) / 2, 0, zone.box[3]!));
      }
    }
  }
  if (split) yield;
  const [dining, table] = flat.fixtures.filter(f => f.name === "dining-table");
  if (dining) diningWall(plan, dining, fixed);
  if (table) {
    const m = new Matrix4().makeRotationY(Math.PI / 2 - table.heading).setPosition(table.at[0]!, table.at[1]!, table.at[2]!);
    all.append(sittingRoom(table, unit), m.scale(new Vector3(unit, unit, unit)));
  }
  frontDoor(plan, fixed);
  if (split) yield;
  all.append(fixed, planMatrix(plan));
  const mesh: Mesh = all.mesh(material);
  const door = fridge && fridgeDoor(fridge, material);
  return { mesh, door };
}

// A portable battery with the short lead still plugged into the phone on the coffee table.
export function chargedPhone(p: Pieces): void {
  p.box(0x313336, -.186, .008, -.111, .067, .014, .124);
  p.box(0x42494e, -.186, .015, -.111, .063, .001, .107);
  p.box(0xb7bdbe, -.101, .011, .018, .053, .022, .095);
  p.add(new TubeGeometry(new CatmullRomCurve3([
    new Vector3(-.186, .008, -.05), new Vector3(-.181, .007, -.027),
    new Vector3(-.138, .003, -.011), new Vector3(-.123, .006, -.007), new Vector3(-.101, .01, -.029),
  ]), 16, .0022, 6), ceramic, 0, 0, 0);
}
