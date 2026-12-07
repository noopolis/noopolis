import { cityMesh } from "./city-mesh.ts";
import type { CityMesh, MeshOwner } from "./city-mesh.ts";
import type { AxisView, Point, ScreenPoint } from "../layout/scene-camera.ts";
import type { WalkFloor } from "../layout/indoor-walk.ts";
import type { CutawayPlace, Edge, Point3 } from "../layout/interior-types.ts";
import { floorFacing, floorWalls } from "../layout/floor-architecture.ts";
import { floorInWorld } from "../layout/city-floors.ts";
import type { FullWorldFloor } from "../layout/city-floors.ts";
import { inFootprint, wallEdges } from "../layout/footprint-geometry.ts";
import type { Point2 } from "../layout/footprint-geometry.ts";
import { frameBox, fromOrigin, toPlan, toWorld } from "../layout/place-frame.ts";
import type { PlaceFrame } from "../layout/place-frame.ts";

export function cutawayAmount(place: { kind: string; shell: { width: number; depth: number }; frame?: PlaceFrame | undefined } | null | undefined,
  camera: AxisView, streetScale = 0): number {
  if (!place || place.kind === "park") return 0;
  const box = place.frame && frameBox(place.frame);
  const [spanX, spanZ] = box ? [box[1] - box[0], box[3] - box[2]] : [place.shell.width, place.shell.depth];
  const width = Math.abs(camera.right[0]) * spanX + Math.abs(camera.right[2]) * spanZ;
  const span = camera.scale * width;
  const start = Math.max(streetScale * width, Math.min(105, camera.w * 0.24, camera.h * 0.27));
  const full = Math.max(start * 1.65, Math.min(235, camera.w * 0.53, camera.h * 0.6));
  const t = Math.max(0, Math.min(1, (span - start) / (full - start)));
  return t * t * (3 - 2 * t);
}


// Split a facade at an actual storey boundary. Each piece keeps its authored paint.
const coord = (p: Point, axis: number): number => p[axis] ?? 0;
function splitAt(points: Point[], y: number): [Point[], Point[]] {
  if (points.every((p) => coord(p, 1) <= y)) return [points, []];
  if (points.every((p) => coord(p, 1) >= y)) return [[], points];
  const below: Point[] = [],
    above: Point[] = [];
  let a = points.at(-1);
  for (const b of points) {
    if (a && ((coord(a, 1) < y && coord(b, 1) > y) || (coord(a, 1) > y && coord(b, 1) < y))) {
      const t = (y - coord(a, 1)) / (coord(b, 1) - coord(a, 1));
      const cross = [coord(a, 0) + (coord(b, 0) - coord(a, 0)) * t, y, coord(a, 2) + (coord(b, 2) - coord(a, 2)) * t];
      below.push(cross);
      above.push(cross);
    }
    if (coord(b, 1) <= y) below.push(b);
    if (coord(b, 1) >= y) above.push(b);
    a = b;
  }
  return [below, above];
}

interface Section {
  mesh: CityMesh;
  front: CityMesh;
  roof: CityMesh;
  groundCut?: { cavity: CityMesh; cap: CityMesh } | undefined;
  perimeter: Point3[];
  contours: { exterior: boolean; corners: Point3[] }[];
  stairs: WalkFloor["stairs"];
  id: string;
  first: number;
  end: number;
  inside: FullWorldFloor;
}

// Builds the 3D stencil cavity and far-side intact-street cap for an underground cutaway.
function undergroundGroundCut(frame: PlaceFrame, toward: Point2 | null): { cavity: CityMesh; cap: CityMesh } {
  const spec = frame.underground!;
  const ring = frame.rings[0] ?? [];
  const cavity = cityMesh(), cap = cityMesh();
  if (ring.length < 3) return { cavity, cap };
  const topY = spec.surfaceY + 0.08;
  const botY = spec.surfaceY - spec.depth - 0.25;
  const world = (p: Point2, y: number): Point3 => toWorld(frame, fromOrigin(frame, p, y));
  const topPts = ring.map((p) => world(p, topY));
  const botPts = ring.map((p) => world(p, botY));
  cavity.face(topPts, "#000000");
  cavity.face([...botPts].reverse(), "#000000");
  for (let i = 0; i < ring.length; i++) {
    const j = (i + 1) % ring.length;
    cavity.face([botPts[i]!, botPts[j]!, topPts[j]!, topPts[i]!], "#000000");
  }
  // Keep a narrow intact street overhang along the far edge (away from the camera) in 3/4 views.
  if (toward) {
    const [tx, tz] = toward;
    const dots = topPts.map((p) => (p[0] ?? 0) * tx + (p[2] ?? 0) * tz);
    const minD = Math.min(...dots), maxD = Math.max(...dots);
    const cutD = minD + (maxD - minD) * 0.16;
    const clipped: Point3[] = [];
    for (let i = 0; i < topPts.length; i++) {
      const a = topPts[i]!, b = topPts[(i + 1) % topPts.length]!;
      const da = dots[i]!, db = dots[(i + 1) % topPts.length]!;
      if (da <= cutD) clipped.push(a);
      if ((da < cutD && db > cutD) || (da > cutD && db < cutD)) {
        const t = (cutD - da) / (db - da);
        clipped.push([
          (a[0] ?? 0) + ((b[0] ?? 0) - (a[0] ?? 0)) * t,
          topY,
          (a[2] ?? 0) + ((b[2] ?? 0) - (a[2] ?? 0)) * t,
        ]);
      }
    }
    if (clipped.length >= 3) cap.face(clipped, "#000000");
  }
  return { cavity, cap };
}

// The facing a cut opens toward: the quarter of the compass for a grid building, an eighth of it for one at an
// angle, nothing from straight above.
function facingOf(place: CutawayPlace, yaw: number, plan: boolean): { key: string; frontX: number; frontZ: number; toward: Point2 | null } {
  const { frontX, frontZ } = floorFacing(yaw, plan);
  if (!place.frame) return { key: frontX + "/" + frontZ, frontX, frontZ, toward: null };
  if (plan) return { key: "plan", frontX, frontZ, toward: null };
  const sector = Math.round(yaw / (Math.PI / 8)), heading = sector * Math.PI / 8;
  return { key: "s" + sector, frontX, frontZ, toward: [Math.sin(heading), Math.cos(heading)] };
}

// The walls of a footprint floor: its outline at the sill and the outline of the facades that face the camera.
function footprintWalls(frame: PlaceFrame, sill: number, ceiling: number, partitions: readonly Edge[], toward: Point2 | null) {
  const ring = frame.rings[0] ?? [], at = (p: Point2, y: number): Point3 => toWorld(frame, fromOrigin(frame, p, y));
  const contours = partitions.map(([a, b]) => ({ exterior: false, corners: [a, [a[0], ceiling, a[2]], [b[0], ceiling, b[2]], b] as Point3[] }));
  for (const [a, b] of wallEdges(ring)) {
    const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (toward && length && facesToward(frame, [(b[1] - a[1]) / length, -(b[0] - a[0]) / length], toward))
      contours.push({ exterior: true, corners: [at(a, sill), at(a, ceiling), at(b, ceiling), at(b, sill)] });
  }
  return { perimeter: ring.map((p) => at(p, sill)), contours };
}

// Whether an outward normal (or offset vector) in the plan faces a world direction.
function facesToward(frame: PlaceFrame, [nx, nz]: Point2, [tx, tz]: Point2, minDot = .05): boolean {
  const c = Math.cos(frame.yaw), s = Math.sin(frame.yaw);
  return (c * nx - s * nz) * tx + (s * nx + c * nz) * tz > minDot;
}

// Where a face of the building's own solids stands: a roof or other flat face, a wall inside the footprint (between
// the parts of a building mapped in parts), an exterior protrusion outside the footprint ring (such as a bridge leg
// or portico), or an outer wall and the way its outside faces in the plan.
type Placing =
  | { kind: "flat" }
  | { kind: "inner" | "outer"; normal: Point2 }
  | { kind: "protruding"; normal: Point2; center: Point2 };
function placing(frame: PlaceFrame, points: readonly Point[]): Placing {
  const plan = points.map((p) => { const [x, y, z] = toPlan(frame, p); return [x - frame.x, y, z - frame.z]; });
  let nx = 0, ny = 0, nz = 0;
  plan.forEach((a, i) => {
    const b = plan[(i + 1) % plan.length]!;
    nx += (a[1]! - b[1]!) * (a[2]! + b[2]!);
    ny += (a[2]! - b[2]!) * (a[0]! + b[0]!);
    nz += (a[0]! - b[0]!) * (a[1]! + b[1]!);
  });
  const flat = Math.hypot(nx, nz);
  if (flat < 1e-9 || Math.abs(ny) > flat) return { kind: "flat" };
  const cx = plan.reduce((sum, p) => sum + p[0]!, 0) / plan.length, cz = plan.reduce((sum, p) => sum + p[2]!, 0) / plan.length;
  const ahead = inFootprint([cx + nx / flat * .1, cz + nz / flat * .1], frame.rings), behind = inFootprint([cx - nx / flat * .1, cz - nz / flat * .1], frame.rings);
  if (ahead && behind) {
    // Orient inner-shaft normals outward from the plan centre so camera-facing shaft walls can peel open.
    const out = cx * nx + cz * nz >= 0 ? 1 : -1;
    return { kind: "inner", normal: [out * nx / flat, out * nz / flat] };
  }
  if (!ahead && !behind) {
    const out = cx * nx + cz * nz >= 0 ? 1 : -1;
    return { kind: "protruding", normal: [out * nx / flat, out * nz / flat], center: [cx, cz] };
  }
  const out = ahead ? -1 : 1;
  return { kind: "outer", normal: [out * nx / flat, out * nz / flat] };
}

// How high the walls of an opened floor stand at most: a storey and a half, so a tall floor (a church's nave) shows
// its floor and furniture over the walls behind it.
const WALL_CAP = 2.2;

function section(place: CutawayPlace, floor: FullWorldFloor, owner: MeshOwner, facing: ReturnType<typeof facingOf>): Section {
  const { shell, x, z, frame } = place,
    { base, ceiling } = floor,
    { frontX, frontZ, toward } = facing;
  const open = cityMesh(),
    front = cityMesh(),
    roof = cityMesh();
  const halfW = shell.width / 2,
    halfD = shell.depth / 2,
    sill = base + 0.12 * floor.sy;
  const underground = frame?.underground;
  const walls = frame ? footprintWalls(frame, sill, underground ? underground.surfaceY : Math.min(ceiling, base + WALL_CAP), floor.partitions, toward)
    : floorWalls(x, z, shell.width, shell.depth, sill, ceiling, floor.partitions, frontX, frontZ);
  for (const face of owner.faces) {
    if (frame && underground) {
      // Underground station shell: keep street-level entrances intact, peel camera-facing earth walls down to sill,
      // and preserve far earth cross-section walls, utilities and concrete slabs up to street level.
      const minY = Math.min(...face.points.map((p) => coord(p, 1)));
      if (minY >= underground.surfaceY - 0.08) {
        open.surface(face.points, face.paint, place.id);
        continue;
      }
      const at = placing(frame, face.points);
      if (at.kind === "flat") {
        open.surface(face.points, face.paint, place.id);
        continue;
      }
      const near = !!toward && (
        facesToward(frame, at.normal, toward) ||
        (at.kind === "protruding" && facesToward(frame, at.center, toward, 0))
      );
      if (near) {
        const [lower, upper] = splitAt(face.points, sill);
        if (lower.length >= 3) open.surface(lower, face.paint, place.id);
        if (upper.length >= 3) front.surface(upper, face.paint, place.id);
      } else {
        open.surface(face.points, face.paint, place.id);
      }
      continue;
    }
    const [wall, above] = splitAt(face.points, ceiling);
    if (above.length >= 3) roof.surface(above, face.paint, place.id);
    if (wall.length < 3) continue;
    if (frame) {
      // The roofs of lower parts, the walls between parts and every wall above the cap lift away with the ceiling.
      const at = placing(frame, wall), cap = Math.min(ceiling, base + WALL_CAP);
      if (at.kind === "flat" || at.kind === "inner") {
        const [low, high] = splitAt(wall, sill);
        if (low.length >= 3) {
          // For buildings with vertical lift shafts, peel open the camera-facing side of shaft walls so riders stay visible.
          const peelShaft = at.kind === "inner" && !!frame.lifts?.length && !!toward && facesToward(frame, at.normal, toward);
          if (peelShaft) front.surface(low, face.paint, place.id);
          else open.surface(low, face.paint, place.id);
        }
        if (high.length >= 3) roof.surface(high, face.paint, place.id);
        continue;
      }
      const near = !!toward && (
        facesToward(frame, at.normal, toward) ||
        (at.kind === "protruding" && facesToward(frame, at.center, toward, 0))
      );
      const [lower, upper] = splitAt(wall, near ? sill : cap);
      if (lower.length >= 3) open.surface(lower, face.paint, place.id);
      if (upper.length >= 3) (near ? front : roof).surface(upper, face.paint, place.id);
      continue;
    }
    const near = (frontX && wall.every((p) => frontX * (coord(p, 0) - x) >= halfW - 0.16)) ||
      (frontZ && wall.every((p) => frontZ * (coord(p, 2) - z) >= halfD - 0.16));
    if (near) {
      const [lower, upper] = splitAt(wall, sill);
      if (lower.length >= 3) open.surface(lower, face.paint, place.id);
      if (upper.length >= 3) front.surface(upper, face.paint, place.id);
    } else open.surface(wall, face.paint, place.id);
  }
  for (const f of floor.faces) open.surface(f.points, f.paint, f.owner, f.figure);
  open.robotBodies.push(...floor.robotBodies);
  const groundCut = frame?.underground ? undergroundGroundCut(frame, toward) : undefined;
  return {
    mesh: open,
    front,
    roof,
    ...(groundCut && { groundCut }),
    ...walls,
    stairs: floor.stairs,
    id: place.id,
    first: shell.first,
    end: shell.end,
    inside: floor,
  };
}

export interface CutLayer { mesh: CityMesh; alpha: number; floor?: number }

// The solids of the buildings a cutaway can open, by id.
export interface CutawayOwners { owners: { get(id: string): MeshOwner | undefined } }

export function cutawayBuilder(street: CutawayOwners) {
  let building: CutawayPlace | undefined, sides: string | undefined;
  const floors = new Map<number, FullWorldFloor>(),
    models = new Map<number, Section>();
  // Lets go of the floors kept for a building that has closed for good.
  const forget = (id: string): void => {
    if (building?.id !== id) return;
    building = sides = undefined;
    floors.clear();
    models.clear();
  };
  return Object.assign((place: CutawayPlace | null | undefined, index: number, amount: number, yaw: number, plan = false) => {
    if (!place || amount <= 0) return null;
    const facing = facingOf(place, yaw, plan), key = facing.key;
    if (building !== place) {
      floors.clear();
      models.clear();
      building = place;
    }
    if (sides !== key) {
      models.clear();
      sides = key;
    }
    let floor = floors.get(index);
    if (!floor) floors.set(index, (floor = floorInWorld(place, index)));
    let model = models.get(index);
    if (!model) {
      const owner = street.owners.get(place.id);
      if (!owner) throw new Error("No street model for " + place.id);
      models.set(index, (model = section(place, floor, owner, facing)));
    }
    // First remove the ceiling, then let the near facades give way to their outline.
    const roofAlpha = Math.max(0, 1 - amount / 0.5),
      frontAlpha = Math.min(1, 2 * (1 - amount));
    const layers: CutLayer[] = [
      { mesh: model.mesh, alpha: 1, floor: index },
      { mesh: model.front, alpha: frontAlpha },
      { mesh: model.roof, alpha: roofAlpha },
    ];
    return {
      ...model,
      groundCut: amount > 0.35 ? model.groundCut : undefined,
      amount,
      outlineOpacity: 1 - frontAlpha,
      layers,
    };
  }, { forget });
}

// Pivoting on a new landmark must leave its current screen position unchanged.
export function pivotOn(camera: { w: number; h: number; project(point: Point): ScreenPoint },
  state: { orbitPan: { x: number; y: number }; cityAnchor: Point }, point: Point): void {
  const at = camera.project(point);
  state.orbitPan = { x: at.x - camera.w / 2, y: at.y - camera.h / 2 };
  state.cityAnchor = point;
}

export function zoomAt(state: { zoom: number; orbitPan: { x: number; y: number } }, next: number,
  camera: { w: number; h: number }, at?: { x: number; y: number }): void {
  const p = at || { x: camera.w / 2, y: camera.h / 2 };
  const ratio = next / state.zoom;
  state.orbitPan.x += (p.x - camera.w / 2 - state.orbitPan.x) * (1 - ratio);
  state.orbitPan.y += (p.y - camera.h / 2 - state.orbitPan.y) * (1 - ratio);
  state.zoom = next;
}
