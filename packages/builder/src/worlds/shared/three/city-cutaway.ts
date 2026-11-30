import { cityMesh } from "./city-mesh.ts";
import type { CityMesh, MeshOwner } from "./city-mesh.ts";
import type { AxisView, Point, ScreenPoint } from "../layout/scene-camera.ts";
import type { WalkFloor } from "../layout/indoor-walk.ts";
import type { CutawayPlace, Point3 } from "../layout/interior-types.ts";
import { floorFacing, floorWalls } from "../layout/floor-architecture.ts";
import { floorInWorld } from "../layout/city-floors.ts";
import type { FullWorldFloor } from "../layout/city-floors.ts";

export function cutawayAmount(place: { kind: string; shell: { width: number; depth: number } } | null | undefined,
  camera: AxisView, streetScale = 0): number {
  if (!place || place.kind === "park") return 0;
  const width = Math.abs(camera.right[0]) * place.shell.width + Math.abs(camera.right[2]) * place.shell.depth;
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
  perimeter: Point3[];
  contours: { exterior: boolean; corners: Point3[] }[];
  stairs: WalkFloor["stairs"];
  id: string;
  first: number;
  end: number;
  inside: FullWorldFloor;
}

function section(place: CutawayPlace, floor: FullWorldFloor, owner: MeshOwner, frontX: number, frontZ: number): Section {
  const { shell, x, z } = place,
    { base, ceiling } = floor;
  const open = cityMesh(),
    front = cityMesh(),
    roof = cityMesh();
  const halfW = shell.width / 2,
    halfD = shell.depth / 2,
    sill = base + 0.12 * floor.sy;
  const walls = floorWalls(x, z, shell.width, shell.depth, sill, ceiling, floor.partitions, frontX, frontZ);
  for (const face of owner.faces) {
    const [wall, above] = splitAt(face.points, ceiling);
    if (above.length >= 3) roof.surface(above, face.paint, place.id);
    if (wall.length < 3) continue;
    const near =
      (frontX && wall.every((p) => frontX * (coord(p, 0) - x) >= halfW - 0.16)) ||
      (frontZ && wall.every((p) => frontZ * (coord(p, 2) - z) >= halfD - 0.16));
    if (near) {
      const [lower, upper] = splitAt(wall, sill);
      if (lower.length >= 3) open.surface(lower, face.paint, place.id);
      if (upper.length >= 3) front.surface(upper, face.paint, place.id);
    } else open.surface(wall, face.paint, place.id);
  }
  for (const f of floor.faces) open.surface(f.points, f.paint, f.owner, f.figure);
  open.robotBodies.push(...floor.robotBodies);
  return {
    mesh: open,
    front,
    roof,
    ...walls,
    stairs: floor.stairs,
    id: place.id,
    first: shell.first,
    end: shell.end,
    inside: floor,
  };
}

export interface CutLayer { mesh: CityMesh; alpha: number; floor?: number }

export function cutawayBuilder(street: { owners: ReadonlyMap<string, MeshOwner> }) {
  let building: CutawayPlace | undefined, sides: string | undefined;
  const floors = new Map<number, FullWorldFloor>(),
    models = new Map<number, Section>();
  return (place: CutawayPlace | null | undefined, index: number, amount: number, yaw: number, plan = false) => {
    if (!place || amount <= 0) return null;
    const { frontX, frontZ } = floorFacing(yaw, plan);
    const key = frontX + "/" + frontZ;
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
      models.set(index, (model = section(place, floor, owner, frontX, frontZ)));
    }
    // First remove the ceiling, then let the near facades give way to their outline.
    const roofAlpha = Math.max(0, 1 - amount / 0.5),
      frontAlpha = Math.min(1, 2 * (1 - amount));
    const layers: CutLayer[] = [
      { mesh: model.mesh, alpha: 1, floor: index },
      { mesh: model.front, alpha: frontAlpha },
      { mesh: model.roof, alpha: roofAlpha },
    ];
    return { ...model, amount, outlineOpacity: 1 - frontAlpha, layers };
  };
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
