// Generic OpenStreetMap underground rapid-transit station baker.
// Measures real platform geometry, entrance coordinates and excavation bounds from OSM ways/nodes
// and baked transit lines so any city with a metro (Berlin, Paris, Tokyo, ...) can declare stations as data.
import {
  CITY_UNIT, MAP_QUANTUM, decodeRuns,
  type BakedStationEntrance, type BakedStationLevel, type BakedStationPlatform,
  type BakedTransitLine, type BakedUndergroundStation,
} from "../src/worlds/engines/street/layout/city-transit-format.ts";
import type { P } from "./city-map-geometry.ts";
import type { UndergroundPlatformSpec, UndergroundStationSpec } from "./city-transit-timetable-types.ts";
import { dist, type RawElement } from "./city-transit-trace.ts";

const snap = (v: number): number => Math.round(v * MAP_QUANTUM) / MAP_QUANTUM;
const round4 = (v: number): number => Math.round(v * 10000) / 10000;
const round1 = (v: number): number => Math.round(v * 10) / 10;
const quant = (p: P): [number, number] => [snap(p[0]), snap(p[1])];

const slug = (text: string): string => text
  .normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/ß/g, "ss").toLowerCase()
  .replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

const baseKey = (name: string): string => slug(name.replace(/^(s\+u|s|u)\s+/i, "").replace(/\/.*$/, ""));

export interface BakeUndergroundInput {
  specs: readonly UndergroundStationSpec[];
  lines: readonly BakedTransitLine[];
  elements: readonly RawElement[];
  projectLatLon: (lat: number, lon: number) => P;
  within: (p: P) => boolean;
}

interface MeasuredPolygon {
  center: P;
  yaw: number;
  lengthMetres: number;
  level?: number | undefined;
}

function measureWayPolygon(el: RawElement, projectLatLon: (lat: number, lon: number) => P): MeasuredPolygon | undefined {
  const geom = el.geometry;
  if (!geom || geom.length < 2) return undefined;
  const pts: P[] = geom.map((g) => projectLatLon(g.lat, g.lon));
  let maxD = 0, pa = pts[0]!, pb = pts[0]!;
  for (let i = 0; i < pts.length; i++) {
    for (let j = i + 1; j < pts.length; j++) {
      const d = dist(pts[i]!, pts[j]!);
      if (d > maxD) { maxD = d; pa = pts[i]!; pb = pts[j]!; }
    }
  }
  if (maxD < 1e-4) return undefined;
  const cx = pts.reduce((s, p) => s + p[0], 0) / pts.length;
  const cz = pts.reduce((s, p) => s + p[1], 0) / pts.length;
  const ux = (pb[0] - pa[0]) / maxD, uz = (pb[1] - pa[1]) / maxD;
  let minU = Infinity, maxU = -Infinity;
  for (const p of pts) {
    const u = (p[0] - cx) * ux + (p[1] - cz) * uz;
    if (u < minU) minU = u;
    if (u > maxU) maxU = u;
  }
  const rawLevel = el.tags?.["level"] ?? el.tags?.["layer"];
  const parsedLevel = rawLevel !== undefined ? Number.parseFloat(rawLevel) : Number.NaN;
  return {
    center: [cx, cz],
    yaw: Math.atan2(uz, ux),
    lengthMetres: (maxU - minU) * CITY_UNIT,
    ...(Number.isFinite(parsedLevel) ? { level: parsedLevel } : {}),
  };
}

function lineTangentAtStop(line: BakedTransitLine, stopAt: P): number {
  const pts = decodeRuns(line.path)[0] ?? [];
  if (pts.length < 2) return 0;
  let bestI = 0, bestD = Infinity;
  for (let i = 0; i < pts.length; i++) {
    const d = dist(pts[i]!, stopAt);
    if (d < bestD) { bestD = d; bestI = i; }
  }
  const prev = pts[Math.max(0, bestI - 1)]!;
  const next = pts[Math.min(pts.length - 1, bestI + 1)]!;
  return Math.atan2(next[1] - prev[1], next[0] - prev[0]);
}

function bakePlatform(
  spec: UndergroundPlatformSpec,
  hubKey: string,
  lineById: ReadonlyMap<string, BakedTransitLine>,
  wayById: ReadonlyMap<number, RawElement>,
  projectLatLon: (lat: number, lon: number) => P,
): BakedStationPlatform | undefined {
  const line = lineById.get(spec.lineId);
  if (!line) return undefined;
  const stop = line.stops.find((s) => baseKey(s.name) === hubKey || s.id === hubKey);
  if (!stop) return undefined;
  const stopAt: P = [stop.at[0] ?? 0, stop.at[1] ?? 0];
  const osmWay = spec.osmPlatformWayId !== undefined ? wayById.get(spec.osmPlatformWayId) : undefined;
  const measured = osmWay ? measureWayPolygon(osmWay, projectLatLon) : undefined;
  const center = measured ? measured.center : stopAt;
  const yaw = measured ? measured.yaw : lineTangentAtStop(line, stopAt);
  const lengthMetres = measured && measured.lengthMetres >= 40 ? round1(measured.lengthMetres) : spec.lengthMetres;
  const level = measured?.level ?? -Math.max(1, Math.round(spec.depthMetres / 3));
  return {
    id: spec.id,
    lineId: line.id,
    lineRef: line.ref,
    colour: line.colour,
    profile: spec.profile,
    level,
    depthMetres: spec.depthMetres,
    lengthMetres,
    widthMetres: spec.widthMetres,
    carWidthMetres: spec.carWidthMetres,
    carCount: spec.carCount,
    center: quant(center),
    yaw: round4(yaw),
    island: spec.island,
    trackOffsetMetres: spec.trackOffsetMetres,
    ...(spec.tileColour ? { tileColour: spec.tileColour } : {}),
  };
}

function buildFootprint(
  platforms: readonly BakedStationPlatform[],
  yaw: number,
): { center: [number, number]; footprint: [number, number][] } {
  const ux = Math.cos(yaw), uz = Math.sin(yaw);
  const vx = -uz, vz = ux;
  const pts: P[] = [];
  for (const p of platforms) {
    const halfL = (p.lengthMetres / CITY_UNIT) * 0.52;
    const halfW = (p.widthMetres / 2 + p.trackOffsetMetres + p.carWidthMetres) / CITY_UNIT;
    const pu = Math.cos(p.yaw), pz = Math.sin(p.yaw);
    const pv = -pz, pw = pu;
    const cx = p.center[0] ?? 0, cz = p.center[1] ?? 0;
    for (const su of [-1, 1]) {
      for (const sv of [-1, 1]) {
        pts.push([cx + su * pu * halfL + sv * pv * halfW, cz + su * pz * halfL + sv * pw * halfW]);
      }
    }
  }

  let minU = Infinity, maxU = -Infinity, minV = Infinity, maxV = -Infinity;
  for (const [x, z] of pts) {
    const u = x * ux + z * uz, v = x * vx + z * vz;
    if (u < minU) minU = u;
    if (u > maxU) maxU = u;
    if (v < minV) minV = v;
    if (v > maxV) maxV = v;
  }
  const pad = 2.5;
  minU -= pad; maxU += pad; minV -= pad; maxV += pad;
  const midU = (minU + maxU) / 2, midV = (minV + maxV) / 2;
  const toWorld = (u: number, v: number): [number, number] => quant([u * ux + v * vx, u * uz + v * vz]);
  // Counter-clockwise ring in (x east, z south) plane: (minU, maxV) -> (maxU, maxV) -> (maxU, minV) -> (minU, minV).
  const footprint: [number, number][] = [
    toWorld(minU, maxV),
    toWorld(maxU, maxV),
    toWorld(maxU, minV),
    toWorld(minU, minV),
  ];
  return { center: toWorld(midU, midV), footprint };
}

function buildLevels(
  platforms: readonly BakedStationPlatform[],
  mezzanineDepthMetres: number,
): BakedStationLevel[] {
  // Group platforms by depth band (within 1.5 m share a level), ordered deepest first (bottom-up like building floors).
  const sorted = [...platforms].sort((a, b) => b.depthMetres - a.depthMetres);
  const bands: { depth: number; platforms: BakedStationPlatform[] }[] = [];
  for (const p of sorted) {
    // Shallow platforms within 2 m of the mezzanine sit on the mezzanine cutaway level so they show together.
    if (p.depthMetres <= mezzanineDepthMetres + 2.0) continue;
    const hit = bands.find((b) => Math.abs(b.depth - p.depthMetres) <= 1.5);
    if (hit) hit.platforms.push(p);
    else bands.push({ depth: p.depthMetres, platforms: [p] });
  }
  const shallowPlatforms = platforms.filter((p) => p.depthMetres <= mezzanineDepthMetres + 2.0);
  const levels: BakedStationLevel[] = [];
  for (let i = 0; i < bands.length; i++) {
    const band = bands[i]!;
    const refs = [...new Set(band.platforms.map((p) => p.lineRef))].join(" / ");
    const nextDepth = i + 1 < bands.length ? bands[i + 1]!.depth : mezzanineDepthMetres;
    const ceilingMetres = round1(Math.max(nextDepth + 0.5, band.depth - 3.6));
    levels.push({
      index: i,
      name: `${refs} Platform (-${band.depth.toFixed(1)} m)`,
      kind: "platform",
      depthMetres: band.depth,
      ceilingMetres,
      platformIds: band.platforms.map((p) => p.id),
    });
  }
  const shallowRefs = [...new Set(shallowPlatforms.map((p) => p.lineRef))].join(" / ");
  levels.push({
    index: levels.length,
    name: shallowRefs ? `Ticket Hall & ${shallowRefs} (-${mezzanineDepthMetres.toFixed(1)} m)` : `Ticket Hall (-${mezzanineDepthMetres.toFixed(1)} m)`,
    kind: "mezzanine",
    depthMetres: mezzanineDepthMetres,
    ceilingMetres: 0,
    platformIds: shallowPlatforms.map((p) => p.id),
  });
  return levels;
}

/** Bakes generic multi-level underground rapid-transit stations from OSM elements and baked lines. */
export function bakeUndergroundStations(input: BakeUndergroundInput): BakedUndergroundStation[] {
  const { specs, lines, elements, projectLatLon, within } = input;
  if (!specs.length) return [];
  const lineById = new Map(lines.map((l) => [l.id, l]));
  const wayById = new Map<number, RawElement>();
  const entranceNodes: { id: number; at: P; ref?: string | undefined; name?: string | undefined; wheelchair: boolean }[] = [];
  for (const el of elements) {
    if (el.type === "way") wayById.set(el.id, el);
    else if (el.type === "node" && el.tags?.["railway"] === "subway_entrance" && el.lat !== undefined && el.lon !== undefined) {
      const at = projectLatLon(el.lat, el.lon);
      if (!within(at)) continue;
      entranceNodes.push({
        id: el.id,
        at,
        ...(el.tags["ref"] ? { ref: el.tags["ref"] } : {}),
        ...(el.tags["name"] ? { name: el.tags["name"] } : {}),
        wheelchair: el.tags["wheelchair"] === "yes",
      });
    }
  }

  const out: BakedUndergroundStation[] = [];
  for (const spec of specs) {
    const platforms: BakedStationPlatform[] = [];
    for (const pSpec of spec.platforms) {
      const baked = bakePlatform(pSpec, spec.hubKey, lineById, wayById, projectLatLon);
      if (baked) platforms.push(baked);
    }
    if (!platforms.length) continue;

    const meanX = platforms.reduce((s, p) => s + (p.center[0] ?? 0), 0) / platforms.length;
    const meanZ = platforms.reduce((s, p) => s + (p.center[1] ?? 0), 0) / platforms.length;
    const seedCenter: P = [meanX, meanZ];
    const radius = spec.entranceRadiusUnits ?? 75;
    const entrances: BakedStationEntrance[] = entranceNodes
      .filter((e) => {
        const d = dist(e.at, seedCenter);
        if (d > radius) return false;
        if (!e.name) return d <= radius * 0.65;
        return baseKey(e.name) === spec.hubKey || slug(e.name).includes(spec.hubKey);
      })
      .sort((a, b) => (a.ref ?? "").localeCompare(b.ref ?? "") || a.id - b.id)
      .map((e, i) => ({
        id: `${spec.id}-ent-${e.ref ? slug(e.ref) : i + 1}`,
        ...(e.ref ? { ref: e.ref } : {}),
        ...(e.name ? { name: e.name } : {}),
        at: quant(e.at),
        yaw: round4(Math.atan2(seedCenter[1] - e.at[1], seedCenter[0] - e.at[0])),
        ...(e.wheelchair ? { wheelchair: true } : {}),
      }));

    const primary = platforms.find((p) => p.id === spec.primaryPlatformId) ?? platforms[0]!;
    // Keep excavation yaw in (-PI/2, PI/2] for deterministic framing.
    let yaw = primary.yaw;
    while (yaw > Math.PI / 2) yaw -= Math.PI;
    while (yaw <= -Math.PI / 2) yaw += Math.PI;
    yaw = round4(yaw);

    const { center, footprint } = buildFootprint(platforms, yaw);
    const depthMetres = Math.max(...platforms.map((p) => p.depthMetres)) + 1.0;
    const levels = buildLevels(platforms, spec.mezzanineDepthMetres);

    out.push({
      id: spec.id,
      hubId: `hub-${spec.hubKey}`,
      name: spec.name,
      center,
      yaw,
      footprint,
      depthMetres,
      mezzanineDepthMetres: spec.mezzanineDepthMetres,
      ...(spec.hasTurnstiles !== undefined ? { hasTurnstiles: spec.hasTurnstiles } : {}),
      ...(spec.signAccent ? { signAccent: spec.signAccent } : {}),
      ...(spec.signLabel ? { signLabel: spec.signLabel } : {}),
      entrances,
      platforms,
      levels,
    });
  }
  return out;
}
