// Pure LOD, group colour and non-colour shape cues for far-distance walkers.
// Far walkers use screen-size markers and crossfade to 3D bodies when the bodies are large enough to read.
import { personColor, type Society } from "@noopolis/model";
import { smooth } from "../../core/index.ts";
import { screenToPlane, type AxisView } from "./scene-camera.ts";

export type GroupColorKey = "blue" | "coral" | "green" | "gold";

// Standing robot screen height thresholds in CSS pixels (1.2 * scale * camera.scale).
export const WALKER_FAR_FULL_PX = 2.5;
export const WALKER_NEAR_FULL_PX = 5;
const CROWD_FAR_FULL_PX = 8;
const CROWD_NEAR_FULL_PX = 13;

// Constant screen diameters in CSS pixels. People keep a wider colour core than transport dots.
export const CROWD_DOT_PX = 3.5;
export const NAMED_DOT_PX = 4.0;
export const GROUP_DOT_MAX_PX = 6.2;
const PEDESTRIAN_DOT_PX = 5.25;
export const PEDESTRIAN_SHAPE_OFFSET = 4;

/** Constant screen diameter in CSS pixels: linked groups draw slightly bigger than solo walkers. */
export function groupDotPx(groupSize: number, named: boolean, selected = false): number {
  const base = named || selected ? NAMED_DOT_PX : CROWD_DOT_PX;
  if (groupSize <= 1) return base;
  return Math.min(GROUP_DOT_MAX_PX, Math.round((base + Math.min(2.4, Math.log2(groupSize) * 0.72)) * 10) / 10);
}

// Floats packed per far-walker dot instance: x, y, z, sizePx, r, g, b, alpha, shape, ring.
export const DOT_INSTANCE_FLOATS = 10;

// CVD-safe group RGB values mirroring ui/colors.css (--group-blue/coral/green/gold).
export const GROUP_MARKER_RGB: Readonly<Record<GroupColorKey, readonly [number, number, number]>> = {
  blue: [0x8d / 255, 0xa8 / 255, 0xeb / 255],
  coral: [0xee / 255, 0x8c / 255, 0x80 / 255],
  green: [0x72 / 255, 0xe5 / 255, 0xcc / 255],
  gold: [0xf5 / 255, 0xc9 / 255, 0x65 / 255],
};

// Non-colour shape cue paired with each group colour: 0 circle, 1 diamond, 2 rounded square, 3 triangle.
export const GROUP_MARKER_SHAPE: Readonly<Record<GroupColorKey, number>> = {
  blue: 0,
  coral: 1,
  green: 2,
  gold: 3,
};

const GROUP_KEYS: readonly GroupColorKey[] = ["coral", "gold", "green", "blue"];

export interface WalkerLod {
  readonly dotAlpha: number;
  readonly robotAlpha: number;
}

/** Crossfade opacities between a far screen-space dot and a 3D robot for a given robot CSS height, written into `out`
 * when given (a crowd asks this for every walker each frame). An `unfading` one swaps halfway instead: everybody with an
 * opacity of their own costs a dozen draws, too many for a hall full of people. */
export function walkerLod(robotPixels: number, crowd = false, out?: { dotAlpha: number; robotAlpha: number }, unfading = false): WalkerLod {
  const far = crowd ? CROWD_FAR_FULL_PX : WALKER_FAR_FULL_PX;
  const near = crowd ? CROWD_NEAR_FULL_PX : WALKER_NEAR_FULL_PX;
  const fade = !Number.isFinite(robotPixels) || robotPixels <= far ? 0 : robotPixels >= near ? 1 : smooth(far, near, robotPixels);
  const t = unfading ? Math.round(fade) : fade;
  if (!out) return { dotAlpha: 1 - t, robotAlpha: t };
  out.dotAlpha = 1 - t;
  out.robotAlpha = t;
  return out;
}

export function normalizeGroupColor(color: string | undefined): GroupColorKey {
  if (color === "blue" || color === "coral" || color === "green" || color === "gold") return color;
  return "gold";
}

function hashKey(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return h >>> 0;
}

/** Maps a Simfile cohort id (e.g. "day-workers-planner") to one of the four CVD-safe group colours. */
export function cohortGroupColor(cohortId: string): GroupColorKey {
  const base = cohortId.replace(/-(?:planner|habit)(?:-[a-z0-9-]+)?$/u, "");
  if (base.includes("student") || base.includes("school")) return "green";
  if (base.includes("hospitality") || base.includes("evening") || base.includes("night")) return "gold";
  if (base.includes("regular") || base.includes("tourist") || base.includes("visitor") || base.includes("resident")) return "blue";
  if (base.includes("worker") || base.includes("commuter") || base.includes("office")) return "coral";
  return GROUP_KEYS[hashKey(base) % GROUP_KEYS.length] ?? "coral";
}

/** Precomputes each named person's group colour from their society teams. */
export function projectWalkerGroups(project: Pick<Society, "people" | "teams">): ReadonlyMap<string, GroupColorKey> {
  const map = new Map<string, GroupColorKey>();
  for (const person of project.people) {
    map.set(person.id, normalizeGroupColor(personColor(project as Society, person)));
  }
  return map;
}

/** Group colour for any agent id: named person from their team, or cohort member from their cohort prefix. */
export function walkerGroupColor(id: string, namedGroups: ReadonlyMap<string, GroupColorKey>): GroupColorKey {
  const dot = id.indexOf(".");
  if (dot > 0) return cohortGroupColor(id.slice(0, dot));
  return namedGroups.get(id) ?? "gold";
}

/**
 * Visible world XZ bounding box on a horizontal ground plane, padded in world units.
 * Used to cull crowd placement and street polylines before generating instances.
 */
export function visibleGroundBounds(
  camera: AxisView,
  groundY = 0,
  pad = 8,
): readonly [minX: number, maxX: number, minZ: number, maxZ: number] {
  const c0 = screenToPlane(camera, 0, 0, groundY);
  const c1 = screenToPlane(camera, camera.w, 0, groundY);
  const c2 = screenToPlane(camera, camera.w, camera.h, groundY);
  const c3 = screenToPlane(camera, 0, camera.h, groundY);
  const minX = Math.min(c0[0], c1[0], c2[0], c3[0]) - pad;
  const maxX = Math.max(c0[0], c1[0], c2[0], c3[0]) + pad;
  const minZ = Math.min(c0[2], c1[2], c2[2], c3[2]) - pad;
  const maxZ = Math.max(c0[2], c1[2], c2[2], c3[2]) + pad;
  return [minX, maxX, minZ, maxZ];
}

/**
 * The ground a view sees (y = `groundY`) as the four edges of the quad under the canvas corners, each `nx, nz, c` facing
 * in with `pad` units to spare: (x, z) is in view when `nx * x + nz * z + c >= 0` for all four. A real eye's box round
 * that quad holds as much ground again beside it. Undefined when the quad is not convex (an eye looking up).
 */
export function visibleGroundEdges(camera: AxisView, groundY = 0, pad = 8): Float64Array | undefined {
  const corners = [screenToPlane(camera, 0, 0, groundY), screenToPlane(camera, camera.w, 0, groundY),
    screenToPlane(camera, camera.w, camera.h, groundY), screenToPlane(camera, 0, camera.h, groundY)];
  const edges = new Float64Array(12);
  let turn = 0;
  for (let k = 0; k < 4; k++) {
    const a = corners[k]!, b = corners[(k + 1) % 4]!, c = corners[(k + 2) % 4]!;
    const dx = b[0] - a[0], dz = b[2] - a[2], length = Math.hypot(dx, dz);
    const cross = dx * (c[2] - b[2]) - dz * (c[0] - b[0]);
    if (length < 1e-6 || Math.abs(cross) < 1e-9 || (turn && Math.sign(cross) !== turn)) return undefined;
    turn = Math.sign(cross);
    edges[3 * k] = -dz / length * turn;
    edges[3 * k + 1] = dx / length * turn;
    edges[3 * k + 2] = -(edges[3 * k]! * a[0] + edges[3 * k + 1]! * a[2]) + pad;
  }
  return edges;
}

/** Whether (x, z) lies on the ground a view sees (`visibleGroundEdges`). */
export function inGroundView(edges: ArrayLike<number>, x: number, z: number): boolean {
  for (let k = 0; k < 12; k += 3) if (edges[k]! * x + edges[k + 1]! * z + edges[k + 2]! < 0) return false;
  return true;
}

/** Whether a box on the ground lies wholly beyond one edge of the ground a view sees. */
export function outOfGroundView(edges: ArrayLike<number>, minX: number, maxX: number, minZ: number, maxZ: number): boolean {
  for (let k = 0; k < 12; k += 3) {
    const nx = edges[k]!, nz = edges[k + 1]!;
    if (nx * (nx > 0 ? maxX : minX) + nz * (nz > 0 ? maxZ : minZ) + edges[k + 2]! < 0) return true;
  }
  return false;
}

/** The ring value of a far figure: a body seen from a real eye, in its own colour and the scene's light, with no
 *  marker rim (dot-draws.ts). */
export const FIGURE_RING = 2;

/** Writes one far figure (10 floats, the dot layout): a walker too small on a real eye's canvas for its body, drawn as a
 *  person's silhouette `sizePx` tall in the colour its body wears. */
export function writeFigureInstance(out: Float32Array, offset: number, x: number, y: number, z: number,
  rgb: readonly [number, number, number], alpha: number, sizePx: number): number {
  out[offset] = x;
  out[offset + 1] = y;
  out[offset + 2] = z;
  out[offset + 3] = sizePx;
  out[offset + 4] = rgb[0];
  out[offset + 5] = rgb[1];
  out[offset + 6] = rgb[2];
  out[offset + 7] = alpha;
  out[offset + 8] = PEDESTRIAN_SHAPE_OFFSET;
  out[offset + 9] = FIGURE_RING;
  return offset + DOT_INSTANCE_FLOATS;
}

/** Writes one far-walker dot instance (10 floats) into `out` at `offset` and returns the next offset. */
export function writeDotInstance(
  out: Float32Array,
  offset: number,
  x: number,
  y: number,
  z: number,
  group: GroupColorKey,
  alpha: number,
  named: boolean,
  selected = false,
  groupSize = 1,
  guide = false,
  pedestrian = false,
): number {
  const rgb = GROUP_MARKER_RGB[group];
  out[offset] = x;
  out[offset + 1] = y;
  out[offset + 2] = z;
  const size = groupDotPx(groupSize, named, selected);
  out[offset + 3] = pedestrian ? Math.max(PEDESTRIAN_DOT_PX, size) : size;
  out[offset + 4] = rgb[0];
  out[offset + 5] = rgb[1];
  out[offset + 6] = rgb[2];
  out[offset + 7] = alpha;
  out[offset + 8] = GROUP_MARKER_SHAPE[group] + (pedestrian ? PEDESTRIAN_SHAPE_OFFSET : 0);
  out[offset + 9] = named || selected || guide ? 1 : 0;
  return offset + DOT_INSTANCE_FLOATS;
}
