// Pure geometry for underground station track centerlines and train-on-track alignment.
// Shared by city-transit-lower.ts (Simfile vehicle courses) and underground-station-mesh.ts (drawn rails)
// so every underground train rides squarely on its drawn steel rails at real station depth.
import { CITY_UNIT } from "@noopolis/model";
import { GROUND_Y } from "./city-map-levels.ts";
import type { DecodedStationPlatform, DecodedUndergroundStation } from "./city-transit-format.ts";
import type { Point2 } from "./street-path-types.ts";

// Extension past each platform end into the tunnel portals (in scene units).
export const STATION_PORTAL_EXT = 5.5;

export interface DrawnUndergroundTrack {
  readonly a: Point2;
  readonly b: Point2;
  readonly railY: number;
  readonly platformId: string;
  readonly thirdRailSide: 1 | -1;
}

export interface StationLineTracks {
  readonly railY: number;
  readonly forwardEntry: Point2;
  readonly forwardStop: Point2;
  readonly forwardExit: Point2;
  readonly reverseEntry: Point2;
  readonly reverseStop: Point2;
  readonly reverseExit: Point2;
  readonly drawnTracks: readonly DrawnUndergroundTrack[];
}

export const platformRailY = (depthMetres: number): number => GROUND_Y - depthMetres / CITY_UNIT;

function trackEndpoints(p: DecodedStationPlatform, sideSign: 1 | -1): { a: Point2; mid: Point2; b: Point2 } {
  const ux = Math.cos(p.yaw), uz = Math.sin(p.yaw);
  const nx = -uz, nz = ux;
  const halfLen = p.lengthMetres / (2 * CITY_UNIT) + STATION_PORTAL_EXT;
  const off = (p.trackOffsetMetres / CITY_UNIT) * sideSign;
  const mx = p.center[0] + nx * off, mz = p.center[1] + nz * off;
  return {
    a: [mx - ux * halfLen, mz - uz * halfLen],
    mid: [mx, mz],
    b: [mx + ux * halfLen, mz + uz * halfLen],
  };
}

function forwardTangentNear(linePoints: readonly Point2[] | undefined, target: Point2): Point2 | undefined {
  if (!linePoints || linePoints.length < 2) return undefined;
  let bestI = 0, bestD = Infinity;
  for (let i = 0; i < linePoints.length; i++) {
    const d = Math.hypot(linePoints[i]![0] - target[0], linePoints[i]![1] - target[1]);
    if (d < bestD) { bestD = d; bestI = i; }
  }
  const prev = linePoints[Math.max(0, bestI - 1)]!;
  const next = linePoints[Math.min(linePoints.length - 1, bestI + 1)]!;
  const dx = next[0] - prev[0], dz = next[1] - prev[1], len = Math.hypot(dx, dz);
  return len > 1e-4 ? [dx / len, dz / len] : undefined;
}

/**
 * Computes the exact forward, reverse and decorative track centerlines for `lineId` inside `station`.
 * Guarantees forward and reverse services ride on opposite sides of an island platform (or twin inner tracks)
 * aligned to the line's forward travel direction.
 */
export function stationLineTracks(
  station: DecodedUndergroundStation,
  lineId: string,
  linePoints?: readonly Point2[],
): StationLineTracks | undefined {
  const plats = station.platforms.filter((p) => p.lineId === lineId);
  if (!plats.length) return undefined;
  const first = plats[0]!;
  const railY = platformRailY(first.depthMetres);
  const ux = Math.cos(first.yaw), uz = Math.sin(first.yaw);
  const tang = forwardTangentNear(linePoints, first.center);
  // Flip track direction if the baked line travels opposite to the platform's stored yaw.
  const alongSign = tang && (tang[0] * ux + tang[1] * uz) < 0 ? -1 : 1;
  const fwdDir: Point2 = [ux * alongSign, uz * alongSign];
  // Right-hand side of forward travel in XZ (+X east, +Z south): (-fwdDir.z, fwdDir.x).
  const rightN: Point2 = [-fwdDir[1], fwdDir[0]];

  const orient = (t: { a: Point2; mid: Point2; b: Point2 }, dir: 1 | -1) =>
    dir > 0 ? { entry: t.a, stop: t.mid, exit: t.b } : { entry: t.b, stop: t.mid, exit: t.a };

  if (plats.length >= 2) {
    // Twin parallel island platforms (e.g. 4-track interchange hall): active tracks run between the two platforms,
    // plus outer tracks along the far edges of both platforms.
    const pA = plats[0]!, pB = plats[1]!;
    const dx = pB.center[0] - pA.center[0], dz = pB.center[1] - pA.center[1];
    const nA: Point2 = [-Math.sin(pA.yaw), Math.cos(pA.yaw)];
    const nB: Point2 = [-Math.sin(pB.yaw), Math.cos(pB.yaw)];
    const innerA: 1 | -1 = (dx * nA[0] + dz * nA[1]) >= 0 ? 1 : -1;
    const innerB: 1 | -1 = (-dx * nB[0] - dz * nB[1]) >= 0 ? 1 : -1;
    const trA = trackEndpoints(pA, innerA);
    const trB = trackEndpoints(pB, innerB);
    const outerA = trackEndpoints(pA, (innerA * -1) as 1 | -1);
    const outerB = trackEndpoints(pB, (innerB * -1) as 1 | -1);
    const midAll: Point2 = [(pA.center[0] + pB.center[0]) / 2, (pA.center[1] + pB.center[1]) / 2];
    const dotA = (trA.mid[0] - midAll[0]) * rightN[0] + (trA.mid[1] - midAll[1]) * rightN[1];
    const fwdRaw = dotA >= 0 ? trA : trB;
    const revRaw = dotA >= 0 ? trB : trA;
    const fwd = orient(fwdRaw, alongSign);
    const rev = orient(revRaw, (alongSign * -1) as 1 | -1);
    return {
      railY,
      forwardEntry: fwd.entry, forwardStop: fwd.stop, forwardExit: fwd.exit,
      reverseEntry: rev.entry, reverseStop: rev.stop, reverseExit: rev.exit,
      drawnTracks: [
        { a: trA.a, b: trA.b, railY, platformId: pA.id, thirdRailSide: innerA },
        { a: trB.a, b: trB.b, railY, platformId: pB.id, thirdRailSide: innerB },
        { a: outerA.a, b: outerA.b, railY, platformId: pA.id, thirdRailSide: (innerA * -1) as 1 | -1 },
        { a: outerB.a, b: outerB.b, railY, platformId: pB.id, thirdRailSide: (innerB * -1) as 1 | -1 },
      ],
    };
  }

  // Single island or side-platform hall: two tracks flanking the platform at +-trackOffsetMetres.
  const trPos = trackEndpoints(first, 1);
  const trNeg = trackEndpoints(first, -1);
  const n0: Point2 = [-uz, ux];
  const posIsRight = (n0[0] * rightN[0] + n0[1] * rightN[1]) >= 0;
  const fwdRaw = posIsRight ? trPos : trNeg;
  const revRaw = posIsRight ? trNeg : trPos;
  const fwd = orient(fwdRaw, alongSign);
  const rev = orient(revRaw, (alongSign * -1) as 1 | -1);
  return {
    railY,
    forwardEntry: fwd.entry, forwardStop: fwd.stop, forwardExit: fwd.exit,
    reverseEntry: rev.entry, reverseStop: rev.stop, reverseExit: rev.exit,
    drawnTracks: [
      { a: trPos.a, b: trPos.b, railY, platformId: first.id, thirdRailSide: 1 },
      { a: trNeg.a, b: trNeg.b, railY, platformId: first.id, thirdRailSide: -1 },
    ],
  };
}

/** Real rail elevation for an underground line if any baked station serves it, else undefined. */
export function undergroundLineElevation(
  stations: readonly DecodedUndergroundStation[] | undefined,
  lineId: string,
): number | undefined {
  if (!stations?.length) return undefined;
  for (const st of stations) {
    const plat = st.platforms.find((p) => p.lineId === lineId);
    if (plat) return platformRailY(plat.depthMetres);
  }
  return undefined;
}

/**
 * Aligns the start and/or end of a lowered inter-stop segment directly onto baked underground station tracks
 * so trains arrive through the tunnel portal, dwell dead-centre beside the platform, and exit squarely on rails.
 */
export function alignSegmentToUndergroundStations(
  seg: readonly Point2[],
  stations: readonly DecodedUndergroundStation[] | undefined,
  lineId: string,
  direction: "forward" | "reverse",
  fromHubId: string,
  toHubId: string,
  linePoints: readonly Point2[],
): Point2[] {
  if (!stations?.length || seg.length < 2) return [...seg];
  const fromSt = stations.find((s) => s.hubId === fromHubId);
  const toSt = stations.find((s) => s.hubId === toHubId);
  const fromTr = fromSt ? stationLineTracks(fromSt, lineId, linePoints) : undefined;
  const toTr = toSt ? stationLineTracks(toSt, lineId, linePoints) : undefined;
  if (!fromTr && !toTr) return [...seg];

  const out: Point2[] = [...seg];
  // Trim intermediate vertices inside the station footprint so the approach/departure is a clean straight run on rails.
  const clearRadius = (st: DecodedUndergroundStation): number => {
    let maxR = 26;
    for (const p of st.platforms) {
      if (p.lineId !== lineId) continue;
      maxR = Math.max(maxR, p.lengthMetres / (2 * CITY_UNIT) + STATION_PORTAL_EXT + 4);
    }
    return maxR;
  };

  let startIdx = 0;
  let endIdx = out.length - 1;
  if (fromSt && fromTr) {
    const r = clearRadius(fromSt);
    while (startIdx + 1 < endIdx && Math.hypot(out[startIdx + 1]![0] - fromSt.center[0], out[startIdx + 1]![1] - fromSt.center[1]) < r) {
      startIdx++;
    }
  }
  if (toSt && toTr) {
    const r = clearRadius(toSt);
    while (endIdx - 1 > startIdx && Math.hypot(out[endIdx - 1]![0] - toSt.center[0], out[endIdx - 1]![1] - toSt.center[1]) < r) {
      endIdx--;
    }
  }

  const middle = out.slice(startIdx + 1, endIdx);
  const result: Point2[] = [];
  if (fromTr) {
    const stop = direction === "forward" ? fromTr.forwardStop : fromTr.reverseStop;
    const exit = direction === "forward" ? fromTr.forwardExit : fromTr.reverseExit;
    result.push(stop, exit);
  } else {
    result.push(out[0]!);
  }
  result.push(...middle);
  if (toTr) {
    const entry = direction === "forward" ? toTr.forwardEntry : toTr.reverseEntry;
    const stop = direction === "forward" ? toTr.forwardStop : toTr.reverseStop;
    result.push(entry, stop);
  } else {
    result.push(out[out.length - 1]!);
  }
  return result;
}
