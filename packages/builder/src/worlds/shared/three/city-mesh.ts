// All city and interior models use metres, with Y up. Owner IDs refer to the design.
import type { Point } from "../layout/scene-camera.ts";
import type { RobotHardware } from "../layout/robot-hardware.ts";

// A colour, or a luminaire that keeps its colour by day and emits light after dusk.
export interface Lamp { hex: string; emissive: true }
export type Material = string | Lamp;
export interface Paint { css: string; rgb: [number, number, number]; emissive: boolean }
// One polygon: its corners, paint, the design id it belongs to and the agent figure it draws.
export interface MeshFace { points: Point[]; paint: Paint; owner: string | null; figure?: string; pavement?: boolean }
// The faces of one owner and their box, for picking.
export interface MeshOwner { faces: MeshFace[]; min: number[]; max: number[] }
export type Posture = "seated" | "working" | "standing" | "sleeping" | "riding";
// A robot furnished into a floor: drawn as a body by the scene painter instead of its figure.
export interface SeatedBody {
  id: string;
  hardware: RobotHardware;
  ink: number[];
  heading: number;
  scale: number;
  at: Point;
  posture: Posture;
}
type Face = (points: Point[], color: Material, light?: number) => void;
type Box = (x: number, y: number, z: number, w: number, h: number, d: number, color: Material, yaw?: number) => void;

// What a furnishing layout draws into: a whole mesh, or anchorsOnly when only seats matter.
export interface MeshSink {
  readonly faces: readonly MeshFace[];
  face: Face;
  ground(x: number, z: number, w: number, d: number, y: number, color: Material): void;
  box: Box;
  oval(x: number, y: number, z: number, rx: number, rz: number, color: Material, sides?: number): void;
  crown(x: number, y: number, z: number, r: number, h: number, color: Material): void;
  tag(id: string | null): void;
  figure(id: string | null | undefined): void;
}

export interface CityMesh extends MeshSink {
  readonly faces: MeshFace[];
  vertices: number[];
  owners: Map<string, MeshOwner>;
  figures: Map<string, [number, number][]>;
  robotBodies: SeatedBody[];
  // A body model's reach from its origin, set by the robot and vehicle builders for culling.
  radius?: number;
  surface(points: Point[], paint: Paint, id: string | null, figure?: string | null): void;
  roof(x: number, y: number, z: number, w: number, h: number, d: number, color: Material, wall: Material, hip?: number): void;
}

const colors = new Map<string, Paint>();
const lamps = new Map<string, Lamp>();
// A luminaire keeps its normal glass colour by day, and emits light after dusk.
export function illuminated(hex: string, on = true): Material {
  if (!on) return hex;
  let lamp = lamps.get(hex);
  if (!lamp) lamps.set(hex, (lamp = { hex, emissive: true }));
  return lamp;
}
// Seat lookup runs the same furnishing layout as the cutaway. A closed floor
// needs only its anchors, so none of its furniture polygons are allocated.
const skip = (): void => {};
export const anchorsOnly: MeshSink = Object.freeze({
  faces: Object.freeze([]), box: skip, ground: skip, crown: skip, oval: skip, face: skip, tag: skip, figure: skip,
});
function pigment(material: Material, light: number): Paint {
  const hex = typeof material === "string" ? material : material.hex, emissive = typeof material !== "string";
  const key = hex + "/" + light + (emissive ? "/lamp" : "");
  let paint = colors.get(key);
  if (!paint) {
    const n = parseInt(hex.slice(1), 16);
    const scaled = (v: number): number => Math.min(255, Math.round(v * light));
    const r = scaled(n >> 16), g = scaled((n >> 8) & 255), b = scaled(n & 255);
    colors.set(key, (paint = { css: "rgb(" + [r, g, b].join(",") + ")", rgb: [r / 255, g / 255, b / 255], emissive }));
  }
  return paint;
}

export function materialRgb(hex: Material): [number, number, number] {
  return pigment(hex, 1).rgb;
}

// Furniture can be compressed to fit a city shell. Bodies keep their proportions
// and the floor's vertical scale, facing their station in its projected position.
export function projectRobotBodies<T extends { at: Point; scale: number; heading: number }>(bodies: readonly T[],
  project: (point: Point) => Point, sx = 1, sy = 1, sz = 1): T[] {
  return bodies.map(body => ({
    ...body, at: project(body.at), scale: body.scale * sy,
    heading: sx === sz ? body.heading : Math.atan2(sz * Math.sin(body.heading), sx * Math.cos(body.heading)),
  }));
}

export function appendFloorMesh(target: CityMesh, source: CityMesh, project: (point: Point) => Point): void {
  for (const face of source.faces) target.surface(face.points.map(project), face.paint, face.owner, face.figure);
  target.robotBodies.push(...projectRobotBodies(source.robotBodies, project));
}

export function cityMesh(): CityMesh {
  const faces: MeshFace[] = [],
    vertices: number[] = [],
    owners = new Map<string, MeshOwner>(),
    figures = new Map<string, [number, number][]>();
  let owner: string | null = null,
    body: string | null = null;
  function face(points: Point[], color: Material, light = 1): void {
    surface(points, pigment(color, light), owner, body);
  }
  // A figure is the standing or seated body of one agent. Its triangles can be left out of a draw.
  function surface(points: Point[], paint: Paint, id: string | null, figure?: string | null): void {
    const polygon: MeshFace = { points, paint, owner: id };
    faces.push(polygon);
    if (figure) {
      polygon.figure = figure;
      const start = vertices.length / 6,
        spans = figures.get(figure) || [],
        last = spans.at(-1);
      const end = start + (points.length - 2) * 3;
      if (last && last[1] === start) last[1] = end;
      else spans.push([start, end]);
      figures.set(figure, spans);
    }
    if (id) {
      let item = owners.get(id);
      if (!item) owners.set(id, (item = { faces: [], min: [Infinity, Infinity, Infinity], max: [-Infinity, -Infinity, -Infinity] }));
      item.faces.push(polygon);
      for (const p of points)
        for (let j = 0; j < 3; j++) {
          item.min[j] = Math.min(item.min[j] ?? Infinity, p[j] ?? 0);
          item.max[j] = Math.max(item.max[j] ?? -Infinity, p[j] ?? 0);
        }
    }
    const [r, g, b] = paint.rgb;
    // A negative blue carries the lamp flag in the existing six-float vertex.
    const blue = paint.emissive ? -1 - b : b;
    const first = points[0];
    if (!first) return;
    for (let i = 1; i + 1 < points.length; i++)
      for (const p of [first, points[i], points[i + 1]]) if (p) vertices.push(...p, r, g, blue);
  }
  function ground(x: number, z: number, w: number, d: number, y: number, color: Material): void {
    face(
      [
        [x - w / 2, y, z - d / 2],
        [x + w / 2, y, z - d / 2],
        [x + w / 2, y, z + d / 2],
        [x - w / 2, y, z + d / 2],
      ],
      color,
    );
  }
  function box(x: number, y: number, z: number, w: number, h: number, d: number, color: Material, yaw = 0): void {
    const x0 = x - w / 2,
      x1 = x + w / 2,
      z0 = z - d / 2,
      z1 = z + d / 2;
    const c = Math.cos(yaw), s = Math.sin(yaw);
    const corner = (px: number, pz: number): Point => (yaw
      ? [x + c * (px - x) - s * (pz - z), y, z + s * (px - x) + c * (pz - z)] : [px, y, pz]);
    const b0 = corner(x0, z0), b1 = corner(x1, z0), b2 = corner(x1, z1), b3 = corner(x0, z1);
    const lift = (p: Point): Point => [p[0] ?? 0, y + h, p[2] ?? 0];
    const t0 = lift(b0), t1 = lift(b1), t2 = lift(b2), t3 = lift(b3);
    face([t0, t1, t2, t3], color);
    face([b3, b2, t2, t3], color, 0.85);
    face([b0, b1, t1, t0], color, 0.68);
    face([b0, b3, t3, t0], color, 0.73);
    face([b1, b2, t2, t1], color, 0.9);
  }
  function roof(x: number, y: number, z: number, w: number, h: number, d: number, color: Material, wall: Material, hip = 0): void {
    const a: Point = [x - w / 2, y, z - d / 2],
      b: Point = [x + w / 2, y, z - d / 2],
      c: Point = [x + w / 2, y, z + d / 2],
      e: Point = [x - w / 2, y, z + d / 2];
    const l: Point = [x - w / 2 + hip, y + h, z],
      r: Point = [x + w / 2 - hip, y + h, z];
    face([a, b, r, l], color, 0.73);
    face([e, c, r, l], color);
    face([a, e, l], hip ? color : wall, 0.79);
    face([b, c, r], hip ? color : wall, 0.9);
  }
  function oval(x: number, y: number, z: number, rx: number, rz: number, color: Material, sides = 10): void {
    face(
      Array.from({ length: sides }, (_, i): Point => [
        x + rx * Math.cos((i * 2 * Math.PI) / sides),
        y,
        z + rz * Math.sin((i * 2 * Math.PI) / sides),
      ]),
      color,
    );
  }
  function crown(x: number, y: number, z: number, r: number, h: number, color: Material): void {
    const steps = 7;
    const ring = (height: number, radius: number, twist: number): Point[] =>
      Array.from({ length: steps }, (_, i): Point => {
        const a = (i * 2 * Math.PI) / steps + twist;
        return [x + Math.cos(a) * radius, y + height, z + Math.sin(a) * radius * 0.87];
      });
    const base = ring(0, 0.58 * r, 0),
      middle = ring(0.44 * h, r, 0.23),
      top = ring(0.83 * h, 0.66 * r, 0.09);
    const at = (points: Point[], i: number): Point => points[i] ?? [x, y, z];
    for (let i = 0; i < steps; i++) {
      const next = (i + 1) % steps,
        light = 0.82 + 0.13 * Math.cos((i * 2 * Math.PI) / steps - 0.8);
      face([at(base, i), at(base, next), at(middle, next), at(middle, i)], color, light * 0.86);
      face([at(middle, i), at(middle, next), at(top, next), at(top, i)], color, light);
      face([at(top, i), at(top, next), [x, y + h, z]], color, light + 0.13);
    }
  }
  return {
    faces,
    vertices,
    owners,
    figures,
    robotBodies: [],
    face,
    surface,
    ground,
    box,
    roof,
    oval,
    crown,
    tag(id) {
      owner = id;
    },
    figure(id) {
      body = id || null;
    },
  };
}

// Vertex ranges of a mesh section that remain after the hidden figures are removed.
export function visibleSpans(figures: ReadonlyMap<string, readonly (readonly [number, number])[]> | null | undefined,
  hidden: Iterable<string> | null | undefined, first: number, end: number): [number, number][] {
  const cuts: (readonly [number, number])[] = [];
  for (const id of hidden || []) for (const span of figures?.get(id) || []) cuts.push(span);
  cuts.sort((a, b) => a[0] - b[0]);
  const spans: [number, number][] = [];
  let at = first;
  for (const [from, to] of cuts) {
    if (to <= at || from >= end) continue;
    if (from > at) spans.push([at, from]);
    at = Math.max(at, to);
  }
  if (at < end) spans.push([at, end]);
  return spans;
}
