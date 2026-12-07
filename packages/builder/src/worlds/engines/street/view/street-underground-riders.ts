// Reveals live underground trains inside an open underground station cutaway and positions live riders
// across the station's platforms, escalators and mezzanine using the exact same Noopolis robot traffic pipeline.
import type { UndergroundCutSpec } from "../../../shared/layout/place-frame.ts";
import type { TrafficPose } from "../../../shared/three/traffic-models.ts";
import type { StreetPose } from "../three/street-movement.ts";

/** Returns true when an underground vehicle lies inside an open underground station's visible tunnel envelope. */
export function isVisibleUndergroundVehicle(
  item: { service?: unknown; at?: readonly number[] | undefined; underground?: boolean | undefined },
  underground: UndergroundCutSpec | undefined,
  maxDepthMetres?: number,
): boolean {
  if (!underground || !item.underground || !item.at || item.at.length < 3) return false;
  const svc = typeof item.service === "string" ? item.service : "";
  const lineId = svc.startsWith("line-") ? svc.slice(5) : svc;
  if (!underground.lineIds.includes(lineId)) return false;
  const vx = item.at[0] ?? 0, vz = item.at[2] ?? 0;
  for (const p of underground.platforms) {
    if (p.lineId !== lineId) continue;
    if (maxDepthMetres !== undefined && p.depthMetres > maxDepthMetres) continue;
    const dx = vx - p.center[0], dz = vz - p.center[1];
    const ux = Math.cos(p.yaw), uz = Math.sin(p.yaw);
    const along = Math.abs(dx * ux + dz * uz);
    const across = Math.abs(-dx * uz + dz * ux);
    // Keep trains visible across the full platform plus tunnel portal approaches.
    if (along <= p.length * 0.5 + 11 && across <= p.width + 8) return true;
  }
  return false;
}

function hash01(seed: number): number {
  const x = Math.sin(seed * 12.9898 + 78.233) * 43758.5453;
  return x - Math.floor(x);
}

/**
 * Produces Noopolis robot poses for live riders inside an open underground station cutaway:
 * - Waiting/boarding live agents queued for this station's underground lines stand along the real platform edge.
 * - Live commuter flow (scaled to the active trains' passenger load & time of day) circulates on the platforms,
 *   rides the stairs/escalators, and walks through the mezzanine / ticket hall.
 */
export function undergroundStationRiders(
  underground: UndergroundCutSpec,
  poses: readonly StreetPose[],
  vehicles: readonly TrafficPose[],
  scale: number,
  renderTick: number,
  maxDepthMetres?: number,
): TrafficPose[] {
  const out: TrafficPose[] = [];
  const lineSet = new Set(underground.lineIds.map((id) => `line-${id}`));
  const byPlatform = new Map<string, StreetPose[]>();
  const mezzanineAgents: StreetPose[] = [];

  for (const pose of poses) {
    if (pose.offstage) continue;
    const svc = typeof pose["service"] === "string" ? pose["service"] : "";
    const stage = typeof pose["stage"] === "string" ? pose["stage"] : "";
    const place = typeof pose["place"] === "string" ? pose["place"] : "";
    if (lineSet.has(svc) && (stage === "waiting" || stage === "access")) {
      const lineId = svc.slice(5);
      const plat = underground.platforms.find((p) => p.lineId === lineId);
      if (plat) {
        const list = byPlatform.get(plat.id);
        if (list) list.push(pose); else byPlatform.set(plat.id, [pose]);
      }
    } else if (place === underground.hubId && !pose["onboard"]) {
      mezzanineAgents.push(pose);
    }
  }

  // Count live underground train occupancy across served lines to size station platform/mezzanine flow honestly.
  let activeLinePax = 0;
  let runningSubways = 0;
  for (const v of vehicles) {
    const svc = typeof v.service === "string" ? v.service : "";
    if (!lineSet.has(svc)) continue;
    runningSubways++;
    activeLinePax += Math.max(v.passengers?.length ?? 0, typeof v.riderCount === "number" ? v.riderCount : 0);
  }
  const activeFactor = runningSubways > 0 ? Math.max(1, Math.min(3, Math.ceil(activeLinePax / 18) + 1)) : 0;

  // 1. Platform waiting riders (real waiting agents first, plus live transit commuters matching active service load).
  for (let pi = 0; pi < underground.platforms.length; pi++) {
    const p = underground.platforms[pi]!;
    if (maxDepthMetres !== undefined && p.depthMetres > maxDepthMetres) continue;
    const ux = Math.cos(p.yaw), uz = Math.sin(p.yaw);
    const nx = -uz, nz = ux;
    const queued = byPlatform.get(p.id) ?? [];
    const targetCount = Math.max(queued.length, activeFactor > 0 ? 4 + activeFactor * 2 : 0);
    for (let i = 0; i < targetCount; i++) {
      const side = i % 2 === 0 ? 1 : -1;
      const frac = ((i + 0.5) / Math.max(1, targetCount) - 0.5) * 0.72;
      const jitterAlong = (hash01(pi * 97 + i * 31) - 0.5) * 1.4;
      const along = frac * p.length + jitterAlong;
      const across = side * (p.width * 0.34);
      const x = p.center[0] + ux * along + nx * across;
      const z = p.center[1] + uz * along + nz * across;
      const heading = Math.atan2(nz * side, nx * side);
      const real = queued[i];
      out.push({
        id: real?.id ?? `station-rider.${underground.stationId}.${p.id}.${i}`,
        mode: "walk",
        at: [x, p.surfaceY, z],
        heading,
        scale,
        moving: false,
      });
    }
  }

  // 2. Mezzanine / ticket hall riders walking between entrance stairs, ticket machines and platform escalators.
  if (mezzanineAgents.length || activeFactor > 0) {
    const mezCount = Math.max(mezzanineAgents.length, activeFactor > 0 ? 6 + activeFactor * 2 : 0);
    const box = underground.mezzanineBox;
    const p0 = underground.platforms[0];
    const cx = box ? box.center[0] : underground.platforms.reduce((s, p) => s + p.center[0], 0) / Math.max(1, underground.platforms.length);
    const cz = box ? box.center[1] : underground.platforms.reduce((s, p) => s + p.center[1], 0) / Math.max(1, underground.platforms.length);
    const yaw = box ? box.yaw : (p0?.yaw ?? 0);
    const runU = box ? box.spanU * 0.72 : 24;
    const runV = box ? box.spanV * 0.62 : 8;
    const ux = Math.cos(yaw), uz = Math.sin(yaw);
    const nx = -uz, nz = ux;
    const phase = renderTick * 0.045;
    for (let i = 0; i < mezCount; i++) {
      const real = mezzanineAgents[i];
      const seed = (i + 1) * 17.3;
      const loop = (phase + hash01(seed) * 10) % 2;
      const t = loop <= 1 ? loop : 2 - loop;
      const u = (t - 0.5) * runU;
      const v = (hash01(seed + 7) - 0.5) * runV;
      const dir = loop <= 1 ? 1 : -1;
      const x = cx + ux * u + nx * v;
      const z = cz + uz * u + nz * v;
      out.push({
        id: real?.id ?? `station-mez.${underground.stationId}.${i}`,
        mode: "walk",
        at: [x, underground.mezzanineY, z],
        heading: Math.atan2(uz * dir, ux * dir),
        scale,
        moving: true,
        stride: phase * 6 + seed,
      });
    }
  }

  return out;
}
