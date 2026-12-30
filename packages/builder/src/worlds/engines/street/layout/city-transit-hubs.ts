// Station hub grouping and track polyline slicing for baked real-city public transport lines.
// Pure layout geometry (no DOM, no three.js).
import type { Society, TransitLineSpec } from "@noopolis/model";
import { areaRing } from "./city-map-area.ts";
import { mapAreaCropKey } from "./city-map-crop.ts";
import { projectOnSegment } from "./city-map-plane.ts";
import { cityById, cityIds, cityOfProject } from "./city-registry.ts";
import { clipTransitToArea } from "./city-transit-crop.ts";
import { cityTransit } from "./city-transit-data.ts";
import type { BakedPlacedStops, DecodedTransitEntrance, DecodedTransitLine, DecodedTransitStop, DecodedUndergroundStation } from "./city-transit-format.ts";
import type { Point2 } from "./street-path-types.ts";

export interface TransitHub {
  /** Valid Simfile place identifier, e.g. "hub-friedrichstrasse". */
  id: string;
  /** Human-readable station name. */
  name: string;
  /** Mean [x, z] coordinates in scene units. */
  at: Point2;
}

export interface ResolvedTransitLine extends DecodedTransitLine {
  /** Hub id for each stop in `stops` (same length as `stops`). */
  hubIds: string[];
}

export interface ResolvedTransitNetwork {
  cityId: string;
  skippedLines?: boolean;
  lines: ResolvedTransitLine[];
  hubs: TransitHub[];
  entrances?: DecodedTransitEntrance[] | undefined;
  stations?: DecodedUndergroundStation[] | undefined;
  placedStops?: BakedPlacedStops | undefined;
}

const slug = (text: string): string => text
  .normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/ß/g, "ss")
  .toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

const baseStationName = (name: string): string => name
  .replace(/^(s\+u|s|u)\s+/i, "").replace(/\s*\(.*?\)\s*/g, "").replace(/\/.*$/, "").trim();

/** Returns the synchronous city line specifications (no coordinates) from city.json, if any. */
export function cityTransitSpecs(cityId: string): TransitLineSpec[] {
  const lines = cityById(cityId).definition.transport.lines;
  return lines ? structuredClone(lines) : [];
}

const resolvedCache = new WeakMap<Society, { key: string; baked: unknown; result: ResolvedTransitNetwork }>();

/**
 * Resolves a project's declared `publicTransport.lines` against the layout city's baked `transit.json`.
 * Returns undefined when the project uses legacy bus/rail or runs on a city without baked transit data.
 */
export function resolveCityTransit(project: Society): ResolvedTransitNetwork | undefined {
  const declared = project.liveSession?.publicTransport?.lines;
  if (!declared?.length) return undefined;
  const city = cityOfProject(project);
  if (!city) return undefined;
  const baked = cityTransit(city.id);
  if (!baked) return city.definition.transport.lines?.length
    ? { cityId: city.id, lines: [], hubs: [], skippedLines: true }
    : undefined;
  const cropKey = mapAreaCropKey(project.mapArea);
  const cacheKey = city.id + ":" + cropKey + ":" + JSON.stringify(declared);
  const cached = resolvedCache.get(project);
  if (cached && cached.key === cacheKey && cached.baked === baked) return cached.result;

  const byId = new Map(baked.lines.map((line) => [line.id, line]));
  const byRef = new Map(baked.lines.map((line) => [`${line.mode}:${line.ref}`, line]));
  const matched: DecodedTransitLine[] = [];
  for (const spec of declared) {
    const found = byId.get(spec.id) ?? (spec.ref ? byRef.get(`${spec.mode}:${spec.ref}`) : undefined);
    if (!found) continue;
    matched.push({
      ...found,
      name: spec.name,
      mode: spec.mode,
      colour: spec.colour ?? found.colour,
      operator: spec.operator ?? found.operator,
      headway: spec.headway,
      dwellSeconds: spec.dwellSeconds ?? found.dwellSeconds,
      hours: spec.hours ?? found.hours,
      speedKmh: spec.speedKmh ?? found.speedKmh,
      capacity: spec.capacity,
      vehicleModel: spec.vehicleModel ?? found.vehicleModel,
      underground: spec.underground ?? found.underground,
    });
  }
  // When a society (e.g. Berlin) is relocated onto another city with baked transit (e.g. Amsterdam),
  // adopt the host city's real lines so transit continues to work on the new map.
  const hostLines = city.definition.transport.lines ?? [];
  const usesHostLines = declared.every(spec => hostLines.some(line => line.id === spec.id && line.mode === spec.mode));
  const relocated = !usesHostLines && cityIds().some(id => id !== city.id && declared.every(spec =>
    cityById(id).definition.transport.lines?.some(other => other.id === spec.id && other.mode === spec.mode)));
  const selected = relocated ? baked.lines : matched;
  const ids = new Set<string>();
  const active = selected.filter(line => {
    if (ids.has(line.id) || !line.headway || ![line.speedKmh, line.dwellSeconds, line.headway.peak, line.capacity]
      .every(value => Number.isFinite(value) && value > 0) || !Number.isInteger(line.capacity)) return false;
    ids.add(line.id);
    return true;
  });
  const scoped = cropKey && project.mapArea
    ? clipTransitToArea(active, baked.entrances, areaRing(city, project.mapArea), baked.stations)
    : { lines: active, entrances: baked.entrances, stations: baked.stations };
  const result = groupStationHubs(city.id, scoped.lines, scoped.entrances, scoped.stations);
  if (!cropKey && baked.placedStops) result.placedStops = baked.placedStops;
  if (active.length < (relocated ? hostLines : declared).length) result.skippedLines = true;
  resolvedCache.set(project, { key: cacheKey, baked, result });
  return result;
}

// Maximum distance (in scene units, ~260 m) for two stops with the same station base name to share a transfer hub.
const HUB_MERGE_DIST = 110;

function groupStationHubs(
  cityId: string,
  lines: readonly DecodedTransitLine[],
  entrances?: DecodedTransitEntrance[],
  stations?: DecodedUndergroundStation[],
): ResolvedTransitNetwork {
  const groups: { key: string; name: string; points: Point2[]; sumX: number; sumZ: number }[] = [];
  const lineHubIds: string[][] = [];

  for (const line of lines) {
    const ids: string[] = [];
    for (const stop of line.stops) {
      if (stop.edge) { ids.push(""); continue; }
      const clean = baseStationName(stop.name) || stop.name;
      const key = slug(clean) || stop.id;
      const accessAt = stop.entrance ?? stop.at;
      let match: (typeof groups)[number] | undefined;
      let bestDist = Infinity;
      for (const group of groups) {
        if (group.key !== key) continue;
        const cx = group.sumX / group.points.length;
        const cz = group.sumZ / group.points.length;
        const d = Math.hypot(cx - accessAt[0], cz - accessAt[1]);
        if (d <= HUB_MERGE_DIST && d < bestDist) {
          bestDist = d;
          match = group;
        }
      }
      if (match) {
        match.points.push(accessAt);
        match.sumX += accessAt[0];
        match.sumZ += accessAt[1];
        ids.push("");
      } else {
        groups.push({ key, name: clean, points: [accessAt], sumX: accessAt[0], sumZ: accessAt[1] });
        ids.push("");
      }
    }
    lineHubIds.push(ids);
  }

  // Assign deterministic unique Simfile place ids to each hub.
  const usedIds = new Set<string>();
  const hubs: TransitHub[] = groups.map((g) => {
    let id = `hub-${g.key}`;
    for (let n = 2; usedIds.has(id); n++) id = `hub-${g.key}-${n}`;
    usedIds.add(id);
    return {
      id,
      name: g.name,
      at: [g.sumX / g.points.length, g.sumZ / g.points.length],
    };
  });

  // Resolve each stop to its matched hub id.
  const resolvedLines: ResolvedTransitLine[] = lines.map((line) => {
    const hubIds = line.stops.map((stop) => {
      if (stop.edge) return "";
      const clean = baseStationName(stop.name) || stop.name;
      const key = slug(clean) || stop.id;
      const accessAt = stop.entrance ?? stop.at;
      let best: TransitHub | undefined;
      let bestDist = Infinity;
      for (let i = 0; i < groups.length; i++) {
        if (groups[i]!.key !== key) continue;
        const hub = hubs[i]!;
        const d = Math.hypot(hub.at[0] - accessAt[0], hub.at[1] - accessAt[1]);
        if (d < bestDist) {
          bestDist = d;
          best = hub;
        }
      }
      return best!.id;
    });
    return { ...line, hubIds };
  });

  return { cityId, lines: resolvedLines, hubs, ...(entrances?.length ? { entrances } : {}), ...(stations?.length ? { stations } : {}) };
}

/** Counts how many lines in `network` serve each station hub. */
export function hubLineCounts(network: ResolvedTransitNetwork): Map<string, number> {
  const counts = new Map<string, number>();
  for (const line of network.lines) {
    for (const hubId of new Set(line.hubIds)) if (hubId) counts.set(hubId, (counts.get(hubId) ?? 0) + 1);
  }
  return counts;
}

/** Selects stop indices of `line` for the planner route graph, capping dense networks (>17-stop lines). */
export function routedStopIndices(line: ResolvedTransitLine, hubCounts: ReadonlyMap<string, number>, denseNetwork = false): Set<number> {
  const k = line.stops.length, kept = new Set<number>();
  if (!denseNetwork && k <= 17) {
    for (let idx = 0; idx < k; idx++) {
      if (k <= 10 || idx === 0 || idx === k - 1 || (hubCounts.get(line.hubIds[idx]!) ?? 0) >= 2 || idx % 2 === 0) kept.add(idx);
    }
    return kept;
  }
  kept.add(0);
  kept.add(k - 1);
  const maxStops = line.mode === "bus" ? 7 : 8;
  if (line.mode !== "bus") {
    for (let idx = 1; idx < k - 1; idx++) {
      if ((hubCounts.get(line.hubIds[idx]!) ?? 0) >= 2 && kept.size < maxStops) kept.add(idx);
    }
  }
  const slots = Math.min(maxStops - 1, k - 1);
  if (slots >= 2) {
    const step = (k - 1) / slots;
    const win = line.mode === "bus" ? 2 : 1;
    for (let slot = 1; slot < slots && kept.size < maxStops; slot++) {
      const target = Math.round(slot * step);
      let best = target, bestDeg = -1;
      for (let d = -win; d <= win; d++) {
        const cand = target + d;
        if (cand <= 0 || cand >= k - 1 || kept.has(cand)) continue;
        const deg = hubCounts.get(line.hubIds[cand]!) ?? 0;
        if (deg > bestDeg) { bestDeg = deg; best = cand; }
      }
      kept.add(best);
    }
  }
  return kept;
}

/** Whether `network` is dense enough to prune single-line intermediate hubs from the planner graph. */
export const isDenseTransitNetwork = (network: ResolvedTransitNetwork): boolean =>
  network.lines.some((line) => line.stops.length > 17);

/** Returns the set of hub ids referenced by at least one planner route in `network`. */
export function routedHubIds(network: ResolvedTransitNetwork): Set<string> {
  const dense = isDenseTransitNetwork(network);
  if (!dense) return new Set(network.hubs.map((hub) => hub.id));
  const counts = hubLineCounts(network);
  const active = new Set<string>();
  for (const line of network.lines) {
    if (line.stops.length < 2) continue;
    for (const idx of routedStopIndices(line, counts, true)) {
      const hubId = line.hubIds[idx];
      if (hubId) active.add(hubId);
    }
  }
  return active;
}

/** Slices a line's polyline into consecutive segments between its ordered stops. */
export function sliceLineSegments(points: readonly Point2[], stops: readonly DecodedTransitStop[], simplifyTol = 0.9): Point2[][] {
  if (points.length < 2 || stops.length < 2) {
    return stops.slice(0, -1).map((stop, i) => [stop.at, stops[i + 1]!.at]);
  }
  // Compute cumulative distance along `points`.
  const cum: number[] = [0];
  for (let i = 1; i < points.length; i++) {
    cum.push(cum[i - 1]! + Math.hypot(points[i]![0] - points[i - 1]![0], points[i]![1] - points[i - 1]![1]));
  }
  const totalLen = cum.at(-1) ?? 0;

  // Project each stop monotonically along the polyline.
  const stopDist: number[] = [];
  let minD = 0;
  for (let s = 0; s < stops.length; s++) {
    const target = stops[s]!.at;
    let bestD = minD, bestDist = Infinity;
    for (let i = 0; i + 1 < points.length; i++) {
      const hit = projectOnSegment(target, points[i]!, points[i + 1]!);
      const along = cum[i]! + hit.t * (cum[i + 1]! - cum[i]!);
      if (along + 0.05 < minD) continue;
      if (hit.distance < bestDist) {
        bestDist = hit.distance;
        bestD = Math.max(minD, along);
      }
    }
    if (!Number.isFinite(bestDist)) bestD = s === stops.length - 1 ? totalLen : minD;
    stopDist.push(bestD);
    minD = bestD;
  }

  const pointAt = (d: number): Point2 => {
    if (d <= 0) return points[0]!;
    if (d >= totalLen) return points.at(-1)!;
    for (let i = 0; i + 1 < points.length; i++) {
      if (d <= cum[i + 1]!) {
        const span = cum[i + 1]! - cum[i]!;
        const t = span > 0 ? (d - cum[i]!) / span : 0;
        const a = points[i]!, b = points[i + 1]!;
        return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
      }
    }
    return points.at(-1)!;
  };

  const segments: Point2[][] = [];
  for (let s = 0; s + 1 < stops.length; s++) {
    const d0 = stopDist[s]!, d1 = stopDist[s + 1]!;
    const seg: Point2[] = [pointAt(d0)];
    for (let i = 1; i + 1 < points.length; i++) {
      if (cum[i]! > d0 + 0.05 && cum[i]! < d1 - 0.05) seg.push(points[i]!);
    }
    seg.push(pointAt(d1));
    segments.push(simplifyPoints(seg, simplifyTol));
  }
  return segments;
}

/** Offsets a 2D polyline to the right-hand side of travel by `offset` units (dual-track / dual-lane separation). */
export function offsetPolyline(points: readonly Point2[], offset: number): Point2[] {
  if (points.length < 2 || Math.abs(offset) < 1e-6) return [...points];
  return points.map((p, i) => {
    const prev = points[Math.max(0, i - 1)]!;
    const next = points[Math.min(points.length - 1, i + 1)]!;
    const dx = next[0] - prev[0];
    const dz = next[1] - prev[1];
    const len = Math.hypot(dx, dz) || 1;
    // Right-hand normal in XZ plane (with +X east, +Z south): (-dz/len, dx/len).
    return [p[0] + (-dz / len) * offset, p[1] + (dx / len) * offset];
  });
}

function simplifyPoints(points: readonly Point2[], tol: number): Point2[] {
  if (points.length <= 2) return [...points];
  const first = points[0]!, last = points.at(-1)!;
  let maxD = 0, idx = 0;
  for (let i = 1; i + 1 < points.length; i++) {
    const d = projectOnSegment(points[i]!, first, last).distance;
    if (d > maxD) { maxD = d; idx = i; }
  }
  if (maxD > tol) {
    const left = simplifyPoints(points.slice(0, idx + 1), tol);
    const right = simplifyPoints(points.slice(idx), tol);
    return [...left.slice(0, -1), ...right];
  }
  return [first, last];
}

const round4 = (v: number): number => Math.round(v * 10000) / 10000;
const round6 = (v: number): number => Math.round(v * 1e6) / 1e6;

/** Converts a 2D polyline segment into Simfile keyframes `[progress, x, y, z, heading]`. */
export function buildCourse(points: readonly Point2[], y: number | ((point: Point2) => number)): number[][] {
  const heightOf = typeof y === "function" ? y : () => y;
  const clean: Point2[] = [points[0]!];
  for (let i = 1; i < points.length; i++) {
    const prev = clean.at(-1)!, cur = points[i]!;
    if (Math.hypot(cur[0] - prev[0], cur[1] - prev[1]) > 0.02) clean.push(cur);
  }
  if (clean.length < 2) {
    const a = points[0]!, b = points.at(-1) ?? a;
    const h = Math.atan2(b[1] - a[1], b[0] - a[0]);
    const ya = round4(heightOf(a));
    return [[0, round4(a[0]), ya, round4(a[1]), round4(h)], [1, round4(a[0] + 0.05), ya, round4(a[1]), round4(h)]];
  }
  const cum: number[] = [0];
  for (let i = 1; i < clean.length; i++) {
    cum.push(cum[i - 1]! + Math.hypot(clean[i]![0] - clean[i - 1]![0], clean[i]![1] - clean[i - 1]![1]));
  }
  const total = cum.at(-1)! || 1;
  const rows: number[][] = [];
  for (let i = 0; i < clean.length; i++) {
    const p = clean[i]!;
    const a = clean[Math.max(0, i - 1)]!, b = clean[Math.min(clean.length - 1, i + 1)]!;
    const heading = Math.atan2(b[1] - a[1], b[0] - a[0]);
    const rawProg = i === 0 ? 0 : i === clean.length - 1 ? 1 : round6(cum[i]! / total);
    if (rows.length && rawProg <= rows.at(-1)![0]!) continue;
    rows.push([rawProg, round4(p[0]), round4(heightOf(p)), round4(p[1]), round4(heading)]);
  }
  if (rows.length < 2) {
    const p = clean[0]!;
    rows.push([1, round4(p[0] + 0.05), round4(heightOf(p)), round4(p[1]), 0]);
  }
  rows[0]![0] = 0;
  rows[rows.length - 1]![0] = 1;
  return rows;
}
