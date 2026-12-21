import { illuminated } from "./city-mesh.ts";
import type { Material, MeshSink } from "./city-mesh.ts";
import type { Point, RobotHardware } from "../layout/index.ts";
import { alloy, capsule, graphite, instanceEnamel as enamel, panel, ringPoints, shell } from "./robot-body-geometry.ts";

const widths = [.241, .259, .241];
// Half the helmet's width across, in metres: where headwear sits.
export const helmetWidth = (head: number): number => widths[head] ?? .241;
const heights = [.174, .167, .184];
const corners = [.77, .31, .90];
const phosphors = ["#aff8df", "#fbd289", "#b3dfff"];
const eyeSizes: readonly (readonly [number, number])[] = [[.024, .035], [.025, .041], [.031, .028]];

export function drawHelmet(mesh: MeshSink, head: number): void {
  const width = widths[head] ?? .241, height = heights[head] ?? .174, y = .933;
  shell(mesh, "x", [
    [-.191, y + .011, 0, width * .68, height * .68],
    [-.162, y + .008, 0, width * .91, height * .94],
    [-.077, y, 0, width, height], [.075, y, 0, width, height],
    [.151, y - .003, 0, width * .95, height * .95], [.167, y - .003, 0, width * .83, height * .86],
  ], enamel, 16, corners[head] ?? .77);
}

export function drawEars(mesh: MeshSink, hardware: RobotHardware): void {
  const width = widths[hardware.head] ?? .241, tall = hardware.ears === 2;
  const [base, middle, tip] = tall ? [.029, .039, .025] : [.032, .040, .037];
  for (const side of [-1, 1]) {
    const z = side * (width + .007), outer = side * (width + .026);
    shell(mesh, "y", [
      [-.017, .873, z, .048, base], [-.016, .891, z, .054, middle],
      [-.021, .976, z, .050, middle], [-.021, .990, z, .037, tip],
    ], graphite, 8, .65);
    shell(mesh, "y", [
      [-.017, .879, outer, .041, .014], [-.009, .901, outer, .046, .026],
      [-.018, .970, outer, .046, .026], [-.022, tall ? 1.010 : .982, outer, .034, .015],
    ], enamel, 8, .71);
  }
}

const displays: Readonly<Record<"matrix" | "signal", readonly string[]>> = {
  matrix: [
    "...............",
    "..##.......##..",
    "..##.......##..",
    "...............",
    "....#.....#....",
    ".....#####.....",
    "...............",
  ],
  signal: [
    "...............",
    "......#........",
    "...#..#..#.....",
    ".#.##.##.##.#..",
    ".#############.",
    "...............",
    ".....#####.....",
  ],
};

function visor(mesh: MeshSink, y: number, width: number, square: boolean): void {
  shell(mesh, "x", [
    [.152, y, 0, width, .121], [.172, y, 0, width * 1.04, .128], [.183, y, 0, width, .122],
  ], graphite, 16, square ? .33 : .58);
  shell(mesh, "x", [
    [.181, y, 0, width * .96, .114], [.190, y, 0, width * .91, .111],
  ], "#203e42", 16, square ? .32 : .58);
  mesh.face([
    [.191, y + .087, -width * .67], [.191, y + .100, -width * .36],
    [.191, y + .099, width * .25], [.191, y + .091, width * .17],
  ], "#456166");
}

function disc(mesh: MeshSink, x: number, y: number, z: number, a: number, b: number, paint: Material, sides = 10): void {
  mesh.face(ringPoints(sides).map(([u, v]) => [x, y + b * v, z + a * u]), paint);
}

function optics(mesh: MeshSink, y: number, eye: number, twin: boolean, sensor: boolean): void {
  const [width, height] = eyeSizes[eye] ?? [.024, .035];
  for (const side of [-1, 1]) {
    const z = (twin ? .096 : .082) * side;
    if (twin && !sensor) {
      capsule(mesh, .189, y + .016, z, .090, .080, .054, graphite, 14);
      capsule(mesh, .202, y + .016, z, .075, .068, .025, alloy, 14);
      capsule(mesh, .207, y + .016, z, .062, .057, .010, "#244448", 14);
    }
    const x = sensor ? .226 : twin ? .209 : .194, eyeY = y + .012;
    disc(mesh, x, eyeY, z, width, height, illuminated("#b7eddb"));
    disc(mesh, x + .001, eyeY, z, width * .50, height * .57, "#24454a", 8);
    disc(mesh, x + .002, eyeY + .010, z - .005, .007, .007, "#f4ffed", 8);
  }
  const x = twin && !sensor ? .172 : .194, mouthY = twin ? .856 : .879;
  mesh.face([
    [x, mouthY + .005, -.034], [x, mouthY - .003, -.012], [x, mouthY - .004, .013], [x, mouthY + .004, .033],
    [x, mouthY - .003, .032], [x, mouthY - .011, .012], [x, mouthY - .011, -.012], [x, mouthY - .003, -.033],
  ], twin && !sensor ? graphite : "#90c6b9");
}

export function drawFace(mesh: MeshSink, hardware: RobotHardware, sensor = false): void {
  const { head, display, eye } = hardware, y = .935;
  const twin = head === 2 && display === "optics";
  if (!sensor && !twin) visor(mesh, y, (widths[head] ?? .241) * .84, head === 1);
  if (display === "optics") {
    optics(mesh, y, eye, twin, sensor);
    return;
  }
  const pattern = displays[display], light = illuminated(phosphors[eye] ?? "#aff8df");
  for (let row = 0; row < pattern.length; row++) {
    const line = pattern[row] ?? "";
    for (let col = 0; col < line.length; col++) {
      const paint = line[col] === "#" ? light : "#2b4949";
      panel(mesh, .1925, y + (.072 - row * .023), (col - 7) * .021, .014, .016, paint);
    }
  }
}

// One, two or three stems. Each tuple gives base Z, tip Z and stem length.
const aerials: readonly (readonly (readonly [number, number, number])[])[] = [
  [[.124, .160, .110]], [[-.12, -.167, .113]], [[0, .012, .144]], [[.123, .156, .079]],
  [[-.12, -.153, .145], [.12, .156, .101]],
  [[-.119, -.165, .115], [.128, .157, .115], [0, 0, .168]],
  [[-.12, -.153, .145], [.12, .156, .145]],
];

type Vec = readonly [number, number, number];

function stem(mesh: MeshSink, from: Vec, to: Vec, radius: number): void {
  const delta: Vec = [to[0] - from[0], to[1] - from[1], to[2] - from[2]], length = Math.hypot(...delta);
  const across: Vec = [0, -delta[2] / length, delta[1] / length], tangent: Vec = [1, 0, 0];
  const ring = (origin: Vec): Point[] => ringPoints(6).map(([u, v]): Point =>
    [0, 1, 2].map(i => (origin[i] ?? 0) + radius * ((tangent[i] ?? 0) * u + (across[i] ?? 0) * v)));
  const circles = [ring(from), ring(to)] as const;
  for (let i = 0; i < 6; i++) {
    const next = (i + 1) % 6;
    mesh.face([circles[0][i] ?? [], circles[0][next] ?? [], circles[1][next] ?? [], circles[1][i] ?? []], alloy, .79 + .15 * Math.cos(i));
  }
  mesh.face(circles[1], alloy);
}

export function drawAerial(mesh: MeshSink, style: number): void {
  for (const [baseZ, tipZ, length] of aerials[style] ?? []) {
    const x = -.053, y = 1.071 + length;
    stem(mesh, [-.034, 1.071, baseZ], [x, y, tipZ], style === 3 ? .014 : .009);
    shell(mesh, "y", [
      [x, y - .020, tipZ, .018, .018], [x, y, tipZ, .024, .024], [x, y + .015, tipZ, .014, .015],
    ], style === 3 ? enamel : graphite, 8, 1);
    shell(mesh, "y", [
      [x, y + .006, tipZ, .017, .017], [x, y + .016, tipZ, .007, .008],
    ], illuminated("#c4dfc8"), 6, 1);
  }
}
