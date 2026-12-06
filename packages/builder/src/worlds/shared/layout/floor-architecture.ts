import type { LocalFloor } from "./indoor-walk.ts";
import type { Point } from "./scene-camera.ts";
import type { MeshSink } from "./city-solids.ts";
import type { Contour, Edge, FloorStairs, FloorWalls, Point3 } from "./interior-types.ts";

// The tread hit areas, landings and cut wall edges have the same meaning in every view.
export function staircase(mesh: MeshSink, owner: string, x: number, y: number, z: number, index: number,
  count: number, scale = 1): FloorStairs | null {
  if (count < 2) return null;
  for (let step = 0; step < 7; step++) {
    const up = index === 0 || (index < count - 1 && step >= 3);
    mesh.tag("@stairs/" + (index + (up ? 1 : -1)));
    mesh.box(
      x + (step - 3) * 0.28 * scale,
      y,
      z,
      0.28 * scale,
      (0.12 + step * 0.14) * scale,
      1.14 * scale,
      "#aa9478",
    );
  }
  mesh.tag(owner);
  mesh.box(x, y + 0.95 * scale, z - 0.62 * scale, 2.12 * scale, 0.07 * scale, 0.07 * scale, "#687d74");
  return { index, at: [x, y + 1.05 * scale, z],
    foot: [x - .98 * scale, y, z], top: [x + .98 * scale, y + .96 * scale, z] };
}

export function floorFacing(yaw: number, plan: boolean | undefined): { frontX: number; frontZ: number } {
  const side = (n: number): number => (plan || Math.abs(n) < 0.025 ? 0 : Math.sign(n));
  return { frontX: side(Math.sin(yaw)), frontZ: side(Math.cos(yaw)) };
}

export const floorCoverOpacity = (position: number, index: number): number => Math.max(0, Math.min(1, position + 1 - index));

export function floorWalls(x: number, z: number, width: number, depth: number, sill: number, ceiling: number,
  partitions: readonly Edge[], frontX: number, frontZ: number): FloorWalls {
  const left = x - width / 2,
    right = x + width / 2,
    back = z - depth / 2,
    front = z + depth / 2;
  const perimeter: Point3[] = [
    [left, sill, back],
    [right, sill, back],
    [right, sill, front],
    [left, sill, front],
  ];
  const contours: Contour[] = [];
  function trace(a: Point3, b: Point3, exterior: boolean): void {
    contours.push({ exterior, corners: [a, [a[0], ceiling, a[2]], [b[0], ceiling, b[2]], b] });
  }
  for (const [a, b] of partitions) trace(a, b, false);
  if (frontX) {
    const side = frontX > 0 ? right : left;
    trace([side, sill, back], [side, sill, front], true);
  }
  if (frontZ) {
    const side = frontZ > 0 ? front : back;
    trace([left, sill, side], [right, sill, side], true);
  }
  return { perimeter, contours };
}

// A drawn floor as the walker routes read it. A floor without stairs or a hall aisle has none.
export function walkable(floor: { hallZ: number; aisle?: LocalFloor["aisle"] | null; passages: LocalFloor["passages"];
  stairs: LocalFloor["stairs"] | null; lifts?: LocalFloor["lifts"] }): LocalFloor {
  return { hallZ: floor.hallZ, aisle: floor.aisle ?? undefined, passages: floor.passages, stairs: floor.stairs ?? undefined,
    ...(floor.lifts?.length && { lifts: floor.lifts }) };
}

export function moveWalls(walls: { perimeter: readonly Point[]; contours: readonly { exterior: boolean; corners: readonly Point[] }[] },
  project: (point: Point) => Point): { perimeter: Point[]; contours: { exterior: boolean; corners: Point[] }[] } {
  return {
    perimeter: walls.perimeter.map(project),
    contours: walls.contours.map((w) => ({ ...w, corners: w.corners.map(project) })),
  };
}

export interface StairsAt { index: number; at: Point }
// A floor as the cut reads it: stairs, the layers it draws, and the layers it draws when covered.
export interface CutFloor<L> { stairs: StairsAt | null; layers: L[]; coverLayers?: L[]; outlineOpacity: number }

// The lower floor stays visible through the upper floor as its cover fades.
export function floorSection<L extends { alpha: number }, F extends CutFloor<L>>(position: number, read: (index: number) => F):
  { stairs: StairsAt | null; layers: L[]; walls: F[] } {
  const index = Math.floor(position),
    fraction = floorCoverOpacity(position, index + 1);
  const lower = read(index);
  if (!fraction) return { stairs: lower.stairs, layers: lower.layers, walls: [lower] };
  const upper = read(index + 1);
  return {
    stairs: lower.stairs &&
      upper.stairs && {
        index: Math.round(position),
        at: lower.stairs.at.map((start, i) => start + ((upper.stairs?.at[i] ?? 0) - start) * fraction),
      },
    layers: [
      ...lower.layers,
      ...(upper.coverLayers || upper.layers).map((layer) => ({ ...layer, alpha: layer.alpha * fraction })),
    ],
    walls: [
      { ...lower, outlineOpacity: lower.outlineOpacity * (1 - fraction) },
      { ...upper, outlineOpacity: upper.outlineOpacity * fraction },
    ],
  };
}
