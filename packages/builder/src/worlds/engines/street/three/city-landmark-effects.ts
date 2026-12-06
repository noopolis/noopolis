// Generic dynamic night-time effects for landmarks (hourly facade sparkles and rotating summit beacons).
// Any city landmark may declare `nightEffect`; no city-specific branches live here.
import { asMesh, type CityMesh } from "../../../shared/three/city-mesh.ts";
import type { TrafficItem } from "../../../shared/three/scene-input.ts";
import type { CityMap } from "../layout/city-map-data.ts";
import { mapLandmark } from "../layout/city-map-landmarks.ts";
import type { Point3 } from "../layout/street-path-types.ts";

const TAU = Math.PI * 2;
const SPARKLE_THRESHOLD_GLOW = 0.25;
const BEACON_ALPHA = 0.36;

export interface DrawnLandmarkEffect {
  readonly at: Point3;
  readonly sparklePhases: readonly CityMesh[];
  readonly sparkleMinutes: number;
  readonly beacon?: { readonly mesh: CityMesh; readonly rpm: number } | undefined;
}

const radiusOf = (mesh: CityMesh): number =>
  mesh.faces.reduce((r, f) => Math.max(r, ...f.points.map((p) => Math.hypot(p[0] ?? 0, p[2] ?? 0))), 1);

/** Collects and pre-meshes every landmark night effect declared on a city map. */
export function collectLandmarkNightEffects(map: CityMap): DrawnLandmarkEffect[] {
  const effects: DrawnLandmarkEffect[] = [];
  for (const b of map.buildings) {
    const landmark = mapLandmark(map, b);
    const raw = landmark?.nightEffect?.(map, b);
    if (!raw) continue;
    const sparklePhases = (raw.sparklePhases ?? []).map((solids) => {
      const mesh = asMesh(solids);
      mesh.radius = radiusOf(mesh);
      return mesh;
    });
    const beacon = raw.beacon
      ? (() => {
        const mesh = asMesh(raw.beacon.solids);
        mesh.radius = radiusOf(mesh);
        return { mesh, rpm: raw.beacon.rpm };
      })()
      : undefined;
    if (!sparklePhases.length && !beacon) continue;
    effects.push({ at: raw.at, sparklePhases, sparkleMinutes: raw.sparkleMinutes ?? 5, ...(beacon && { beacon }) });
  }
  return effects;
}

/** Evaluates active landmark night-effect TrafficItems for the current glow, simulated minute, and render tick. */
export function activeLandmarkNightEffects(
  effects: readonly DrawnLandmarkEffect[] | undefined,
  glow: number,
  minute: number,
  renderTick: number,
): TrafficItem[] {
  if (!effects?.length || glow < SPARKLE_THRESHOLD_GLOW) return [];
  const items: TrafficItem[] = [];
  const minInHour = ((minute % 60) + 60) % 60;
  for (const effect of effects) {
    if (effect.sparklePhases.length && minInHour < effect.sparkleMinutes) {
      const phaseIdx = Math.abs(Math.floor(renderTick * 2.5)) % effect.sparklePhases.length;
      const mesh = effect.sparklePhases[phaseIdx]!;
      items.push({ mesh, at: effect.at, scale: 1, turn: [1, 0], step: 0, ink: [1, 1, 1] });
    }
    if (effect.beacon) {
      const heading = ((renderTick * effect.beacon.rpm * 0.25) % 1) * TAU;
      items.push({
        mesh: effect.beacon.mesh, at: effect.at, scale: 1,
        turn: [Math.cos(heading), Math.sin(heading)], step: 0, ink: [1, 1, 1], alpha: BEACON_ALPHA,
      });
    }
  }
  return items;
}
