import { lookModel, lookWhole } from "./body-look-models.ts";
import type { BodyPart, BodyTraffic, SeatedRider } from "./body-parts.ts";
import { robotSeatHeight } from "../layout/index.ts";
import type { CityMesh } from "./city-mesh.ts";

// Behind glazing the small details of moving hands and faces vanish first.
// Keep the rider's own assembled model until a head is only a few pixels wide.
const sharedHeight = 58;
export const cabinDetailHeight = 100;

const boundsCache = new WeakMap<CityMesh, readonly [number, number, number, number, number, number]>();
export function riderBounds(mesh: CityMesh): readonly [number, number, number, number, number, number] {
  let box = boundsCache.get(mesh);
  if (!box && mesh.joins) boundsCache.set(mesh, box = riderUnionBounds(mesh.joins));
  if (!box) {
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity, minZ = Infinity, maxZ = -Infinity;
    const take = (x: number, y: number, z: number): void => {
      if (x < minX) minX = x; if (x > maxX) maxX = x;
      if (y < minY) minY = y; if (y > maxY) maxY = y;
      if (z < minZ) minZ = z; if (z > maxZ) maxZ = z;
    };
    if (mesh.vertices.length) for (let i = 0; i < mesh.vertices.length; i += 6) take(mesh.vertices[i]!, mesh.vertices[i + 1]!, mesh.vertices[i + 2]!);
    else for (const face of mesh.faces) for (const p of face.points) take(p[0]!, p[1]!, p[2]!);
    box = [minX, maxX, minY, maxY, minZ, maxZ];
    boundsCache.set(mesh, box);
  }
  return box;
}

export function riderUnionBounds(meshes: readonly CityMesh[]): readonly [number, number, number, number, number, number] {
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity, minZ = Infinity, maxZ = -Infinity;
  for (const m of meshes) {
    const [x0, x1, y0, y1, z0, z1] = riderBounds(m);
    if (x0 < minX) minX = x0; if (x1 > maxX) maxX = x1;
    if (y0 < minY) minY = y0; if (y1 > maxY) maxY = y1;
    if (z0 < minZ) minZ = z0; if (z1 > maxZ) maxZ = z1;
  }
  return [minX, maxX, minY, maxY, minZ, maxZ];
}

export function riderSpan(mesh: CityMesh): readonly [number, number] {
  const [, , low, high] = riderBounds(mesh);
  return [low, high];
}

/** Adjusts a non-GLB transit rider's seat position, optional stand point and scale from its measured body bounds. */
export function fitTransitStandIn(meshes: readonly CityMesh[], scale: number, floorDist: number, backDist: number, wallSign: number,
  at: readonly number[], turn: readonly [number, number], lookScale?: number, stand?: readonly number[], standMeshes?: readonly CityMesh[], maxHeadroom?: number): {
  at: [number, number, number]; scale: number; stand?: [number, number, number];
} {
  const [minX, maxX, minY, maxY, minZ, maxZ] = riderUnionBounds(meshes);
  const unit = floorDist / .46, [tx, tz] = turn;
  let fit = scale, dy = 0;
  if (lookScale !== undefined) {
    const level = floorDist + .022 * unit;
    fit = Math.min(scale, (level - .004 * unit) / Math.max(.01, robotSeatHeight - minY * lookScale),
      maxHeadroom !== undefined ? (maxHeadroom - .022 * unit) / Math.max(.01, maxY * lookScale - robotSeatHeight) : Infinity);
    dy = .022 * unit + robotSeatHeight * (scale - fit);
  } else {
    const bayDepth = .69 * unit;
    fit = Math.min(scale, bayDepth / Math.max(.01, maxX - minX),
      maxHeadroom !== undefined ? maxHeadroom / Math.max(.01, maxY - minY) : Infinity);
    dy = (robotSeatHeight - minY) * fit + .008 * unit + robotSeatHeight * (scale - fit);
  }
  const bodyScale = fit * (lookScale ?? 1);
  const shiftFwd = lookScale !== undefined ? 0 : Math.max(0, -minX * bodyScale - (backDist - .026 * unit));
  const halfW = Math.max(-minZ, maxZ) * bodyScale, wallRoom = .417 * unit - .012 * unit;
  const shiftIn = Math.max(0, halfW - wallRoom) * -wallSign;
  let standShift = 0, standIn = shiftIn;
  if (stand && standMeshes?.length) {
    let lowMinX = Infinity, lowMaxX = -Infinity;
    const capY = .52 * unit / Math.max(bodyScale, 1e-4);
    const take = (x: number, y: number): void => { if (y <= capY) { if (x < lowMinX) lowMinX = x; if (x > lowMaxX) lowMaxX = x; } };
    for (const m of standMeshes) {
      if (m.vertices.length) for (let i = 0; i < m.vertices.length; i += 6) take(m.vertices[i]!, m.vertices[i + 1]!);
      else for (const f of m.faces) for (const p of f.points) take(p[0]!, p[1]!);
    }
    const [, , , , sz0, sz1] = riderUnionBounds(standMeshes);
    const needFwd = Number.isFinite(lowMinX) ? Math.max(0, .218 * unit - (.34 * unit + lowMinX * bodyScale)) : 0;
    const maxFwd = Number.isFinite(lowMaxX) ? Math.max(0, .55 * unit - (.34 * unit + lowMaxX * bodyScale)) : needFwd;
    standShift = Math.min(needFwd, maxFwd);
    standIn = Math.max(0, Math.max(-sz0, sz1) * bodyScale - wallRoom) * -wallSign;
  }
  return {
    at: [at[0]! + shiftFwd * tx - shiftIn * tz, at[1]! + dy, at[2]! + shiftFwd * tz + shiftIn * tx],
    scale: bodyScale,
    ...(stand && { stand: [stand[0]! + standShift * tx - standIn * tz, stand[1]!, stand[2]! + standShift * tz + standIn * tx] }),
  };
}

/** Adjusts a robot's transit sit pose before robotSitPose interpolates it, keeping stand and seat clear of walls and bulkheads. */
export function fitTransitRobotSit<P extends { at?: readonly number[] | undefined; heading?: number | undefined; scale?: number | undefined;
  rest?: unknown; sit?: { stand: [number, number, number] } | undefined }>(
  pose: P, meshes: readonly CityMesh[], standMeshes?: readonly CityMesh[]): P {
  const rest = pose.rest && typeof pose.rest === "object" ? pose.rest as { kind?: string; floor?: number; back?: number; armrest?: number } : undefined;
  if (!pose.sit || rest?.kind !== "transit" || !rest.floor || pose.at?.length !== 3) return pose;
  const h = pose.heading ?? 0;
  const fit = fitTransitStandIn(meshes, pose.scale ?? 1, rest.floor, rest.back ?? .15 * rest.floor / .46,
    rest.armrest ?? 1, pose.at, [Math.cos(h), Math.sin(h)], undefined, pose.sit.stand, standMeshes);
  return { ...pose, at: fit.at, scale: fit.scale, sit: { ...pose.sit, ...(fit.stand && { stand: fit.stand }) } };
}

/** Shifts a standing transit robot clear of the cabin wall and bulkhead as it approaches its seat. */
export function transitRobotWallShift(meshes: readonly CityMesh[], scale: number, floorDist: number, wallSign: number,
  at: readonly number[], turn: readonly [number, number]): [number, number, number] {
  const [, maxX, , , minZ, maxZ] = riderUnionBounds(meshes);
  const unit = floorDist / .46, halfW = Math.max(-minZ, maxZ) * scale, wallRoom = .417 * unit - .012 * unit;
  const shiftIn = Math.max(0, halfW - wallRoom) * -wallSign;
  const pull = Math.min(.025 * unit, Math.max(0, maxX * scale - .22 * unit));
  if (!shiftIn && !pull) return [at[0]!, at[1]!, at[2]!];
  return [at[0]! - pull * turn[0] - shiftIn * turn[1], at[1]!, at[2]! - pull * turn[1] + shiftIn * turn[0]];
}

// Keep the contact with the seat unchanged and fit the shared mesh inside
// the same vertical clearance as the original seated model.
function sharedPlace(rider: SeatedRider, mesh: CityMesh, scale: number): Pick<BodyPart, "mesh" | "at" | "scale"> {
  const [low, high] = riderSpan(rider.fallbackMesh), [base, top] = riderSpan(mesh);
  const seat = robotSeatHeight / rider.look!.scale, contact = robotSeatHeight / scale;
  const fit = Math.min((seat-low)/(contact-base), (high-seat)/(top-contact));
  const [x = 0,y = 0,z = 0] = rider.at;
  return { mesh, at: [x,y+rider.scale*(seat-contact*fit),z], scale: rider.scale*fit };
}

export function appendPassengers(out: (BodyPart | BodyTraffic)[], item: BodyTraffic, detailed: Map<SeatedRider, BodyPart[]> | undefined,
  unitAt: (at: SeatedRider["at"]) => number, selected?: string | null): void {
  let focused = !!selected && (item.id === selected || item.driver === selected);
  const cabin = !!item.canopy?.mesh.surfaceData;
  for (const rider of item.riders ?? []) {
    if (selected && rider.id === selected) focused = true;
    const parts = detailed?.get(rider);
    if (parts) {
      // The vehicle's roof already casts the shadow. Don't repeat its passengers
      // in the depth pass. Riders on a bicycle or open boat still cast shadows.
      if (cabin) for (const part of parts) part.cabin = true;
      out.push(...parts);
      continue;
    }
    const { look, id, at, heading } = rider;
    const shared = cabin && rider.rest?.kind !== "transit" && id !== selected && look?.look === "person" && unitAt(at)*rider.scale*1.2 < sharedHeight
      ? lookModel("person", "", "seated", look.child) : undefined;
    out.push({
      ...(shared ? sharedPlace(rider,lookWhole(shared),shared.scale) : { mesh: rider.fallbackMesh, at, scale: rider.scale }), id, cabin,
      turn: heading === undefined ? item.turn : [Math.cos(heading), Math.sin(heading)],
      step: 0, ink: rider.ink, rig: rider.posture === "riding" ? item.riderRig : undefined, ...(look && { palette: look.palette }), ...(item.alpha !== undefined && { alpha: item.alpha }),
      ...(rider.roomLight && { roomLight: rider.roomLight }),
    });
  }
  if (item.canopy) {
    const alpha = (focused ? Math.min(item.canopy.alpha, .14) : item.canopy.alpha) * (item.alpha ?? 1);
    out.push({ mesh: item.canopy.mesh, id: (item.id ?? "vehicle") + "/canopy", at: item.at, scale: item.scale,
      turn: item.turn, step: 0, ink: item.ink, alpha, rig: item.rig, ...(item.roomLight && { roomLight: item.roomLight }) });
  }
}
