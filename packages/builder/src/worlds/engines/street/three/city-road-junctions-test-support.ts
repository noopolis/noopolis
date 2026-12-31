// Sampler that audits every road junction and lane-count / width change in a real city:
// (a) drawn carriageway geometry (surface gaps, unfilleted inner corners, outer mitre spikes,
//     untapered width steps, protruding butt-end overlaps) verified locally against each node's own ways,
// (b) vehicle paths through those places (heading jumps, lateral jumps, centre-line crossings on
//     two-way streets, kerb crossings outside drawn carriageway, and snapping lane changes),
//     covering both flow routes and recorded Simfile road-vehicle trails.
import { validateSociety } from "@noopolis/model";
import { registryDocument } from "../../../../simulation/catalog/index.ts";
import { prepareSession } from "../../../../simulation/live/index.ts";
import type { Point2 } from "../../../shared/layout/index.ts";
import { cityMap } from "../layout/city-map-data.ts";
import { RESIDENT_SCALE } from "../layout/city-map-levels.ts";
import { cityById } from "../layout/city-registry.ts";
import { cityRoadNorms } from "../layout/city-traffic-config.ts";
import { buildSessionRoadTraffic } from "../layout/street-traffic-placement.ts";
import { buildLegacyRoadRoutes, buildRoadRoutes, sampleRoadRoute } from "../layout/street-traffic-routes.ts";
import { GroundSink } from "./city-backdrop-sink.ts";
import { DetailIndex } from "./city-detail-index.ts";
import { LAYERS, Layer, groundPalette, type GroundPalette } from "./city-ground-layers.ts";
import { coverLookup, drawGroundWays, drawJunctions, junctionsOf, type Junction } from "./city-ground-ways.ts";
import { wrapAngle, CarriagewayGrid, collectDrivableNodes, OFF_ROAD, localNodeContains, DrivableWayGrid } from "./city-road-geometry-test-support.ts";

export interface RoadSpotIssue {
  readonly at: Point2;
  readonly score: number;
  readonly label: string;
  readonly reasons: readonly string[];
}

export interface CityRoadSurfaceStats {
  readonly junctionsVisited: number;
  readonly widthChangesVisited: number;
  readonly surfaceGaps: number;
  readonly unfilletedInnerCorners: number;
  readonly outerMitreSpikes: number;
  readonly untaperedWidthSteps: number;
  readonly protrudingOverlaps: number;
}

export interface CityRoadVehicleStats {
  readonly routesVisited: number;
  readonly routesBeforeJoining: number;
  readonly missingLinks: readonly number[];
  readonly samples: number;
  readonly headingJumps: number;
  readonly maxHeadingJumpDeg: number;
  readonly lateralJumps: number;
  readonly maxLateralJump: number;
  readonly centreLineCrossings: number;
  readonly kerbCrossings: number;
  readonly snappingLaneChanges: number;
}

export interface CityRoadAudit {
  readonly cityId: string;
  readonly driveSide: "left" | "right";
  readonly surface: CityRoadSurfaceStats;
  readonly vehicles: CityRoadVehicleStats;
  readonly worstSpots: readonly RoadSpotIssue[];
}

export function auditCityRoads(cityId: string): CityRoadAudit {
  const map = cityMap(cityId);
  const city = cityById(cityId);
  const driveSide = city.definition.traffic?.driveSide ?? "right";
  const side = driveSide === "left" ? -1 : 1;
  const { kerbRadiusU } = cityRoadNorms(cityId);

  const detail = new DetailIndex(map);
  const palette = groundPalette(cityId), deckOffRoad: GroundPalette = { ...palette, deck: { ...palette.deck, color: OFF_ROAD } };
  const coverAt = coverLookup(map.cover);
  const sink = new GroundSink(LAYERS, 1 << 18);
  const junctions = junctionsOf(map.ways, palette, cityId, coverAt);
  const junctionByKey = new Map<string, Junction>();
  for (const j of junctions) junctionByKey.set(Math.round(j.at[0] * 10) + "," + Math.round(j.at[1] * 10), j);
  drawGroundWays(sink, detail, map.ways, coverAt, palette, map);
  drawJunctions(sink, detail, junctions, palette, map);
  const { ground, layers } = sink.result();
  const roadGrid = new CarriagewayGrid(ground, layers[Layer.minor]!, layers[Layer.lane + 1]!);

  const auditNodes = collectDrivableNodes(map);
  const junctionCenters: { x: number; z: number; r: number }[] = [];
  for (const n of auditNodes) {
    if (n.arms.length >= 3) {
      let maxH = 0;
      for (const a of n.arms) if (a.half > maxH) maxH = a.half;
      junctionCenters.push({ x: n.at[0], z: n.at[1], r: maxH + kerbRadiusU * 0.8 + 1.0 });
    }
  }
  const nearMultiJunction = (x: number, z: number): boolean => {
    for (let i = 0; i < junctionCenters.length; i++) {
      const j = junctionCenters[i]!;
      const dx = x - j.x, dz = z - j.z;
      if (dx * dx + dz * dz <= j.r * j.r) return true;
    }
    return false;
  };

  let junctionsVisited = 0, widthChangesVisited = 0;
  let surfaceGaps = 0, unfilletedInnerCorners = 0, outerMitreSpikes = 0, untaperedWidthSteps = 0, protrudingOverlaps = 0;

  const spotIssues = new Map<string, { at: Point2; score: number; label: string; reasons: Set<string> }>();
  const recordSpot = (at: Point2, label: string, weight: number, reason: string, isJunction = false): void => {
    const key = Math.round(at[0] / 8) + "," + Math.round(at[1] / 8);
    let entry = spotIssues.get(key);
    if (!entry) spotIssues.set(key, (entry = { at, score: 0, label, reasons: new Set() }));
    else if (isJunction && label && label !== "street" && label !== "main") { entry.at = at; entry.label = label; }
    entry.score += weight;
    entry.reasons.add(reason);
  };

  for (const node of auditNodes) {
    const { at, arms } = node;
    const junc = junctionByKey.get(node.key);
    const label = [...new Set(arms.map((a) => a.name).filter((n) => n && n !== "street" && n !== "main"))].slice(0, 2).join(" / ") || arms[0]!.name;
    if (arms.length >= 3) junctionsVisited++;

    for (let i = 0; i < arms.length; i++) {
      const a = arms[i]!, b = arms[(i + 1) % arms.length]!;
      let gap = b.angle - a.angle;
      if (gap <= 0) gap += 2 * Math.PI;
      const na: Point2 = [-a.heading[1], a.heading[0]];
      const nb: Point2 = [b.heading[1], -b.heading[0]];

      // 1. Inner corner kerb-to-kerb fillet check (matched to local road-scaled kerb radius).
      if (gap > 0.35 && gap < Math.PI - 0.20) {
        const det = a.heading[0] * b.heading[1] - a.heading[1] * b.heading[0];
        if (det > 0.15) {
          const pax = at[0] + na[0] * a.half, paz = at[1] + na[1] * a.half;
          const pbx = at[0] + nb[0] * b.half, pbz = at[1] + nb[1] * b.half;
          const rx = pbx - pax, rz = pbz - paz;
          const ta = (rx * b.heading[1] - rz * b.heading[0]) / det;
          const tb = (rx * a.heading[1] - rz * a.heading[0]) / det;
          const maxTan = Math.min(Math.max(0, a.segLen * 0.7 - Math.max(0, ta)), Math.max(0, b.segLen * 0.7 - Math.max(0, tb)));
          const halfGap = gap / 2;
          const localR = Math.min(kerbRadiusU, Math.max(1.15, 0.55 * (a.half + b.half)));
          const fittedR = Math.min(localR, maxTan * Math.tan(halfGap));
          const spandrel = fittedR * (1 / Math.sin(halfGap) - 1);
          if (ta >= -0.05 && tb >= -0.05 && fittedR >= 0.35 && spandrel >= 0.18) {
            const cx = pax + a.heading[0] * ta, cz = paz + a.heading[1] * ta;
            let bx = a.heading[0] + b.heading[0], bz = a.heading[1] + b.heading[1];
            const bl = Math.hypot(bx, bz) || 1;
            bx /= bl; bz /= bl;
            if (!roadGrid.contains(cx + bx * (0.42 * spandrel), cz + bz * (0.42 * spandrel))) {
              unfilletedInnerCorners++;
              recordSpot(at, label, 2 + Math.abs(a.half - b.half) * 2, "sharp-inner-corner", true);
            }
          }
        }
      }

      // 2. Outer turn surface gap & sharp mitre spike check.
      if (gap > Math.PI + 0.02) {
        let ox = na[0] + nb[0], oz = na[1] + nb[1];
        const ol = Math.hypot(ox, oz);
        if (ol > 0.02) {
          ox /= ol; oz /= ol;
          const minH = Math.min(a.half, b.half), maxH = Math.max(a.half, b.half);
          if (!roadGrid.contains(at[0] + ox * (minH * 0.78), at[1] + oz * (minH * 0.78))) {
            surfaceGaps++;
            recordSpot(at, label, 6, "surface-gap", true);
          }
          const px = at[0] + ox * (maxH * 1.44 + 0.15), pz = at[1] + oz * (maxH * 1.44 + 0.15);
          if (roadGrid.contains(px, pz) && localNodeContains(node, junc, detail, coverAt, palette, map, px, pz)) {
            outerMitreSpikes++;
            recordSpot(at, label, 5, "outer-mitre-spike", true);
          }
        }
      }

      // 3. Protruding butt-end overlap past far kerb of through-street (verified locally on node's ways). A through
      // street runs straight on a few units out too (not one that turns away just past the node), as wide as the
      // widest arm along it, and its bridge deck is not road.
      const onwardGap = ((b.onward - a.onward) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI);
      if (arms.length >= 3 && Math.abs(gap - Math.PI) < 0.25 && Math.abs(onwardGap - Math.PI) < 0.25) {
        const thruHalf = Math.max(...arms.filter((o) => Math.abs(Math.sin(o.angle - a.angle)) < 0.25).map((o) => o.half));
        for (const sign of [1, -1]) {
          const nx = -a.heading[1] * sign, nz = a.heading[0] * sign;
          if (arms.some((o) => o !== a && o !== b && (o.heading[0] * nx + o.heading[1] * nz) > 0.15)) continue;
          const cx = at[0] + nx * (thruHalf + 0.24), cz = at[1] + nz * (thruHalf + 0.24);
          if (roadGrid.contains(cx, cz) && localNodeContains(node, junc, detail, coverAt, deckOffRoad, map, cx, cz)) {
            protrudingOverlaps++;
            recordSpot(at, label, 5, "protruding-butt-overlap", true);
          }
        }
      }
    }

    // 4. Collinear 2-way width / lane-count step check (verified locally on node's ways).
    if (arms.length === 2) {
      const [a, b] = [arms[0]!, arms[1]!];
      let gap = b.angle - a.angle;
      if (gap <= 0) gap += 2 * Math.PI;
      const diff = Math.abs(a.half - b.half);
      if (Math.abs(gap - Math.PI) < 0.30 && (diff > 0.15 || a.lanes !== b.lanes || a.oneway !== b.oneway)) {
        widthChangesVisited++;
        if (diff > 0.18) {
          const wide = a.half > b.half ? a : b, narrow = a.half > b.half ? b : a;
          if (wide.segLen >= 2.0 && narrow.segLen >= 1.5) {
            const nx = -wide.heading[1], nz = wide.heading[0];
            const probeLat = narrow.half + diff * 0.72;
            const px = at[0] + wide.heading[0] * 0.30, pz = at[1] + wide.heading[1] * 0.30;
            const excludeDeck = wide.way.kind === "main" || wide.way.kind === "busway";
            const hitL = roadGrid.contains(px + nx * probeLat, pz + nz * probeLat) && localNodeContains(node, junc, detail, coverAt, palette, map, px + nx * probeLat, pz + nz * probeLat, excludeDeck);
            const hitR = roadGrid.contains(px - nx * probeLat, pz - nz * probeLat) && localNodeContains(node, junc, detail, coverAt, palette, map, px - nx * probeLat, pz - nz * probeLat, excludeDeck);
            if (hitL || hitR) {
              untaperedWidthSteps++;
              recordSpot(at, label, 4 + diff * 4, "untapered-width-step", true);
            }
          }
        }
      }
    }
  }

  // Part (b): Vehicle path sampling across all session road routes.
  const project = validateSociety(registryDocument(`society/${cityId}`));
  const prepared = prepareSession(project);
  const settings = prepared.input?.settings;
  const view = buildSessionRoadTraffic({
    driveSide: settings?.trafficDriveSide, signals: settings?.trafficSignals,
    places: settings?.trafficPlaces, road: settings?.trafficRoad,
  });
  // Joining routes can reduce their count without losing a single street. Compare by original link ID.
  const before = buildLegacyRoadRoutes(settings?.trafficRoad, driveSide);
  const joined = buildRoadRoutes(settings?.trafficRoad, driveSide);
  const missingLinks: number[] = [];
  before.edgeRoute.forEach((route, edge) => {
    if (route < 0) return;
    const after = joined.edgeRoute[edge] ?? -1;
    if (after < 0 || !view?.routes[after]) missingLinks.push(edge);
  });
  const wayGrid = new DrivableWayGrid(map);
  const scale = RESIDENT_SCALE;
  const carHalfW = 0.52 * scale;
  const stepDist = 0.4;

  let samples = 0, headingJumps = 0, maxHeadingJumpDeg = 0, lateralJumps = 0, maxLateralJump = 0;
  let centreLineCrossings = 0, kerbCrossings = 0, snappingLaneChanges = 0;

  for (const route of view?.routes ?? []) {
    let prev: { x: number; z: number; h: number; lat: number | null; oneway: boolean; lanes: number } | null = null;
    for (let d = 0; d <= route.length; d += stepDist) {
      const dist = Math.min(d, route.length);
      const [x, , z, h] = sampleRoadRoute(route, dist, driveSide, scale);
      samples++;
      const ch = Math.cos(h), sh = Math.sin(h);
      const near = wayGrid.nearestAligned(x, z, h);
      let curLat: number | null = null;
      const inJunc = nearMultiJunction(x, z);

      if (near) {
        const tx = near.seg.ux * near.dirSign, tz = near.seg.uz * near.dirSign;
        const rx = -tz * side, rz = tx * side;
        curLat = (x - near.foot[0]) * rx + (z - near.foot[1]) * rz;
        if (!near.seg.oneway && !inJunc && near.seg.innerHalf >= carHalfW * 1.9 && curLat - carHalfW < -0.08) {
          centreLineCrossings++;
          recordSpot([x, z], near.seg.name, 1.2, "centre-line-crossing");
        }
      }

      const lx = x - sh * (carHalfW * 0.92), lz = z + ch * (carHalfW * 0.92);
      const rx = x + sh * (carHalfW * 0.92), rz = z - ch * (carHalfW * 0.92);
      if (!roadGrid.contains(x, z) || !roadGrid.contains(lx, lz) || !roadGrid.contains(rx, rz)) {
        kerbCrossings++;
        recordSpot([x, z], near?.seg.name ?? "road", 1.5, "kerb-crossing");
      }

      if (prev) {
        const dhDeg = (Math.abs(wrapAngle(h - prev.h)) * 180) / Math.PI;
        if (dhDeg > maxHeadingJumpDeg) maxHeadingJumpDeg = dhDeg;
        if (dhDeg > 18) { headingJumps++; recordSpot([x, z], near?.seg.name ?? "junction", 8 + dhDeg * 0.15, "heading-jump"); }
        const latStep = Math.abs(-(x - prev.x) * Math.sin(prev.h) + (z - prev.z) * Math.cos(prev.h));
        if (latStep > maxLateralJump) maxLateralJump = latStep;
        if (latStep > 0.12) { lateralJumps++; recordSpot([x, z], near?.seg.name ?? "junction", 8 + latStep * 10, "lateral-jump"); }
        if (curLat !== null && prev.lat !== null && near && !inJunc) {
          if ((near.seg.oneway !== prev.oneway || near.seg.lanes !== prev.lanes) && Math.abs(curLat - prev.lat) > 0.14) {
            snappingLaneChanges++;
            recordSpot([x, z], near.seg.name, 7, "snapping-lane-change");
          }
        }
      }
      prev = { x, z, h, lat: curLat, oneway: near?.seg.oneway ?? false, lanes: near?.seg.lanes ?? 1 };
    }
  }

  const ranked = [...spotIssues.values()].sort((a, b) => b.score - a.score);
  const worstSpots: RoadSpotIssue[] = [];
  for (const item of ranked) {
    if (worstSpots.length >= 5) break;
    if (worstSpots.some((s) => Math.hypot(s.at[0] - item.at[0], s.at[1] - item.at[1]) < 30)) continue;
    worstSpots.push({
      at: [Math.round(item.at[0] * 10) / 10, Math.round(item.at[1] * 10) / 10],
      score: Math.round(item.score * 10) / 10, label: item.label, reasons: [...item.reasons].sort(),
    });
  }

  return {
    cityId, driveSide,
    surface: { junctionsVisited, widthChangesVisited, surfaceGaps, unfilletedInnerCorners, outerMitreSpikes, untaperedWidthSteps, protrudingOverlaps },
    vehicles: {
      routesVisited: view?.routes.length ?? 0, routesBeforeJoining: before.routes.length, missingLinks, samples, headingJumps,
      maxHeadingJumpDeg: Math.round(maxHeadingJumpDeg * 10) / 10,
      lateralJumps, maxLateralJump: Math.round(maxLateralJump * 1000) / 1000,
      centreLineCrossings, kerbCrossings, snappingLaneChanges,
    },
    worstSpots,
  };
}
