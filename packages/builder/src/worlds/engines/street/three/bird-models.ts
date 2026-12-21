// The city's birds as a few small meshes, one per pose, so a flock draws as instances of four or five shapes: a
// feral pigeon standing, pecking and with its wings up or down, and a herring gull gliding or beating its wings. Local
// +X is the way the bird faces, +Y up, in metres from its feet (a gull's from its belly).
import { cityMesh, finishTintedMesh, type CityMesh, type Material, type MeshSink } from "../../../shared/three/index.ts";
import { flockModel, instanceEnamel } from "../../../shared/three/index.ts";

export type PigeonPose = "stand" | "peck" | "up" | "down";
export type GullPose = "glide" | "flap";

const NECK = "#5d786c", HEAD = "#6a707a", BAR = "#3c4048", BEAK = "#2a2a2a", FEET = "#c0584a";
const GULL = "#f2f2ee", GULL_WING = "#a9b1b8", TIP = "#1d1f22", GULL_BEAK = "#e3b23c";

// A flat wing from its root along the body's side out to its tip, `back` and `front` its chord along x.
function wing(m: MeshSink, side: number, root: readonly [number, number], tip: readonly [number, number], back: number, front: number,
  color: Material, tipColor?: Material): void {
  const [rz, ry] = root, [tz, ty] = tip, mz = (rz + tz) / 2, my = (ry + ty) / 2;
  const inner: [number, number, number][] = [[back, ry, side * rz], [front, ry, side * rz], [front * .8, my, side * mz], [back * .9, my, side * mz]];
  const outer: [number, number, number][] = [[back * .9, my, side * mz], [front * .8, my, side * mz], [front * .3, ty, side * tz], [back * .5, ty, side * tz]];
  m.face(inner, color, .85);
  m.face(outer, tipColor ?? color, .85);
}

function pigeon(m: MeshSink, pose: PigeonPose): void {
  const flying = pose === "up" || pose === "down", lift = flying ? .04 : 0;
  m.box(0, .07 + lift, 0, .2, .11, .12, instanceEnamel);
  m.box(-.15, .1 + lift, 0, .11, .025, .08, BAR);
  if (pose === "peck") {
    m.box(.12, .06, 0, .07, .07, .08, NECK);
    m.box(.17, .015, 0, .055, .05, .05, HEAD);
    m.box(.205, .005, 0, .025, .014, .014, BEAK);
  } else {
    m.box(.09, .14 + lift, 0, .07, .07, .085, NECK);
    m.box(.12, .2 + lift, 0, .06, .055, .055, HEAD);
    m.box(.155, .215 + lift, 0, .03, .015, .015, BEAK);
  }
  if (!flying) {
    for (const z of [-1, 1]) {
      m.box(.01, 0, z * .025, .015, .07, .015, FEET);
      m.box(-.02, .1, z * .062, .17, .07, .012, instanceEnamel);
      m.box(-.04, .12, z * .069, .1, .012, .004, BAR);
    }
    return;
  }
  for (const side of [-1, 1]) wing(m, side, [.05, .15], pose === "up" ? [.3, .36] : [.28, -.02], -.08, .07, instanceEnamel, BAR);
}

function gull(m: MeshSink, pose: GullPose): void {
  m.box(0, 0, 0, .44, .12, .13, GULL);
  m.box(.25, .04, 0, .1, .09, .09, GULL);
  m.box(.32, .06, 0, .06, .025, .025, GULL_BEAK);
  m.box(-.27, .05, 0, .12, .02, .12, GULL_WING);
  for (const side of [-1, 1]) wing(m, side, [.06, .1], pose === "flap" ? [.66, .38] : [.68, .16], -.1, .12, GULL_WING, TIP);
}

const meshes = new Map<string, CityMesh>();
const built = (key: string, draw: (m: MeshSink) => void): CityMesh => {
  let mesh = meshes.get(key);
  if (!mesh) {
    const m = cityMesh();
    draw(m);
    meshes.set(key, mesh = finishTintedMesh(m, .8));
  }
  return mesh;
};

export const pigeonMesh = (pose: PigeonPose, near = false): CityMesh =>
  flockModel("pigeon/" + pose, near) ?? built("pigeon/" + pose, (mesh) => { pigeon(mesh, pose); });
export const gullMesh = (pose: GullPose, near = false): CityMesh =>
  flockModel("gull/" + pose, near) ?? built("gull/" + pose, (mesh) => { gull(mesh, pose); });
