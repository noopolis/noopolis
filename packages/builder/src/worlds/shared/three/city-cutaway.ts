import { cityMesh, largeFloorFaces } from "./city-mesh.ts";
import type { CityMesh, MeshOwner } from "./city-mesh.ts";
import type {
  AxisView, Point, ScreenPoint, WalkFloor, CutawayPlace, Edge, Point3, FullWorldFloor, Point2, PlaceFrame, KitDetail,
} from "../layout/index.ts";
import {
  floorFacing, floorWalls, floorInWorld, floorInWorldInSteps, wallEdges, frameBox, fromOrigin, toWorld,
  interiorKitVersion, useKitDetail,
} from "../layout/index.ts";
import { placedPieces, placing } from "./city-cutaway-placing.ts";
import { requestInteriorKit } from "./interior-kit-files.ts";
import { isSoftwareWebGl } from "./quality.ts";
import { finishSteps, type WorkSteps } from "../../core/index.ts";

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

// Builds the 2D ground-plane stencil opening for an underground cutaway so backdropGround skips the exact
// excavation rim without leaking stencil masks under adjacent buildings.
function undergroundGroundCut(frame: PlaceFrame): { cavity: CityMesh; cap: CityMesh } {
  const spec = frame.underground!;
  const ring = frame.rings[0] ?? [];
  const cavity = cityMesh(), cap = cityMesh();
  if (ring.length < 3) return { cavity, cap };
  const topY = spec.surfaceY + 0.08;
  const topPts = ring.map((p) => toWorld(frame, fromOrigin(frame, p, topY)));
  cavity.face(topPts, "#000000");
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

// How high the walls of an opened floor stand at most: a storey and a half, so a tall floor (a church's nave) shows
// its floor and furniture over the walls behind it.
const WALL_CAP = 2.2;
// How far in front of a building's middle a wall stands to count as on the camera's side.
const FRONT_HALF = .05;

// A landmark's shell has thousands of faces: the cut goes through them a few hundred a step.
const SECTION_FACES = 400;

function* sectionInSteps(place: CutawayPlace, floor: FullWorldFloor, owner: MeshOwner, facing: ReturnType<typeof facingOf>): WorkSteps<Section> {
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
  const custom = frame?.fixtures?.[floor.index];
  const customFloor = !!custom?.replacesFloor;
  const walls = frame
    ? underground
      ? { perimeter: [], contours: [] }
      : footprintWalls(frame, sill, Math.min(ceiling, base + WALL_CAP), customFloor ? [] : floor.partitions, toward)
    : floorWalls(x, z, shell.width, shell.depth, sill, ceiling, floor.partitions, frontX, frontZ);
  const cutBottom = base - 0.55;
  const clearPanes = frame?.fixtures?.[floor.index]?.balconies?.length;
  let cut = 0;
  for (const face of owner.faces) {
    if (++cut % SECTION_FACES === 0) yield;
    if (clearPanes && face.figure?.startsWith("glass:") && face.points.every(p => coord(p, 1) > base && coord(p, 1) < ceiling)) {
      roof.surface(face.points, face.paint, place.id);
      continue;
    }
    if (frame && underground) {
      // Underground station shell: clip earth walls cleanly at this level's cut depth, peel camera-facing earth walls
      // down to the cut floor, and keep far earth strata walls, utilities and concrete trims visible up to street level.
      const minY = Math.min(...face.points.map((p) => coord(p, 1)));
      if (minY >= underground.surfaceY - 0.08) {
        open.surface(face.points, face.paint, place.id);
        continue;
      }
      const [, clipped] = splitAt(face.points, cutBottom);
      if (clipped.length < 3) continue;
      const at = placing(frame, clipped);
      if (at.kind === "flat") {
        open.surface(clipped, face.paint, place.id);
        continue;
      }
      const near = !!toward && (
        facesToward(frame, at.normal, toward) ||
        (at.kind === "protruding" && facesToward(frame, at.center, toward, 0))
      );
      if (near) {
        const [lower, upper] = splitAt(clipped, sill);
        if (lower.length >= 3) open.surface(lower, face.paint, place.id);
        if (upper.length >= 3) front.surface(upper, face.paint, place.id);
      } else {
        open.surface(clipped, face.paint, place.id);
      }
      continue;
    }
    const [wall, above] = splitAt(face.points, ceiling);
    if (above.length >= 3) roof.surface(above, face.paint, place.id);
    if (wall.length < 3) continue;
    if (frame) {
      // The roofs of lower parts, the walls between parts and every wall above the cap lift away with the ceiling.
      const cap = Math.min(ceiling, base + WALL_CAP);
      for (const { points: piece, at } of placedPieces(frame, face.points, wall)) {
        if (at.kind === "flat" || at.kind === "inner") {
          const [low, high] = splitAt(piece, sill);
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
        const [lower, upper] = splitAt(piece, near ? sill : cap);
        if (lower.length >= 3) open.surface(lower, face.paint, place.id);
        if (upper.length >= 3) (near ? front : roof).surface(upper, face.paint, place.id);
      }
      continue;
    }
    // The camera's side of the building opens down to the sill: its front wall, and anything standing wholly in its
    // front half, such as the facade of a civic building set back inside its lot, which would hide the room.
    const near = (frontX && wall.every((p) => frontX * (coord(p, 0) - x) >= Math.min(halfW - 0.16, FRONT_HALF))) ||
      (frontZ && wall.every((p) => frontZ * (coord(p, 2) - z) >= Math.min(halfD - 0.16, FRONT_HALF)));
    if (near) {
      const [lower, upper] = splitAt(wall, sill);
      if (lower.length >= 3) open.surface(lower, face.paint, place.id);
      if (upper.length >= 3) front.surface(upper, face.paint, place.id);
    } else open.surface(wall, face.paint, place.id);
  }
  let inside = floor;
  if (customFloor && frame && custom) {
    const customBase = frame.levels[floor.index] ?? base;
    const into = (p: readonly number[]): Point3 => toWorld(frame, [frame.x + (p[0] ?? 0), customBase + (p[1] ?? 0), frame.z + (p[2] ?? 0)]);
    const customFaces = custom.cutawayFaces ? custom.cutawayFaces() : custom.faces;
    for (let i = 0; i < customFaces.length; i++) {
      if (i && i % SECTION_FACES === 0) yield;
      const f = customFaces[i]!;
      open.surface(f.points.map(into), f.paint, f.owner ?? place.id, f.figure, f.shade);
    }
    inside = {
      ...floor,
      fixtures: [],
      labels: custom.labels.map((label) => ({ name: label.name, at: into(label.at) })),
    };
  } else {
    for (const f of floor.faces) open.surface(f.points, f.paint, f.owner, f.figure, f.shade);
    open.robotBodies.push(...floor.robotBodies);
  }
  const groundCut = frame?.underground ? undergroundGroundCut(frame) : undefined;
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
    inside,
  };
}

export interface CutLayer { mesh: CityMesh; alpha: number; floor?: number; indoor?: boolean }

// The solids of the buildings a cutaway can open, by id.
export interface CutawayOwners { owners: { get(id: string): MeshOwner | undefined } }

// The time a frame gives to building floors before the cut shows them, checked every so many faces' buffers.
const FLOOR_SLICE_MS = 6, FACES_A_SLICE = 1500;
// Software rendering takes seconds a frame: 6 ms of each would keep a big floor waiting for minutes.
const SOFTWARE_FLOOR_SLICE_MS = 250;

export function cutawayBuilder(street: CutawayOwners, now = () => globalThis.performance.now(), software = isSoftwareWebGl()) {
  let building: CutawayPlace | undefined, sides: string | undefined, kit = interiorKitVersion();
  const floors = new Map<number, FullWorldFloor>(),
    models = new Map<number, Section>(), pending = new Map<number, WorkSteps<FullWorldFloor>>(),
    cutting = new Map<number, WorkSteps<Section>>();
  let detail: KitDetail = "near";
  const layout = <T>(build: () => T): T => {
    const previous = useKitDetail(detail);
    try { return build(); } finally { useKitDetail(previous); }
  };
  // Detail changes replace triangles, not the placements used by the open room and its residents.
  const placements = new Map<number, NonNullable<FullWorldFloor["fixtures"]>>();
  const save = (index: number, floor: FullWorldFloor): void => {
    if (floor.beds.length && floor.fixtures) {
      const known = placements.get(index);
      if (known) floor.fixtures = known;
      else placements.set(index, floor.fixtures);
    }
    floors.set(index, floor);
  };
  const clearMeshes = (): void => {
    floors.clear();
    models.clear();
    cutting.clear();
    pending.clear();
  };
  const adopt = (place: CutawayPlace): void => {
    requestInteriorKit();
    if (building === place && kit === interiorKitVersion()) return;
    kit = interiorKitVersion();
    building = place;
    placements.clear();
    clearMeshes();
  };
  const forget = (id: string): void => {
    if (building?.id !== id) return;
    building = sides = undefined;
    placements.clear();
    clearMeshes();
  };
  const facingFor = (place: CutawayPlace, yaw: number, plan: boolean): ReturnType<typeof facingOf> => {
    const facing = facingOf(place, yaw, plan);
    adopt(place);
    if (sides !== facing.key) {
      models.clear();
      cutting.clear();
      sides = facing.key;
    }
    return facing;
  };
  const cutOf = (place: CutawayPlace, index: number, floor: FullWorldFloor, facing: ReturnType<typeof facingOf>): WorkSteps<Section> => {
    let steps = cutting.get(index);
    if (!steps) {
      const owner = street.owners.get(place.id);
      if (!owner) throw new Error("No street model for " + place.id);
      cutting.set(index, steps = sectionInSteps(place, floor, owner, facing));
    }
    return steps;
  };
  const modelOf = (place: CutawayPlace, index: number, floor: FullWorldFloor, facing: ReturnType<typeof facingOf>): Section => {
    let model = models.get(index);
    if (!model) {
      models.set(index, (model = finishSteps(cutOf(place, index, floor, facing))));
      cutting.delete(index);
    }
    return model;
  };
  // Builds the floors a cut is about to read and their buffers, a time slice a call; true once they are all in.
  const ready = (place: CutawayPlace, indices: readonly number[], yaw: number, plan = false, pixelsPerUnit = Infinity,
    prepareFloor?: (mesh: CityMesh) => boolean): boolean => {
    // At room distance the far fixtures carry the same outline. Use their fine fittings only up close.
    // Separate thresholds keep a small camera shift from repeatedly rebuilding the same floor.
    const nextDetail = pixelsPerUnit >= (detail === "near" ? 30 : 36) ? "near" : "far";
    if (detail !== nextDetail) { detail = nextDetail; clearMeshes(); }

    const facing = facingFor(place, yaw, plan), until = now() + (software ? SOFTWARE_FLOOR_SLICE_MS : FLOOR_SLICE_MS);
    for (const index of indices) {
      let floor = floors.get(index);
      if (!floor) {
        let steps = pending.get(index);
        if (!steps) pending.set(index, steps = floorInWorldInSteps(place, index));
        while (!floor) {
          const next = layout(() => steps.next());
          if (next.done) { save(index, floor = next.value); pending.delete(index); }
          else if (now() > until) return false;
        }
      }
      if (!models.has(index)) {
        const steps = cutOf(place, index, floor, facing);
        for (let next = steps.next(); !models.has(index); next = steps.next()) {
          if (next.done) { models.set(index, next.value); cutting.delete(index); }
          else if (now() > until) return false;
        }
      }
      const { mesh, front, roof } = modelOf(place, index, floor, facing);
      const pack = !!prepareFloor && mesh.faces.length >= largeFloorFaces;
      for (const part of [mesh, front, roof])
        while (!part.deriveVertices(FACES_A_SLICE, pack && part === mesh)) if (now() > until) return false;
      while (prepareFloor && !prepareFloor(mesh)) if (!software || now() > until) return false;
    }
    return true;
  };
  return Object.assign((place: CutawayPlace | null | undefined, index: number, amount: number, yaw: number, plan = false) => {
    if (!place || amount <= 0) return null;
    const facing = facingFor(place, yaw, plan);
    let floor = floors.get(index);
    if (!floor) save(index, floor = layout(() => floorInWorld(place, index)));
    const model = modelOf(place, index, floor, facing);
    // First remove the ceiling, then let the near facades give way to their outline.
    const roofAlpha = Math.max(0, 1 - amount / 0.5),
      frontAlpha = Math.min(1, 2 * (1 - amount));
    const layers: CutLayer[] = [
      { mesh: model.mesh, alpha: 1, floor: index, indoor: true },
      { mesh: model.front, alpha: frontAlpha },
      { mesh: model.roof, alpha: roofAlpha },
    ];
    return {
      ...model,
      detail,
      groundCut: amount > 0.35 ? model.groundCut : undefined,
      amount,
      outlineOpacity: 1 - frontAlpha,
      layers,
    };
  }, { forget, ready,
    // A close camera can use the finished floor while its drawing buffers are still uploading.
    prepared: (place: CutawayPlace, index: number) =>
      place === building && detail === "near" && kit === interiorKitVersion() ? floors.get(index) : undefined,
  });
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
