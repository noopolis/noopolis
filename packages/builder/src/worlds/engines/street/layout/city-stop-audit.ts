// Real-mesh clearance auditor for transit stop furniture and waiting poses on real-city maps.
// Used by unit tests and `pnpm city:verify`. Pure layout geometry (no three.js, no DOM).
import type { CityMap } from "./city-map-data.ts";
import { WALK_Y } from "./city-map-levels.ts";
import { stopClearanceIndex, STOP_MAX_BOARDING_REACH, type ClearanceKind } from "./city-stop-clearance.ts";
import { AT_WALL, PERSON_AT_WALL } from "./city-stop-placement.ts";
import { cityParkedCarObstacles } from "./city-stop-real.ts";
import { vehiclesPassingStops } from "./city-stop-ways.ts";
import { cityTransit } from "./city-transit-data.ts";
import type { StreetScene } from "./street-scene.ts";

export interface StopAuditViolation {
  id: string;
  reasons: ClearanceKind[];
  reach?: number;
  walkReasons?: ClearanceKind[];
}

export interface StopAuditReport {
  total: number;
  violations: StopAuditViolation[];
}

/** Audits every furnished `@station/*` and `@stop/*` mesh and waiting point in `scene` against the city map. */
export function auditSceneStops(map: CityMap, scene: StreetScene): StopAuditReport {
  const index = stopClearanceIndex(map);
  if (scene.transit?.lines?.size && !index.hasVehicles()) {
    const transit = cityTransit(map.city);
    if (transit) index.noteVehicles(vehiclesPassingStops(map, transit, scene.residentScale ?? 1));
  }
  index.noteParkedCars(cityParkedCarObstacles(map.city));
  index.noteDoors([...scene.buildings.values()].map((b) => [b.entrance[0], b.entrance[2]]));
  const violations: StopAuditViolation[] = [];
  const footprints: { id: string; minX: number; maxX: number; minZ: number; maxZ: number }[] = [];
  let total = 0;

  for (const [id, owner] of scene.mesh.owners) {
    if (!/^@(station|stop)\//.test(id)) continue;
    total++;
    const minX = owner.min[0] ?? 0, maxX = owner.max[0] ?? 0;
    const minZ = owner.min[2] ?? 0, maxZ = owner.max[2] ?? 0;
    const reasons = new Set<ClearanceKind>();
    // A sign may stand flat at the wall of a narrow street, and its people beside it; a shelter or a platform may not.
    const sign = id.startsWith("@stop/"), atWall = sign ? AT_WALL - .005 : 0;
    // One that hangs on the wall of a house, above the people, only has to be clear of the buses.
    const hangs = sign && (owner.min[1] ?? 0) > WALK_Y + .5;

    for (const face of owner.faces) {
      const pts = face.points;
      for (let i = 0; i < pts.length; i++) {
        const a = pts[i]!, b = pts[(i + 1) % pts.length]!;
        const ax = a[0] ?? 0, az = a[2] ?? 0, bx = b[0] ?? 0, bz = b[2] ?? 0;
        const steps = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / 0.35));
        for (let s = 0; s < steps; s++) {
          const t = s / steps;
          for (const kind of index.pointViolations(ax + (bx - ax) * t, az + (bz - az) * t, 0, atWall)) if (!hangs || kind === "vehicle") reasons.add(kind);
        }
      }
    }

    for (const other of footprints) {
      if (minX < other.maxX && maxX > other.minX && minZ < other.maxZ && maxZ > other.minZ) {
        reasons.add("stop");
      }
    }
    footprints.push({ id, minX, maxX, minZ, maxZ });

    const cx = (minX + maxX) / 2, cz = (minZ + maxZ) / 2;
    const station = scene.transit?.stations.get(id);
    const reach = station ? Math.hypot(cx - station.ride[0], cz - station.ride[2]) : undefined;
    const reachFail = reach !== undefined && reach > STOP_MAX_BOARDING_REACH;
    const walkReasons = station ? index.pointViolations(station.walk[0], station.walk[2], 0, sign ? PERSON_AT_WALL - .005 : 0) : [];

    if (reasons.size || reachFail || walkReasons.length) {
      violations.push({
        id,
        reasons: [...reasons],
        ...(reachFail && { reach }),
        ...(walkReasons.length > 0 && { walkReasons }),
      });
    }
  }

  // Audit every stop sidewalk connector (`walk/sidewalk/<stop.id>`) so no walk edge cuts through a building.
  const stopConnectorSections = new Set<string>();
  for (const stop of [...(scene.streetPaths.stops.bus ?? []), ...(scene.streetPaths.stops.rail ?? [])]) {
    stopConnectorSections.add("walk/sidewalk/" + stop.id);
  }
  const reportedConnectors = new Set<string>();
  for (const edge of scene.streetPaths.walk.edges) {
    if (!edge.section || !stopConnectorSections.has(edge.section) || reportedConnectors.has(edge.section)) continue;
    if (index.segmentHitsBuilding([edge.from[0], edge.from[2]], [edge.to[0], edge.to[2]])) {
      reportedConnectors.add(edge.section);
      violations.push({ id: edge.section, reasons: ["connector"] });
    }
  }

  return { total, violations };
}
