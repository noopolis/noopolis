// One continuous cloth per mattress. Two independently weighted ends of its top hem let a partner
// turn it down without lifting the other side. The same small grid is reused throughout a scene.
import { poseFloats, restSkeleton, robotPillowOffset, type BedMotion, type Point, type Triple } from "../layout/index.ts";
import { smooth } from "../../core/index.ts";
import type { BodyPart, BodyTraffic } from "./body-parts.ts";
import { cityMesh, type CityMesh } from "./city-mesh.ts";
import { smoothLookMesh } from "./look-smooth.ts";
import { surfaceLight } from "./robot-body-geometry.ts";

const models = new Map<string, CityMesh>();
const bell = (n: number): number => Math.exp(-n * n);
// Start the turned-down sheet hem at mid-chest so heads on pillows, shoulders and upper arms stay visible.
const head = .47, foot = 1.81;
function cloth(double: boolean, color = "#6f9e9c"): CityMesh {
  const key = (double ? "d:" : "s:") + color;
  const cached = models.get(key);
  if (cached) return cached;
  const mesh = cityMesh(), weights = new Map<Point, readonly [number, number]>();
  const cols = 48, rows = 36;
  const grid: Triple[][] = [];
  for (let i = -1; i <= rows + 1; i++) {
    const row: Triple[] = [];
    grid.push(row);
    for (let j = -1; j <= cols + 1; j++) {
      const z = j * 2 / cols - 1, x = head + i / rows * (foot - head);
      const edge = Math.max(0, (Math.abs(z) - .90) * 8.5, (x - 1.76) * 6);
      // Contour naturally over chest, hips, bent knees and feet with a gentle valley between partners and cloth folds.
      const offset = double ? Math.hypot(z, .045) - .265 : z * .68;
      const chest = .255 * bell((x - .55) / .26) * bell(offset / .32);
      const hip = .280 * bell((x - .69) / .26) * bell(offset / .38);
      const knees = .335 * bell((x - .79) / .28) * bell((offset + .045) / .50);
      const feet = .215 * bell((x - 1.09) / .26) * bell(offset / .34);
      const valley = double ? .032 * bell(z / .14) * bell((x - .54) / .18) : 0;
      const seam = .009 * Math.cos(28 * z + 4.5 * x) + .007 * Math.sin(22 * x + z * 8);
      const cuff = .022 * bell((x - (head + .045)) / .042);
      const body = Math.max(chest, hip, knees, feet);
      const y = .042 + body - valley + seam + cuff - .068 * edge * edge;
      const p: Triple = [-x + .013 * Math.sin(z * 8 + x), i < 0 ? -.006 : y, z];
      // Bone 3 holds the centre over the person still sleeping. Fold towards the empty side.
      const blend = 1 - smooth(.025, .32, Math.abs(z));
      weights.set(p, blend === 1 ? [3, 3] : [z < 0 ? 1 : 2, 3 + blend]);
      row.push(p);
      if (j === -1 || i === -1) continue;
      const prev = grid[i]!, a = prev[j]!, b = prev[j + 1]!, c = row[j]!;
      const hem = color === "#6f9e9c" ? "#a3bbb5" : "#d8bc9e";
      const fabric = i < 3 ? "#e6d9c6" : i === 3 ? hem : color;
      for (const tri of [[a, b, p], [p, c, a]]) mesh.face(tri, fabric, surfaceLight(tri[0]!, tri[1]!, tri[2]!));
    }
  }
  const buffer = new Float32Array(mesh.vertexCount * 2);
  let cursor = 0;
  for (const face of mesh.faces) for (const point of face.points) {
    buffer.set(weights.get(point)!, cursor);
    cursor += 2;
  }
  const measures = { legR: 0, armZ: 0, legZ: 0, tune: 0 };
  mesh.skin = { rest: restSkeleton("lying", measures), measures, weights, buffer };
  mesh.radius = 3;
  models.set(key, smoothLookMesh(mesh));
  return mesh;
}

function drape(pose: Float32Array, side: number, motion: BedMotion, scale: number, time: number, empty = false): void {
  const c = motion.cover, fold = empty ? 1 : motion.fold;
  const length = c.length / scale, gather = .85 * fold;
  const loft = empty ? .29 : (.94 + .12 * Math.abs(motion.roll) + .014 * Math.sin(time * .92 + side * 2.4)) * (1 - .7 * fold);
  const lift = .115 * Math.sin(fold * Math.PI);
  pose.set([(length - gather) / foot, 0, 0, -gather, lift / foot, loft, 0, lift + .022 * fold,
    0, 0, c.width * .526 / scale, 0], side < 0 ? 12 : 24);
}

export function addCovers(parts: (BodyTraffic | BodyPart)[], traffic: readonly BodyTraffic[], time: number): void {
  const made = new Map<string, BodyPart>();
  for (const item of traffic) {
    const motion = item.body?.bed;
    if (!motion || item.alpha === 0) continue;
    const { cover } = motion, double = !!cover.offset;
    let part = made.get(cover.id);
    if (!part) {
      const [x = 0, y = 0, z = 0] = item.at, [c = 1, s = 0] = item.turn;
      const dx = robotPillowOffset * item.scale, dz = -cover.offset;
      const at = [x + c * dx - s * dz, y, z + s * dx + c * dz];
      const pose = new Float32Array(poseFloats);
      part = { id: "duvet/" + cover.id, mesh: cloth(double, cover.color), at, scale: cover.length / foot, turn: item.turn,
        step: 0, ink: [], roomLight: item.roomLight, pose };
      drape(pose, -motion.side, motion, part.scale, time, double);
      made.set(cover.id, part);
      parts.push(part);
    }
    const pose = part.pose!;
    drape(pose, motion.side, motion, part.scale, time);
    // Each side moves towards the foot as its occupant folds it. Keep the centre on the higher hem.
    const start = pose[15]! > pose[27]! ? 12 : 24;
    pose.copyWithin(36, start, start + 12);
  }
}

// A vacant bed in the simple looks reuses the same folded cover as a person getting out of it.
export function leftCover(bed: import("../layout/index.ts").PlacedBed, straight: number): BodyPart {
  const { cover, heading, at: [x, y, z], scale } = bed;
  const c = Math.cos(heading), s = Math.sin(heading), dx = robotPillowOffset * scale;
  const pose = new Float32Array(poseFloats), size = cover.length / foot, part = cloth(!!cover.offset);
  for (const side of [-1, 1]) {
    const fold = (1 - straight) * (side < 0 ? .93 : .68);
    drape(pose, side, { cover, fold, exit: 1, roll: 0, stretch: 0, side }, size, 0);
    pose[side < 0 ? 17 : 29] = .24 * fold;
  }
  pose.copyWithin(36, 24, 36);
  return { id: "duvet/" + cover.id, mesh: part, at: [x + c * dx + s * cover.offset, y - .035 * scale, z + s * dx - c * cover.offset],
    scale: size, turn: [c, s], step: 0, ink: [], roomLight: 4, pose };
}
