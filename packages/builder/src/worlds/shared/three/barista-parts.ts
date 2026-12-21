// One immutable mesh per rigid part, shared across every pose and order.
// X points down the length of a link. Rotary joints cover its two ends.
import { croissant, illuminated, type MeshSink } from "../layout/index.ts";
import { cityMesh, type CityMesh } from "./city-mesh.ts";
import { ball, limb } from "./look-kit.ts";
import { finishTintedMesh, shell } from "./robot-body-geometry.ts";

const ink = "#1c2a33", rubber = "#29343a", chrome = "#bacad0", white = "#faf1db", mint = "#238e88";
const gold = "#de8a39", lamp = illuminated("#ffbc53"), glow = illuminated("#9cfaff");
const link = (m: MeshSink, r: number, colour: string): void => {
  limb(m, [0, 0, 0, r], [1, 0, 0, r], ink, 12);
  limb(m, [.13, 0, 0, r * 1.33], [.68, 0, 0, r * 1.14], colour, 12);
  limb(m, [.68, 0, 0, r * 1.16], [.74, 0, 0, r * 1.16], gold, 12);
  limb(m, [.75, 0, 0, r * .91], [.9, 0, 0, r * .91], chrome, 10);
};

const shapes = {
  trunk(m) {
    ball(m, 0, 0, 0, .135, .112, .187, ink, 16);
    shell(m, "y", [[0, .03, 0, .104, .12], [0, .12, 0, .09, .11], [0, .2, 0, .11, .14]], chrome, 14, .86);
    for (let i = 0; i < 3; i++) ball(m, 0, .083 + i * .039, 0, .108, .023, .134, rubber, 14);
    shell(m, "y", [[0, .14, 0, .115, .14], [0, .21, 0, .14, .164], [0, .4, 0, .154, .207], [0, .49, 0, .146, .204],
    [0, .54, 0, .11, .14], [0, .545, 0, .09, .105]], mint, 20, .73);
    ball(m, .127, .361, 0, .059, .139, .135, white, 16);
    ball(m, .18, .38, 0, .017, .056, .055, ink, 12);
    ball(m, .19, .38, 0, .013, .039, .037, lamp, 12);
    for (const z of [-.08, 0, .08]) m.box(-.148, .31, z, .012, .102, .016, ink);
    ball(m, 0, .57, 0, .081, .09, .081, rubber, 12);
  },
  head(m) {
    shell(m, "y", [[0, -.125, 0, .09, .114], [0, -.097, 0, .131, .154], [0, -.045, 0, .155, .171],
    [0, .06, 0, .155, .17], [0, .103, 0, .143, .152], [0, .133, 0, .091, .114], [0, .14, 0, .045, .055]], white, 20, .67);
    ball(m, .119, .009, 0, .066, .094, .155, ink, 20);
    for (const side of [-1, 1]) {
      ball(m, .182, .02, side * .057, .011, .036, .018, glow, 10);
      ball(m, 0, 0, side * .171, .071, .071, .026, chrome, 12);
      ball(m, 0, 0, side * .191, .044, .044, .012, mint, 12);
      ball(m, 0, 0, side * .202, .019, .019, .006, lamp);
    }
    m.box(.18, -.045, 0, .01, .007, .057, gold);
    m.box(-.12, -.008, 0, .04, .045, .235, mint);
  },
  hip(m) { ball(m, 0, 0, 0, .081, .078, .073, chrome, 12); },
  joint(m) { ball(m, 0, 0, 0, .063, .063, .063, rubber, 12); },
  leg(m) { link(m, .14, white); },
  shin(m) { link(m, .115, mint); },
  arm(m) { link(m, .102, white); },
  wrist(m) { link(m, .092, mint); },
  boot(m) {
    m.box(.031, -.091, 0, .261, .033, .144, ink);
    ball(m, .03, -.034, 0, .133, .05, .077, white, 12);
    ball(m, 0, 0, 0, .067, .063, .064, rubber, 12);
    m.box(.129, -.05, 0, .034, .018, .118, gold);
  },
  claw(m) {
    ball(m, -.02, 0, 0, .049, .043, .045, ink, 10);
    for (const side of [-1, 1]) {
      m.box(.018, -.016, side * .034, .073, .032, .016, chrome);
      m.box(.047, -.012, side * .026, .016, .024, .016, gold);
    }
  },
  filter(m) {
    ball(m, 0, 0, 0, .046, .023, .046, chrome, 12);
    m.oval(0, .021, 0, .039, .039, "#5b3324", 14);
    limb(m, [.025, 0, 0, .01], [.095, 0, 0, .014], chrome);
    limb(m, [.08, 0, 0, .019], [.202, 0, 0, .016], ink);
  },
  tamp(m) {
    ball(m, 0, .009, 0, .036, .009, .036, chrome, 12);
    ball(m, 0, .045, 0, .024, .04, .024, "#784129", 10);
  },
  jug(m) {
    shell(m, "y", [[0, 0, 0, .046, .046], [0, .026, 0, .054, .054], [0, .118, 0, .043, .043]], chrome, 14, .97);
    m.oval(0, .119, 0, .04, .04, white, 14);
    m.box(.059, .034, 0, .018, .063, .014, ink);
    m.box(-.047, .098, 0, .023, .024, .023, chrome);
  },
  cup(m) {
    m.oval(0, .004, 0, .064, .064, white, 16);
    shell(m, "y", [[0, .006, 0, .028, .028], [0, .022, 0, .037, .037], [0, .07, 0, .046, .046]], white, 16, .91);
    ball(m, 0, .043, .044, .012, .019, .018, white);
  },
  espresso(m) { m.oval(0, 0, 0, .044, .044, "#773617", 16); },
  foam(m) { m.oval(0, 0, 0, .042, .042, "#edcc92", 16); },
  heart(m) { for (const z of [-.009, .009]) m.oval(0, 0, z, .016, .013, white, 12); },
  cocoa(m) {
    for (let i = 0; i < 18; i++) {
      const r = .002 * i;
      m.oval(r * Math.cos(i * .6), 0, r * Math.sin(i * .6), .005, .005, "#8c4928", 6);
    }
  },
  grounds(m) { m.box(.5, -.029, 0, 1, .058, .058, "#572d18"); },
  milk(m) { m.box(.5, -.028, 0, 1, .056, .056, white); },
  steam(m) { ball(m, 0, 0, 0, .038, .06, .034, "#f8f2e7", 8); },
  pastry(m) { croissant(m, 0, 0, 0); },
  collar(m) {
    for (let i = 0; i < 16; i++) m.box(.096 * Math.cos(i * Math.PI / 8), 0, .096 * Math.sin(i * Math.PI / 8), .013, .018, .012, i ? chrome : lamp);
  },
} satisfies Record<string, (m: MeshSink) => void>;

export type BaristaPart = keyof typeof shapes;
const meshes = new Map<BaristaPart, CityMesh>();
export function baristaMesh(part: BaristaPart): CityMesh {
  let mesh = meshes.get(part);
  if (!mesh) {
    const sink = cityMesh();
    shapes[part](sink);
    meshes.set(part, mesh = finishTintedMesh(sink, 1.1));
  }
  return mesh;
}
