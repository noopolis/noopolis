import { Matrix4, TubeGeometry, CatmullRomCurve3, Vector3, type Mesh, type RawShaderMaterial } from "three";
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

function frontDoor(plan: Plan, p: Pieces) {
  const door = doors(plan.walls).find(w => w.along[0] > .99 && w.length > 1.3);
  if (!door) return;
  const [x, z] = door.start;
  const pair = new Pieces();
  shoe(pair, -.19, .23, teal);
  shoe(pair, -.323, .25, 0x285e5a);
  p.append(pair, new Matrix4().setPosition(x, 0, z));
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

export function household(flat: OpenFlat, plan: Plan, material: RawShaderMaterial) {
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
        all.append(loaf(), matrix);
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
  const table = flat.fixtures.filter(f => f.name === "dining-table")[1];
  if (table) {
    const m = new Matrix4().makeRotationY(Math.PI / 2 - table.heading).setPosition(table.at[0]!, table.at[1]!, table.at[2]!);
    all.append(sittingRoom(table, unit), m.scale(new Vector3(unit, unit, unit)));
  }
  frontDoor(plan, fixed);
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
  p.cylinder(0x8db6a9, .113, .051, -.161, .03, .03, .102);
  p.cylinder(ceramic, .113, .052, -.161, .031, .031, .045);
  p.cylinder(teal, .113, .115, -.161, .012, .012, .027);
  p.box(ceramic, .125, .132, -.161, .045, .008, .013);
}
