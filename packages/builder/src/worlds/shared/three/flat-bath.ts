import { Matrix4 } from "three";
import type { PlacedFixture } from "../layout/index.ts";
import { Pieces } from "./flat-utensils.ts";
import { bent } from "./flat-vessels.ts";

const china = 0xf2eee6, nickel = 0xa2b4c3, bone = 0xebe0cb;

export function toilet(): Pieces {
  const p = new Pieces();
  p.vessel(china, 0, .068, [[.01, .003], [.65, .003], [.685, .01], [.697, .021], [.68, .033],
    [.593, .047], [.55, .077], [.52, .139], [.53, .181], [.61, .22], [.8, .257], [.925, .3],
    [.99, .356], [1, .382], [.994, .399], [.95, .405], [.81, .405], [.79, .397],
    [.768, .36], [.67, .321], [.52, .289], [.29, .272], [.1, .271]], .182, .267);
  p.cylinder(0x9caead, 0, .272, .067, .055, .05, .003);
  p.eased(china, 0, .207, -.195, .264, .397, .21, .044);
  p.eased(china, 0, .593, -.242, .367, .354, .187, .039);
  p.eased(0xbcb9ab, 0, .768, -.242, .363, .006, .179, .003);
  p.eased(china, 0, .787, -.242, .379, .032, .204, .015);
  p.cylinder(nickel, 0, .805, -.242, .035, .034, .006);
  p.cylinder(0xdce3e0, 0, .81, -.242, .029, .029, .005);
  for (const x of [-.079, .079]) p.cylinder(nickel, x, .418, -.137, .014, .014, .05, 0, Math.PI / 2);
  p.vessel(bone, 0, .082, [[.74, .417], [.966, .417], [1, .422], [1, .436], [.966, .441],
    [.735, .441], [.696, .437], [.696, .422], [.74, .417]], .175, .252);
  p.vessel(china, 0, .082, [[.001, .448], [.97, .448], [.997, .454], [1, .461],
    [.984, .469], [.91, .473], [.56, .477], [.001, .479]], .18, .254);
  return p;
}

// Use the same horizontal scale and rim as the working basin. The back wall is 22 cm behind it.
export function vanity(f: PlacedFixture): Pieces {
  const p = new Pieces(), unit = f.scale[0]! / .75, scale = f.scale[1]! / unit;
  const front = .17, height = .86 * scale - .037;
  p.box(0x9b9380, 0, height / 2, -.012, .438, height, .339);
  for (const side of [-1, 1]) {
    p.eased(bone, .11 * side, height / 2 + .03, front, .218, height - .062, .021, .002);
    const x = .032 * side;
    for (const y of [height - .05, height - .14]) p.cylinder(nickel, x, y, .19, .005, .005, .022, Math.PI / 2);
    p.cylinder(nickel, x, height - .095, .201, .005, .005, .108);
  }
  p.eased(0x958672, 0, 1.49 * scale, -.16, .423, .766 * scale, .024, .009);
  p.eased(0xb0bec0, 0, 1.49 * scale, -.146, .407, .742 * scale, .006, .003);
  // A wall-mounted ledge above and to one side of the lever.
  const ledge = 1.142 * scale;
  p.box(0xa6bec0, .131, ledge - .005, -.116, .183, .01, .111);
  for (const x of [.067, .194]) p.box(nickel, x, ledge - .024, -.152, .012, .04, .066);
  p.vessel(0xb47e5d, .158, -.112, [[.001, ledge], [.03, ledge], [.036, ledge + .082],
    [.033, ledge + .083], [.027, ledge + .005], [.001, ledge + .005]], 1, 1);
  for (const side of [-1, 1]) {
    const x = .158 + side * .013;
    p.cylinder(side > 0 ? 0x41837b : 0xe9ddc9, x, ledge + .078, -.11, .004, .006, .14, 0, -.09 * side);
    p.box(china, x + .006 * side, ledge + .144, -.107, .008, .024, .009);
  }
  // The washcloth hangs over a return at the right side of the unit.
  bent(p, nickel, .005, [.225, height - .016, -.008], [.256, height - .016, -.008],
    [.262, height - .016, .017], [.262, height - .016, .141], [.252, height - .016, .15], [.223, height - .016, .15]);
  for (let i = 0; i < 13; i++) {
    const z = .025 + i * .009, x = .263 + .002 * Math.sin(i * 1.2), h = .241 + .006 * Math.cos(i * .6);
    p.box(0x648f94, x, height - .013 - h / 2, z, .02, h, .01);
    p.box(china, x + .01, height - h + .017, z, .002, .007, .01);
  }
  const fitted = new Pieces();
  fitted.append(p, new Matrix4().makeScale(unit / f.scale[0]!, 1 / scale, unit / f.scale[2]!));
  return fitted;
}

export function hamper(): Pieces {
  const p = new Pieces();
  p.vessel(0xaa7752, 0, 0, [[.001, .001], [.16, .001], [.205, .462], [.193, .462], [.152, .014], [.001, .014]], 1, 1);
  for (let i = 0; i <= 16; i++) p.ring(i % 3 ? 0xb88b60 : 0xd5a66f, 0, i * .028 + .008, 0, .16 + .0028 * i, .007);
  for (const s of [-1, 1]) {
    const x = s * .2;
    bent(p, bone, .009, [x, .45, -.062], [x, .51, 0], [x, .45, .062]);
  }
  p.round(0xeee7db, .028, .396, 0, .155, .083, .166);
  p.round(0x5c8183, -.054, .45, -.031, .123, .052, .09, -.12);
  return p;
}
