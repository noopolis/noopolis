// Pure OSM-to-CityTransitFile bake logic shared by scripts/city-transit-bake.ts and its tests.
import { cityProjection } from "@noopolis/model";
import { decodeRuns, RAIL_KINDS, STOP_KINDS, WAY_KINDS, type CityMapFile } from "../src/worlds/engines/street/layout/city-map-format.ts";
import { lineIndex } from "../src/worlds/engines/street/layout/city-map-plane.ts";
import {
  CITY_TRANSIT_VERSION, CITY_UNIT, MAP_ATTRIBUTION, MAP_QUANTUM, encodeRun,
  type BakedTransitEntrance, type BakedTransitLine, type BakedTransitStop, type CityTransitFile,
} from "../src/worlds/engines/street/layout/city-transit-format.ts";
import { pointInPolygon, type P } from "./city-map-geometry.ts";
import {
  DRIVABLE_WAY_KINDS, shouldFlushOffOutline, splitTracedRun,
  type TransitBakeContext,
} from "./city-transit-split.ts";
import type { CityLineTimetable, CityTransitBakeOptions } from "./city-transit-timetable-types.ts";
import { dist, traceRelationPath, type RawElement, type RawStop } from "./city-transit-trace.ts";
import { bakeUndergroundStations } from "./city-transit-bake-underground.ts";

const snap = (v: number): number => Math.round(v * MAP_QUANTUM) / MAP_QUANTUM;
const quant = (p: P): [number, number] => [snap(p[0]), snap(p[1])];

export const slug = (text: string): string => text
  .normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/ß/g, "ss").toLowerCase()
  .replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

export function baseStopKey(name: string, options: CityTransitBakeOptions = {}): string {
  let key = name;
  for (const rule of options.stopKeyRules ?? []) {
    key = key.replace(new RegExp(rule.pattern, rule.flags ?? "i"), rule.replace ?? "");
  }
  return slug(key.replace(/\/.*$/, ""));
}

export function cleanStopName(rawName: string, options: CityTransitBakeOptions = {}): string {
  let cleaned = rawName.replace(/\s*[\u2013\u2014]\s*/g, " - ");
  for (const rule of options.stopNameRules ?? []) {
    cleaned = cleaned.replace(new RegExp(rule.pattern, rule.flags ?? "i"), rule.replace ?? "");
  }
  if (options.stripStationSuffix) {
    cleaned = cleaned.replace(/\s*\bStation$/i, "");
  }
  return cleaned
    .replace(/\u200B/g, "")
    .replace(/\s{2,}/g, " ")
    .trim();
}

export function rawStopName(
  tags: Record<string, string> | undefined,
  nativeToEn: ReadonlyMap<string, string>,
  options: CityTransitBakeOptions = {},
): string | undefined {
  if (!tags) return undefined;
  const native = tags["name"];
  if (native && (/[a-zA-Z]/.test(native) || !/\p{L}/u.test(native))) return native;
  const romanized = options.romanizedNameTag ? tags[options.romanizedNameTag] : undefined;
  return tags["name:en"] || (native ? nativeToEn.get(native) : undefined) || tags["int_name"] || romanized || native;
}

function stopPoint(el: RawElement, projectLatLon: (lat: number, lon: number) => P): P | null {
  if (el.lat !== undefined && el.lon !== undefined) return projectLatLon(el.lat, el.lon);
  if (el.center) return projectLatLon(el.center.lat, el.center.lon);
  if (el.geometry?.length) {
    const mid = el.geometry[Math.floor(el.geometry.length / 2)]!;
    return projectLatLon(mid.lat, mid.lon);
  }
  return null;
}

interface OsmSubwayEntrance {
  at: P;
  matchName: string;
  label?: string | undefined;
}

function stopLayerAt(line: BakedTransitLine, at: readonly number[]): number {
  if (!line.layers?.length) return line.underground ? -1 : 0;
  const px = at[0] ?? 0, pz = at[1] ?? 0;
  const count = line.path[0] ?? 0;
  let x = 0, z = 0, bestD = Infinity, bestL = 0;
  for (let i = 0; i < count; i++) {
    x += line.path[1 + i * 2] ?? 0;
    z += line.path[2 + i * 2] ?? 0;
    const d = Math.hypot(x / 10 - px, z / 10 - pz);
    if (d < bestD) { bestD = d; bestL = line.layers[i] ?? 0; }
  }
  return bestL;
}

function nearestStopEntrance(stopAt: P, stopName: string, entrances: readonly OsmSubwayEntrance[]): P | undefined {
  const key = slug(stopName);
  let bestNamed: { at: P; d: number } | undefined, bestAny: { at: P; d: number } | undefined;
  for (const ent of entrances) {
    const d = dist(stopAt, ent.at);
    if (d > 110) continue;
    if (!bestAny || d < bestAny.d) bestAny = { at: ent.at, d };
    if (key && slug(ent.matchName).includes(key) && (!bestNamed || d < bestNamed.d)) bestNamed = { at: ent.at, d };
  }
  return bestNamed?.at ?? bestAny?.at;
}

/** Matches collected OSM `railway=subway_entrance` nodes to underground station hubs. */
function matchHubEntrances(
  lines: readonly BakedTransitLine[],
  osmEntrances: readonly OsmSubwayEntrance[],
  options: CityTransitBakeOptions,
): BakedTransitEntrance[] {
  if (!osmEntrances.length) return [];
  interface HubSeed { key: string; name: string; mode: "subway" | "train"; sumX: number; sumZ: number; count: number; lines: Set<string> }
  const hubs: HubSeed[] = [];
  for (const line of lines) {
    if (line.mode !== "subway" && line.mode !== "train") continue;
    for (const stop of line.stops) {
      const isUndergroundStop = Boolean(line.underground) || (line.layers ? stopLayerAt(line, stop.at) < 0 : false);
      if (!isUndergroundStop) continue;
      const key = baseStopKey(stop.name, options) || stop.id;
      const sx = stop.at[0] ?? 0, sz = stop.at[1] ?? 0;
      const match = hubs.find((h) => h.key === key && Math.hypot(h.sumX / h.count - sx, h.sumZ / h.count - sz) <= 110);
      if (match) {
        match.sumX += sx;
        match.sumZ += sz;
        match.count++;
        match.lines.add(line.id);
        if (line.mode === "train") match.mode = "train";
      } else {
        hubs.push({ key, name: stop.name, mode: line.mode, sumX: sx, sumZ: sz, count: 1, lines: new Set([line.id]) });
      }
    }
  }

  const out: BakedTransitEntrance[] = [];
  const usedIds = new Set<string>();
  const pickedPts: P[] = [];
  for (const hub of hubs.sort((a, b) => b.lines.size - a.lines.size || a.key.localeCompare(b.key))) {
    const center: P = [hub.sumX / hub.count, hub.sumZ / hub.count];
    const nearby = osmEntrances
      .map((e) => ({ e, d: dist(e.at, center) }))
      .filter(({ d }) => d <= 125)
      .sort((a, b) => a.d - b.d);
    const maxEntrances = hub.lines.size >= 3 ? 2 : 1;
    let added = 0;
    for (const { e } of nearby) {
      if (added >= maxEntrances) break;
      if (pickedPts.some((p) => dist(p, e.at) < 16)) continue;
      pickedPts.push(e.at);
      let id = `entrance-${hub.key}`;
      for (let n = 2; usedIds.has(id); n++) id = `entrance-${hub.key}-${n}`;
      usedIds.add(id);
      out.push({ id, name: hub.name, mode: hub.mode, at: quant(e.at), ...(e.label ? { label: e.label } : {}) });
      added++;
    }
  }
  return out;
}

export interface BakeCityTransitInput {
  id: string;
  origin: readonly [number, number];
  mapFile: Pick<CityMapFile, "outline" | "rails" | "ways"> & Partial<Pick<CityMapFile, "stops" | "names">>;
  elements: readonly RawElement[];
  timetables: readonly CityLineTimetable[];
  options?: CityTransitBakeOptions | undefined;
  warn?: (msg: string) => void;
}

export function bakeCityTransit({
  id, origin, mapFile, elements, timetables, options = {}, warn = (msg) => console.warn(msg),
}: BakeCityTransitInput): CityTransitFile {
  const outline: P[] = decodeRuns(mapFile.outline)[0] ?? [];
  if (outline.length < 3) throw Error(`cities/${id}/map.json has no outline polygon.`);
  const within = (p: P): boolean => pointInPolygon(p, outline);
  const railRuns = decodeRuns(mapFile.rails.points);
  const wayRuns = decodeRuns(mapFile.ways.points);
  const bakeCtx: TransitBakeContext = {
    outline,
    railIdx: lineIndex(railRuns.filter((_, i) => RAIL_KINDS[mapFile.rails.kind[i]!] === "rail")),
    tramIdx: lineIndex(railRuns.filter((_, i) => RAIL_KINDS[mapFile.rails.kind[i]!] === "tram")),
    // Buses may drive only on drivable road kinds (excludes cycleways, footways and steps).
    wayIdx: lineIndex(wayRuns.filter((_, i) => DRIVABLE_WAY_KINDS.has(WAY_KINDS[mapFile.ways.kind[i]!]!))),
  };

  const mapStops: { name: string; kind: string; at: P }[] = mapFile.stops && mapFile.names
    ? decodeRuns(mapFile.stops.points).map((pts, i) => {
        const nameIdx = mapFile.stops!.name[i];
        return {
          name: nameIdx !== undefined && nameIdx >= 0 ? (mapFile.names![nameIdx] ?? "") : "",
          kind: STOP_KINDS[mapFile.stops!.kind[i] ?? 0] ?? "bus",
          at: pts[0] ?? [0, 0],
        };
      }).filter((s) => s.name.length > 0)
    : [];

  const fallbackStopName = (at: P, mode: string): string | undefined => {
    const railMode = mode === "train" || mode === "subway";
    let best: { name: string; d: number } | undefined;
    for (const s of mapStops) {
      const kindMatch = railMode ? (s.kind === "station" || s.kind === "metro") : s.kind === mode;
      if (!kindMatch) continue;
      const d = dist(at, s.at);
      if (d <= 25 && (!best || d < best.d)) best = { name: s.name, d };
    }
    return best?.name;
  };

  const entranceMode = options.subwayEntrances ?? "hub";
  const ignoreStopRes = (options.ignoreStopPatterns ?? []).map((pattern) => new RegExp(pattern, "i"));
  const { project: projectLatLon } = cityProjection(origin);
  const nodes = new Map<number, RawElement>();
  const ways = new Map<number, RawElement>();
  const relations: RawElement[] = [];
  const subwayEntrances: OsmSubwayEntrance[] = [];
  const nativeToEn = new Map<string, string>();
  for (const el of elements) {
    if (el.tags?.["name"] && el.tags?.["name:en"] && !/[a-zA-Z]/.test(el.tags["name"])) nativeToEn.set(el.tags["name"], el.tags["name:en"]);
    if (el.type === "node") {
      nodes.set(el.id, el);
      if (entranceMode !== "none" && el.tags?.["railway"] === "subway_entrance" && el.lat !== undefined && el.lon !== undefined) {
        const at = projectLatLon(el.lat, el.lon);
        if (within(at)) {
          const rawLabel = el.tags["name"] ?? el.tags["ref"];
          const label = rawLabel ? cleanStopName(rawLabel, options) : undefined;
          subwayEntrances.push({
            at,
            matchName: el.tags["name:en"] || el.tags["name"] || el.tags["ref"] || "",
            ...(label ? { label } : {}),
          });
        }
      }
    } else if (el.type === "way") ways.set(el.id, el);
    else if (el.type === "relation") relations.push(el);
  }

  function extractStopRuns(rel: RawElement, spec: Pick<CityLineTimetable, "mode" | "underground">): RawStop[][] {
    const runs: RawStop[][] = [];
    let current: RawStop[] = [];
    const flush = (): void => { if (current.length >= 2) runs.push(current); current = []; };
    for (const m of rel.members ?? []) {
      const isStopPos = /^stop($|_)/.test(m.role), isPlatform = /^platform($|_)/.test(m.role);
      if (!isStopPos && !isPlatform) continue;
      const el = m.type === "node" ? nodes.get(m.ref) : m.type === "way" ? ways.get(m.ref) : undefined;
      if (!el) continue;
      const at = stopPoint(el, projectLatLon);
      if (!at) continue;
      const fallback = !options.romanizedNameTag && within(at) ? fallbackStopName(at, spec.mode) : undefined;
      const name = rawStopName(el.tags, nativeToEn, options) ?? fallback;
      if (!name) continue;
      const cleaned = cleanStopName(name, options);
      if (!cleaned || /^\d+[ab]?$|\bplatform\b/i.test(cleaned) || ignoreStopRes.some((re) => re.test(cleaned))) continue;
      const prev = current.at(-1);
      const prevSlug = prev ? slug(prev.name) : "";
      const curSlug = slug(cleaned);
      const prevBase = prev ? baseStopKey(prev.name, options) : "";
      const curBase = baseStopKey(cleaned, options);
      const sameAsPrev = !!prev && ((!!prevSlug && prevSlug === curSlug) || (!!prevBase && prevBase === curBase));
      if (!within(at)) {
        if (!sameAsPrev && shouldFlushOffOutline(at, spec, outline, options)) flush();
        continue;
      }
      if (prev && (sameAsPrev || dist(prev.at, at) < 12)) {
        // Prefer stop_position (on the track/street) over platform node when both appear consecutively.
        if (isStopPos && !prev.isStopPos) current[current.length - 1] = { name: cleaned, at, isStopPos };
        continue;
      }
      current.push({ name: cleaned, at, isStopPos });
    }
    flush();
    return runs;
  }

  function bakeLine(spec: CityLineTimetable): BakedTransitLine | null {
    const candidates = relations.filter((r) => spec.osmRoutes.includes(r.tags?.["route"] ?? "") && r.tags?.["ref"] === spec.ref);
    const allowMixedLayers = !spec.underground && (spec.mode === "subway" || spec.mode === "train");
    const preferKey = spec.preferStop ? slug(spec.preferStop) : undefined;
    let best: { rel: RawElement; stops: RawStop[]; path: P[]; snappedStops: P[]; layers?: number[] | undefined; preferred: boolean } | undefined;
    for (const rel of candidates) {
      for (const run of extractStopRuns(rel, spec)) {
        const traced = traceRelationPath(rel, run, ways, projectLatLon, allowMixedLayers);
        for (const split of splitTracedRun(run, traced, spec, bakeCtx, options)) {
          const preferred = !!preferKey && split.stops.some((s) => slug(s.name).includes(preferKey));
          if (!best || (preferred && !best.preferred) || (preferred === best.preferred && split.stops.length > best.stops.length)) {
            best = { rel, ...split, preferred };
          }
        }
      }
    }
    if (!best) {
      warn(`${id}: skipping ${spec.id} (ref=${spec.ref}): fewer than 2 stops inside extent`);
      return null;
    }
    const { path, snappedStops, layers } = best;
    const usedIds = new Set<string>();
    const stops = best.stops.map((stop, i) => {
      let stopId = slug(stop.name) || `stop-${i + 1}`;
      if (usedIds.has(stopId)) stopId = `${stopId}-${i + 1}`;
      usedIds.add(stopId);
      const at = quant(snappedStops[i] ?? stop.at);
      const entrance = entranceMode === "stop" && spec.underground && spec.mode === "subway"
        ? nearestStopEntrance(snappedStops[i] ?? stop.at, stop.name, subwayEntrances)
        : undefined;
      return { id: stopId, name: stop.name, at, ...(entrance ? { entrance: quant(entrance) } : {}) } satisfies BakedTransitStop;
    });
    const points = path.map(quant);
    if (spec.mode === "train" && !spec.underground && options.surfaceRailTerminals) {
      for (const first of [true, false]) {
        const stop = stops[first ? 0 : stops.length-1]!;
        const extension = options.surfaceRailTerminals[stop.id];
        const end = points[first ? 0 : points.length-1]!;
        if (!extension || dist(stop.at, extension.from) > .1 || dist(end, extension.from) > .1
          || !bakeCtx.railIdx.near(extension.to, .15)) continue;
        stop.at = [...extension.to];
        if (first) { points.unshift(stop.at); layers?.unshift(layers[0] ?? 0); }
        else { points.push(stop.at); layers?.push(layers.at(-1) ?? 0); }
      }
    }
    const encodedPath: number[] = [];
    encodeRun(points, encodedPath);
    const mixedLayers = allowMixedLayers && !!layers?.length && layers.some((l) => l < 0) && layers.some((l) => l >= 0);
    const osmColour = best.rel.tags?.["colour"];
    const colour = osmColour && /^#[0-9a-fA-F]{6}$/.test(osmColour) ? osmColour.toUpperCase() : spec.colour;
    return {
      id: spec.id, ref: spec.ref, name: spec.name, mode: spec.mode, colour, operator: spec.operator,
      ...(spec.underground ? { underground: true } : {}), stops, path: encodedPath,
      ...(mixedLayers && layers ? { layers } : {}),
      headway: spec.headway, dwellSeconds: spec.dwellSeconds, hours: spec.hours,
      speedKmh: spec.speedKmh, capacity: spec.capacity, vehicleModel: spec.vehicleModel,
    };
  }

  const lines = timetables.map(bakeLine).filter((line): line is BakedTransitLine => line !== null);
  const entrances = entranceMode === "hub" ? matchHubEntrances(lines, subwayEntrances, options) : [];
  const stations = options.undergroundStations?.length
    ? bakeUndergroundStations({ specs: options.undergroundStations, lines, elements, projectLatLon, within })
    : [];
  return {
    version: CITY_TRANSIT_VERSION,
    attribution: MAP_ATTRIBUTION,
    city: id,
    unit: CITY_UNIT,
    origin: [origin[0], origin[1]],
    lines,
    ...(entrances.length ? { entrances } : {}),
    ...(stations.length ? { stations } : {}),
  };
}
