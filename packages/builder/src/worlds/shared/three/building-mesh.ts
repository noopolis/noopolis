import { mountEntranceName } from "./city-signs.ts";
import { appendFloorMesh, cityMesh } from "./city-mesh.ts";
import type { CityMesh, MeshSink } from "./city-mesh.ts";
import { buildingFloor } from "../layout/building-floor.ts";
import { moveWalls } from "../layout/floor-architecture.ts";
import type { BuildingLayout } from "../layout/building-layout.ts";
import type { Point } from "../layout/scene-camera.ts";
import type { Point3 } from "../layout/interior-types.ts";
import { headRadii } from "../layout/mind-furniture.ts";
import { robotHead } from "./robot-head-mesh.ts";

function site(m: MeshSink, b: BuildingLayout): void {
  const { width: w, depth: d, summit } = b;
  const x = w / 2,
    z = d / 2;
  m.box(0, -0.8, 1.5, w + 6.7, 0.66, d + 8.4, "#776f63");
  m.box(0, -0.17, 1.5, w + 6.8, 0.24, d + 8.5, "#c9c6ad");
  m.ground(0, z + 4.35, w + 6.8, 2.7, 0.082, "#7c8985");
  m.box(0, 0.08, z + 2.96, w + 6.78, 0.16, 0.22, "#e3d9bf");
  for (let i = -x - 2.8; i < x + 2.8; i += 2.1) m.ground(i, z + 1.98, 0.033, 1.7, 0.081, "#a6a998");
  for (let i = -x - 2.1; i < x + 1.9; i += 4.4) m.ground(i, z + 4.36, 1.6, 0.075, 0.089, "#d6cfaf");
  const garden = (px: number, pz: number): void => {
    m.box(px, 0.08, pz, 1.65, 0.27, 1.65, "#d6c7a9");
    m.ground(px, pz, 1.47, 1.47, 0.36, "#899f79");
    m.box(px, 0.36, pz, 0.22, 1.2, 0.24, "#977a5f");
    m.crown(px, 1.02, pz, 1.13, 2.02, "#7ea184");
  };
  for (const px of [-x - 1.65, x + 1.65]) for (const pz of [-z * 0.72, z + 0.83]) garden(px, pz);
  for (const px of [-x * 0.63, x * 0.63]) {
    m.box(px, 0.12, z + 1.8, 1.66, 0.41, 0.42, "#75877c");
    m.box(px, 0.5, z + 1.8, 2.12, 0.15, 0.58, "#ac815c");
  }
  for (let i = 0; i < 3; i++)
    m.box(0, 0.08, z + 0.49 + i * 0.36, Math.min(w * 0.54, 5.8), 0.44 - i * 0.13, 0.52, "#e4d6b8");
  m.box(0, 0.08, 0, w + 0.63, 0.5, d + 0.61, summit ? "#bca380" : "#8d9b8e");
}

function facade(m: MeshSink, b: BuildingLayout, level: number): void {
  const { width: w, depth: d, story: h, summit } = b,
    y = 0.57 + level * h;
  const wall = summit ? "#d7c3a0" : "#a6b9ae",
    frame = summit ? "#e8d7b6" : "#d3d8c9";
  m.box(0, y, 0, w, h - 0.12, d, wall);
  for (const side of [-1, 1])
    for (const east of [false, true]) {
      const span = east ? d : w,
        normal = (east ? w : d) * 0.5;
      const panel = (t: number, v: number, out: number, wide: number, high: number, thick: number, col: string): void => {
        const pos = side * (normal + out);
        m.box(east ? pos : t, y + v, east ? t : pos, east ? thick : wide, high, east ? wide : thick, col);
      };
      const count = Math.max(3, Math.round(span / 2.25)),
        bay = span / count;
      for (let i = 0; i < count; i++) {
        const t = (i + 0.5) * bay - span / 2;
        const entry = level === 0 && !east && side === 1 && Math.abs(t) < 2.45;
        panel(t, entry ? 0.07 : 0.59, 0.034, bay - 0.21, entry ? 2.6 : 1.94, 0.085, "#587778");
        panel(
          t,
          entry ? 0.18 : 0.74,
          0.085,
          bay - 0.39,
          entry ? 2.32 : 1.57,
          0.055,
          i % 3 === 1 ? "#87a7a3" : "#91b2ad",
        );
        panel(t + bay * 0.22, 0.66, 0.124, 0.075, 1.88, 0.06, frame);
        if (summit) panel(t - bay * 0.44, 0.16, 0.15, 0.15, 2.8, 0.23, "#e5d5b8");
      }
    }
  m.box(0, y + h - 0.41, 0, w + 0.19, 0.25, d + 0.19, frame);
  m.box(0, y + h - 0.16, 0, w + 0.34, 0.16, d + 0.34, summit ? "#9b896d" : "#748d87");
}

export function upperFloor(m: CityMesh, b: BuildingLayout, index: number, yaw: number, plan: boolean) {
  const floor = buildingFloor(b, index, { yaw, plan });
  const y = 0.57 + index * b.story;
  const raise = (p: Point): Point3 => [p[0] ?? 0, y + (p[1] ?? 0), p[2] ?? 0];
  const move = <T extends { at: Point }>(node: T): T & { at: Point3 } => ({ ...node, at: raise(node.at) });
  appendFloorMesh(m, floor.mesh, raise);
  return {
    seats: floor.seats.map(move),
    labels: floor.labels.map(move),
    plenary: floor.plenary && raise(floor.plenary),
    stairs: floor.stairs && move(floor.stairs),
    walls: moveWalls(floor.walls, raise),
  };
}

export function buildingMesh(b: BuildingLayout, floor: number, yaw: number, plan = false) {
  const mesh = cityMesh();
  mesh.tag(b.root.id);
  if (b.mind) robotHead(mesh, b);
  else {
    site(mesh, b);
    mountEntranceName(mesh, b);
  }
  let coverFirst = 0,
    coverFace = 0;
  for (let i = 0; i < floor; i++) {
    coverFirst = mesh.vertexCount;
    coverFace = mesh.faces.length;
    facade(mesh, b, i);
  }
  const upper = upperFloor(mesh, b, floor, yaw, plan);
  return {
    mesh,
    coverFirst,
    coverFace,
    ...upper,
    floor,
    height: 0.57 + floor * b.story + (b.mind ? 6 : 2.35),
    bounds: b.mind ? mindBounds(b) : [-b.width / 2 - 3.4, b.width / 2 + 3.4, -b.depth / 2 - 2.7, b.depth / 2 + 5.72],
  };
}

function mindBounds(b: BuildingLayout): number[] {
  const [a, c] = headRadii(b);
  // Framing reaches below the cut so the face, neck and shoulders stay in view.
  return [-a - 2.6, a + 2.6, -c - 1.5, c + 9.5];
}
