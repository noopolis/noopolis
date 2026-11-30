// The summit hall: every floor of the building drawn as its own deck, set apart so all of them show at
// once. Decks are separate only for presentation; rooms keep their original group and member ids.
import { isometric } from "@noopolis/model";
import type { BuildingLayout } from "../../../shared/layout/building-layout.ts";
import type { Point } from "../../../shared/layout/scene-camera.ts";
import { buildingMesh, upperFloor } from "../../../shared/canvas2d/building-mesh.js";
import { appendFloorMesh, cityMesh } from "../../../shared/canvas2d/city-mesh.js";
import { moveWalls } from "../../../shared/canvas2d/floor-architecture.js";
import { corners, frameOf, type Point3 } from "../layout/summit-frames.ts";
import type { Deck, FloorScene, Level, RoomLabel, SceneMesh, Seat, Stairs, SummitScene, Walls } from "./scene-types.ts";

type Move = (point: Point) => Point;
interface Furnished { mesh: SceneMesh; labels: RoomLabel[]; seats: Seat[]; walls: Walls; stairs: Stairs | null; plenary?: Point | null | undefined }
const floorScene: (b: BuildingLayout, floor: number, yaw: number, plan?: boolean) => FloorScene = buildingMesh;
const furnishUpper: (mesh: SceneMesh, b: BuildingLayout, index: number, yaw: number, plan: boolean) => Omit<Furnished, "mesh"> = upperFloor;
const emptyMesh: () => SceneMesh = cityMesh;
const append: (target: SceneMesh, source: SceneMesh, move: Move) => void = appendFloorMesh;
const shiftWalls: (walls: Walls, move: Move) => Walls = moveWalls;

export function summitScene(b: BuildingLayout, yaw: number, plan: boolean, narrow: boolean): SummitScene {
  const mesh = emptyMesh(), labels: RoomLabel[] = [], seats: Seat[] = [], decks: Deck[] = [], levels: Level[] = [];
  const points: Point3[] = [];
  const c = Math.SQRT1_2, pitch = isometric.tilt;
  const span = (b.width + b.depth + 6) * c, rise = span * Math.sin(pitch) + 3;
  const stride = narrow ? 1 : Math.max(1, Math.ceil(Math.sqrt(b.floors.length)));
  let plenary: Point | undefined;
  b.floors.forEach((_, index) => {
    const base = index * b.story + 0.57;
    const col = index % stride, row = Math.floor(index / stride);
    const ax = plan ? col * (b.width + 6) : (col + (narrow ? 0 : row * 0.26)) * span * 0.98;
    const ay = plan ? row * (b.depth + 8) : -(row * (narrow ? 1.11 : 1.06) + col * 0.31) * rise;
    const travel = (ay + index * b.story * Math.cos(pitch)) / Math.sin(pitch);
    const dx = plan ? ax : (ax - travel) * c, dz = plan ? ay : (ax + travel) * c;
    const move: Move = ([x = 0, y = 0, z = 0]) => [x + dx, y, z + dz];
    let part: Furnished;
    if (index === 0) part = floorScene(b, 0, yaw, plan);
    else {
      const upper = emptyMesh();
      part = { mesh: upper, ...furnishUpper(upper, b, index, yaw, plan) };
    }
    const first = mesh.vertices.length / 6, faceStart = mesh.faces.length;
    append(mesh, part.mesh, move);
    levels.push({
      layer: { mesh, first, faceStart, end: mesh.vertices.length / 6, faceEnd: mesh.faces.length },
      walls: shiftWalls(part.walls, move),
      stairs: part.stairs && { ...part.stairs, at: move(part.stairs.at) },
    });
    for (const l of part.labels) labels.push({ ...l, at: move(l.at), center: move([l.room.x, base + 0.58, l.room.z]) });
    for (const seat of part.seats) seats.push({ ...seat, at: move(seat.at) });
    const label = move([-b.width * 0.5 - 0.65, base + 0.2, (narrow ? -1 : 1) * (b.depth * 0.5 + 0.45)]);
    decks.push({ key: "@floor/" + index, index, label });
    if (part.plenary) plenary = move(part.plenary);
    points.push(...corners(dx, dz + (index ? 0 : 1.5), b.width / 2 + (index ? 0.45 : 3.55), b.depth / 2 + (index ? 0.6 : 4.4),
      base - (index ? 0.24 : 1.4), base + 2.85));
  });
  const frame = frameOf(points);
  return {
    mesh, labels, seats, plenary,
    layout: [plan, narrow, b.floors.length].join("/"),
    decks: b.floors.length > 1 ? decks : [],
    levels, frame, ...frame,
  };
}
