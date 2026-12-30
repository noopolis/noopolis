import { Matrix4, Vector3, type Mesh, type RawShaderMaterial } from "three";
import { FRIDGE_OPEN, type PlacedFixture } from "../layout/index.ts";
import { sinkBowl } from "./flat-vessels.ts";
import { Pieces } from "./flat-utensils.ts";

const bone = 0xf2eddd, sage = 0x829e92, seam = 0x4c4940, nickel = 0xb9c6c8, bronze = 0x937145;
const indigo = 0x35546a, ochre = 0xdd9b43, red = 0xb84938;

export function fixtureFrame(f: PlacedFixture): Matrix4 {
  const scale = new Vector3(f.scale[0], f.scale[1], f.scale[2]);
  return new Matrix4().makeRotationY(Math.PI / 2 - f.heading).scale(scale).setPosition(f.at[0]!, f.at[1]!, f.at[2]!);
}

function pull(p: Pieces, x: number, y: number, z: number, length: number, vertical = false) {
  const dx = vertical ? 0 : length / 2, dy = vertical ? length / 2 : 0;
  for (const sign of [-1, 1]) {
    p.cylinder(bronze, x + sign * dx, y + sign * dy, z + .016, .009, .009, .032, Math.PI / 2);
    p.cylinder(seam, x + sign * dx, y + sign * dy, z + .003, .013, .013, .006, Math.PI / 2);
  }
  p.cylinder(0x51514a, x, y, z + .031, .007, .007, length + .026, 0, vertical ? 0 : Math.PI / 2);
}

export const doorGap = .003;
const panel = .016;

function cupboard(p: Pieces, x: number, y: number, z: number, w: number, h: number, paint: number, ratio: number) {
  // Adjacent doors share one reveal. Only the horizontal dimensions stretch with the installed run.
  p.eased(paint, x, y, z - panel / 2, w - doorGap * ratio, h - doorGap, panel, .002);
}

export function kitchenModule(f: PlacedFixture, unit: number): Pieces {
  const p = new Pieces(), sink = f.name === "sink-60", hob = f.name === "cooker-60";
  const ratio = unit / f.scale[0]!, back = -.31, upper = back + .35 * unit / f.scale[2]!;
  // The slip behind the splashback seals the service recess between the two stretches of wall.
  p.box(0xf0e7d6, 0, 1.324, back - .045, .6, 2.648, .089);
  p.box(0xc8d7ce, 0, 1.21, back + .042, .6, .62, .012);
  if (hob) return p;
  const depth = upper - back - panel;
  p.box(0xd9d3c4, 0, 1.8, back + depth / 2, .599, .696, depth);
  p.box(0x887e6b, 0, 1.8, upper - panel - .002, .6, .697, .004);
  cupboard(p, 0, 1.8, upper, .6, .7, bone, ratio);
  pull(p, 0, 1.496, upper, .145);
  p.box(0x595344, 0, .051, -.035, .598, .102, .54);
  p.box(0x4c5d56, 0, .481, -.012, .6, .758, .604);
  const wood = 0xbb926a;
  if (sink) {
    for (const s of [-1, 1]) p.box(wood, .2705 * s, .88, 0, .059, .04, .62);
    p.box(wood, 0, .88, -.2515, .482, .04, .117);
    p.box(wood, 0, .88, .2655, .482, .04, .089);
    p.append(sinkBowl(), new Matrix4());
    for (const s of [-1, 1]) {
      cupboard(p, s * .15, .481, .306, .3, .758, sage, ratio);
      pull(p, s * .043, .749, .306, .118, true);
    }
  } else {
    p.box(wood, 0, .88, 0, .6, .04, .62);
    cupboard(p, 0, .408, .306, .6, .612, sage, ratio);
    cupboard(p, 0, .787, .306, .6, .146, sage, ratio);
    pull(p, .243, .595, .306, .14, true);
    pull(p, 0, .787, .306, .22);
  }
  p.eased(0xc59d74, 0, .88, .314, .6, .04, .01, .003);
  return p;
}

export function drainingBoard(): Pieces {
  const p = new Pieces();
  // Coated steel rails, a drain tray, four upright plates and a tea towel on the drawer.
  p.box(0x818b80, 0, .906, .104, .337, .012, .212);
  for (const side of [-1, 1]) {
    p.box(nickel, 0, .971, .104 + .1 * side, .326, .006, .006);
    for (const end of [-1, 1]) p.box(nickel, end * .16, .942, .104 + .1 * side, .006, .061, .006);
  }
  for (let i = 0; i < 7; i++) {
    const x = -.13 + i * .041;
    p.box(nickel, x, .927, .104, .004, .03, .198);
    if (i < 4) {
      p.cylinder(bone, x + .018, 1.003, .104, .09, .09, .011, 0, Math.PI / 2);
      p.cylinder(indigo, x + .018, 1.003, .104, .088, .088, .012, 0, Math.PI / 2);
      p.cylinder(bone, x + .018, 1.003, .104, .085, .085, .013, 0, Math.PI / 2);
    }
  }
  p.cylinder(0xad673f, .103, .96, .108, .041, .039, .096);
  p.box(bone, -.012, .645, .339, .151, .292, .012);
  p.box(bone, -.012, .789, .324, .151, .014, .039);
  for (let i = 0; i < 5; i++) p.box(i === 3 ? indigo : 0xe7d9bb, -.074 + .03 * i, .646, .347, .009, .291, .006);
  for (const y of [.52, .534]) p.box(indigo, -.012, y, .352, .15, .005, .003);
  return p;
}

export function loaf(): Pieces {
  const p = new Pieces();
  p.box(0x855733, .11, .911, .112, .266, .022, .155);
  p.round(0xc88237, .1, .95, .111, .117, .045, .055);
  for (let i = -2; i < 3; i++) {
    const x = i * .04;
    p.round(0xeec47c, .1 + x, .95 + .045 * Math.sqrt(1 - (x / .117) ** 2) - .005, .111, .009, .007, .03);
  }
  return p;
}

export function fridgeBase(): Pieces {
  const p = new Pieces();
  p.eased(0xe4e1d7, 0, .942, -.026, .6, 1.836, .607, .012);
  p.box(0x585956, 0, .027, -.015, .571, .054, .561);
  p.eased(bone, 0, .337, .304, .598, .6, .054, .008);
  p.box(0x878a85, 0, .639, .298, .594, .004, .043);
  pull(p, 0, .56, .32, .3);
  return p;
}

// Everything attached to the freezer door shares the kit hinge even when it swings outward.
export function fridgeDoor(f: PlacedFixture, material: RawShaderMaterial) {
  const p = new Pieces();
  p.eased(bone, -.3, .608, .026, .598, 1.216, .055, .009);
  pull(p, -.55, .46, .054, .36, true);
  p.box(bone, -.279, .674, .056, .182, .319, .002, .047);
  // A child's coloured-pencil sun, house, grass and two windows. No writing.
  p.round(ochre, -.33, .77, .058, .015, .024, .001);
  for (let i = 0; i < 8; i++) {
    const a = i * Math.PI / 4;
    p.box(ochre, -.33 + Math.sin(a) * .025, .77 + Math.cos(a) * .037, .058, .002, .014, .001, -a);
  }
  for (let i = 0; i < 6; i++) p.box(i % 2 ? sage : 0x74955a, -.28, .568 + i * .004, .058, .145, .003, .001, .04 * Math.sin(i));
  p.box(0xe7b87d, -.257, .625, .058, .076, .09, .001);
  for (const i of [-1, 1]) {
    p.box(red, -.257 + i * .024, .696, .059, .008, .076, .001, i * .72);
    p.box(indigo, -.257 + i * .021, .64, .06, .014, .023, .001);
  }
  p.box(bronze, -.257, .605, .059, .016, .05, .001);
  for (const [i, x] of [-.35, -.209, -.43, -.17].entries()) {
    p.cylinder([red, indigo, sage, ochre][i]!, x, [.81, .825, .966, .41][i]!, .06, .014, .014, .014, Math.PI / 2);
  }
  const mesh: Mesh = p.mesh(material);
  const closed = fixtureFrame(f).multiply(new Matrix4().makeTranslation(.3, .64, .28));
  const open = closed.clone().multiply(new Matrix4().makeRotationY(FRIDGE_OPEN));
  return { mesh, place(hidden?: ReadonlySet<string> | null) {
    mesh.matrixWorld.copy(hidden?.has(f.id + "/off") ? open : closed);
  } };
}
