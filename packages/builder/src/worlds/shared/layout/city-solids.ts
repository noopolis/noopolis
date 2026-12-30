// The solid geometry of city and interior models: polygons with their colour, owner and figure, and no GPU
// buffers. The live session reads it for clearance (waiting bays, stop shelters, lamps, visitor spaces);
// three/city-mesh.ts turns the same faces into vertex buffers for drawing. Metres, with Y up.
import { ancientFinishId, type AncientFinish, type AncientPaint, type AncientPalette } from "./ancient-paint.ts";
import { scaleRest, type RestTag } from "./home-place.ts";
import type { Point } from "./scene-camera.ts";
import type { RobotHardware } from "./robot-hardware.ts";

// A colour, or a luminaire that keeps its colour by day and emits light after dusk, or a window's view out (an outlook):
// what the glass shows of the world outside, lit by the daylight out there rather than the room's light.
export interface Lamp { hex: string; emissive: true; selfLit?: true }
export interface Outlook { hex: string; emissive: false; outlook: true }
export type Material = string | Lamp | Outlook | AncientPaint;
export interface Paint { finish?: AncientFinish; way?: number; css: string; rgb: [number, number, number]; emissive: boolean; selfLit?: true; outlook?: true }
// One polygon: its corners, paint, the design id it belongs to and the agent figure it draws. `shade`, a light per
// corner worked out ahead of time (room-light.ts), scales the paint at each corner.
export interface MeshFace { points: Point[]; paint: Paint; owner: string | null; figure?: string; pavement?: boolean; shade?: readonly number[] }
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
  rest?: RestTag | undefined;
}
type Face = (points: Point[], color: Material, light?: number, shade?: readonly number[]) => void;
type Box = (x: number, y: number, z: number, w: number, h: number, d: number, color: Material, yaw?: number) => void;

// What a furnishing layout draws into: whole solids, or anchorsOnly when only seats matter.
export interface MeshSink {
  readonly faces: readonly MeshFace[];
  face: Face;
  ground(x: number, z: number, w: number, d: number, y: number, color: Material): void;
  box: Box;
  oval(x: number, y: number, z: number, rx: number, rz: number, color: Material, sides?: number): void;
  crown(x: number, y: number, z: number, r: number, h: number, color: Material): void;
  tag(id: string | null): void;
  figure(id: string | null | undefined): void;
  // Records a kit fixture placed in it (interior-kit.ts), whether its model or its stand-in was drawn.
  fixture?(placed: PlacedFixture): void;
}

// A fixture of the interior kit where a furnishing put it: its feet, the way its front faces, its stretch, and the
// id its moving parts are drawn under (`<id>/on`, `<id>/off`), so a view can show it in use.
// `watch`: a screen, in use while someone sits within that many metres before it.
// Scale is x, y, z, then the optional vertical scale of the part above a seat.
export interface PlacedFixture { name: string; at: Point; heading: number; scale: readonly number[]; id?: string; watch?: number }

// A repeated solid sub-model recorded for GPU instancing in backdrop tiles (e.g. classical statues).
// Local origin is [0, 0, 0] with yaw 0; layout builds canonical geometry once per key and three/ instances it.
export interface SolidInstance {
  readonly key: string;
  readonly at: readonly [number, number, number];
  readonly yaw: number;
  readonly scale: number;
  readonly keepFar?: boolean;
  readonly buildNear: (target: CitySolids) => void;
  readonly buildFar?: (target: CitySolids) => void;
}

// A spatial culling bound for a contiguous vertex span [first, end) of a base CitySolids mesh (per place/district).
export interface SolidSpan {
  readonly box: readonly [number, number, number, number];
  readonly floor: number;
  readonly ceiling: number;
  readonly first: number;
  readonly end: number;
  readonly district?: string;
  // Left out of the picture: the map around the scene draws this place.
  hidden?: boolean;
  // A tower the Detailed look shows over the roofs however far it stands.
  skyline?: boolean;
}

// Recorded faces, grouped by owner, and the robots furnished among them.
export interface CitySolids extends MeshSink {
  finishes?: AncientPalette | undefined;
  instances?: SolidInstance[] | undefined;
  culledSpans?: SolidSpan[] | undefined;
  readonly faces: MeshFace[];
  owners: Map<string, MeshOwner>;
  robotBodies: SeatedBody[];
  fixtures: PlacedFixture[];
  // How many triangle corners the faces so far make: the drawn mesh's vertex index of the next face.
  readonly vertexCount: number;
  surface(points: Point[], paint: Paint, id: string | null, figure?: string | null, shade?: readonly number[]): void;
  roof(x: number, y: number, z: number, w: number, h: number, d: number, color: Material, wall: Material, hip?: number): void;
}

const colors = new Map<number, Paint>(), hexes = new Map<string, number>();
const lamps = new Map<string, Lamp>();
const selfLamps = new Map<string, Lamp>();
// A luminaire keeps its normal glass colour by day, and emits warm lamplight after dusk.
export function illuminated(hex: string, on = true): Material {
  if (!on) return hex;
  let lamp = lamps.get(hex);
  if (!lamp) lamps.set(hex, (lamp = { hex, emissive: true }));
  return lamp;
}
// A self-coloured luminaire (aviation beacons, architectural uplights, cool-white observation windows) emits its own hue after dusk.
export function selfLit(hex: string, on = true): Material {
  if (!on) return hex;
  let lamp = selfLamps.get(hex);
  if (!lamp) selfLamps.set(hex, (lamp = { hex, emissive: true, selfLit: true }));
  return lamp;
}
// The world outside seen through a window from indoors: by day as bright as out there, by night as dark.
const outlooks = new Map<string, Outlook>();
export function outlook(hex: string): Material {
  let view = outlooks.get(hex);
  if (!view) outlooks.set(hex, (view = { hex, emissive: false, outlook: true }));
  return view;
}
// Seat lookup runs the same furnishing layout as the cutaway. A closed floor
// needs only its anchors, so none of its furniture polygons are allocated.
const skip = (): void => {};
export const anchorsOnly: MeshSink = Object.freeze({
  faces: Object.freeze([]), box: skip, ground: skip, crown: skip, oval: skip, face: skip, tag: skip, figure: skip,
});
// Paints by kind and final colour: a face's light only scales its colour, so two lights that round to the same colour
// share one paint, and the cache stays as small as the colours drawn rather than growing with every face.
function pigment(material: Material, light: number, palette?: AncientPalette): Paint {
  const assignment = typeof material === "string" ? palette?.[material] : undefined;
  if (typeof assignment === "object") material = assignment;
  const hex = typeof material === "string" ? material : material.hex, emissive = typeof material !== "string" && material.emissive;
  const own = typeof material !== "string" && material.emissive && !!material.selfLit;
  const view = typeof material !== "string" && "outlook" in material;
  const finish = typeof assignment === "string" ? assignment
    : typeof material !== "string" && "finish" in material ? material.finish : undefined;
  const way = typeof material !== "string" && "way" in material ? material.way : undefined;
  let n = hexes.get(hex);
  if (n === undefined) hexes.set(hex, n = parseInt(hex.slice(1), 16));
  const scaled = (v: number): number => Math.min(255, Math.round(v * light));
  const r = scaled(n >> 16), g = scaled((n >> 8) & 255), b = scaled(n & 255);
  const key = (finish ? 3 + ancientFinishId[finish] : own ? 3 : emissive ? 2 : view ? 1 : 0) * 16777216 + r * 65536 + g * 256 + b + (way === undefined ? 0 : (way + 1) * 2 ** 30);
  let paint = colors.get(key);
  if (!paint) {
    const css = "rgb(" + r + "," + g + "," + b + ")", rgb: [number, number, number] = [r / 255, g / 255, b / 255];
    colors.set(key, (paint = finish ? { css, rgb, emissive, finish, ...(way !== undefined && { way }) } : own ? { css, rgb, emissive, selfLit: true } : view ? { css, rgb, emissive, outlook: true } : { css, rgb, emissive }));
  }
  return paint;
}

export function materialRgb(hex: Material): [number, number, number] {
  return pigment(hex, 1).rgb;
}

// Furniture can be compressed to fit a city shell. Bodies keep their proportions
// and the floor's vertical scale, facing their station in its projected position.
export function projectRobotBodies<T extends { at: Point; scale: number; heading: number; rest?: RestTag | undefined }>(bodies: readonly T[],
  project: (point: Point) => Point, sx = 1, sy = 1, sz = 1): T[] {
  return bodies.map(body => ({
    ...body, at: project(body.at), scale: body.scale * sy,
    heading: sx === sz ? body.heading : Math.atan2(sz * Math.sin(body.heading), sx * Math.cos(body.heading)),
    ...(body.rest && { rest: scaleRest(body.rest, sy) }),
  }));
}

export function appendFloorMesh(target: CitySolids, source: CitySolids, project: (point: Point) => Point): void {
  for (const face of source.faces) target.surface(face.points.map(project), face.paint, face.owner, face.figure, face.shade);
  target.robotBodies.push(...projectRobotBodies(source.robotBodies, project));
  target.fixtures.push(...source.fixtures.map((placed) => ({ ...placed, at: project(placed.at) })));
}

// The corners a polygon adds to a drawn mesh: a fan of triangles from its first point.
export const faceCorners = (points: readonly Point[]): number => points.length > 2 ? (points.length - 2) * 3 : 0;

export function citySolids(): CitySolids {
  const faces: MeshFace[] = [],
    owners = new Map<string, MeshOwner>();
  let owner: string | null = null,
    body: string | null = null,
    corners = 0;
  function face(points: Point[], color: Material, light = 1, shade?: readonly number[]): void {
    surface(points, pigment(color, light, solids.finishes), owner, body, shade);
  }
  // A figure is the standing or seated body of one agent. Its triangles can be left out of a draw.
  function surface(points: Point[], paint: Paint, id: string | null, figure?: string | null, shade?: readonly number[]): void {
    const polygon: MeshFace = { points, paint, owner: id };
    if (figure) polygon.figure = figure;
    if (shade) polygon.shade = shade;
    faces.push(polygon);
    corners += faceCorners(points);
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
  const fixtures: PlacedFixture[] = [];
  const solids: CitySolids = {
    faces,
    owners,
    robotBodies: [],
    fixtures,
    get vertexCount() {
      return corners;
    },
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
    fixture(placed) {
      fixtures.push(placed);
    },
  };
  return solids;
}
