// Bakes OpenStreetMap route relations downloaded in .local/osm/<id>/transit.json (scripts/city-transit-fetch.ts)
// into packages/registry/cities/<id>/transit.json. Every rule is general: clipped to map.json's outline, stops
// ordered along the real relation, track/road polylines stitched and simplified on the relation's own OSM ways.
//   node --conditions=noopolis-source packages/builder/scripts/city-transit-bake.ts <id>
import { readFile, writeFile } from "node:fs/promises";
import { cityProjection, parseCityDefinition } from "@noopolis/model";
import { decodeRuns, RAIL_KINDS, STOP_KINDS, WAY_KINDS, type CityMapFile } from "../src/worlds/engines/street/layout/city-map-format.ts";
import { lineIndex } from "../src/worlds/engines/street/layout/city-map-plane.ts";
import {
  CITY_TRANSIT_VERSION, CITY_UNIT, MAP_ATTRIBUTION, MAP_QUANTUM, encodeRun,
  type BakedTransitLine, type BakedTransitStop, type CityTransitFile,
} from "../src/worlds/engines/street/layout/city-transit-format.ts";
import { pointInPolygon, type P } from "./city-map-geometry.ts";
import {
  baseStopKey, cleanStopName, dist, extractStationEntrances, slug, traceRelationPath,
  type RawElement, type RawStop,
} from "./city-transit-bake-helpers.ts";
import {
  DRIVABLE_WAY_KINDS, farOutsideOutline, segmentAllowed as checkSegmentAllowed, splitTracedRun,
  type TransitBakeContext,
} from "./city-transit-split.ts";
import { CITY_TIMETABLES, type CityLineTimetable } from "./city-transit-timetables.ts";

const id = process.argv[2] ?? "";
if (!id) throw Error("Usage: node --conditions=noopolis-source packages/builder/scripts/city-transit-bake.ts <city-id>");

const timetables = CITY_TIMETABLES[id];
if (!timetables?.length) throw Error(`No transit timetable definitions found for city ${id}.`);

const folder = new URL(`../../registry/cities/${id}/`, import.meta.url);
const city = parseCityDefinition(JSON.parse(await readFile(new URL("city.json", folder), "utf8")), id);
const mapFile = JSON.parse(await readFile(new URL("map.json", folder), "utf8")) as CityMapFile;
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

const mapStops: { name: string; kind: string; at: P }[] = decodeRuns(mapFile.stops.points).map((pts, i) => {
  const nameIdx = mapFile.stops.name[i];
  return {
    name: nameIdx !== undefined && nameIdx >= 0 ? (mapFile.names[nameIdx] ?? "") : "",
    kind: STOP_KINDS[mapFile.stops.kind[i] ?? 0] ?? "bus",
    at: pts[0] ?? [0, 0],
  };
}).filter((s) => s.name.length > 0);

const raw = JSON.parse(await readFile(new URL(`../../../.local/osm/${id}/transit.json`, import.meta.url), "utf8")) as { elements: RawElement[] };
const { project: projectLatLon } = cityProjection(city.map.origin);
const nodes = new Map<number, RawElement>();
const ways = new Map<number, RawElement>();
const relations: RawElement[] = [];
const subwayEntrances: { at: P; name: string }[] = [];
const nativeToEn = new Map<string, string>();
for (const el of raw.elements) {
  if (el.tags?.["name"] && el.tags?.["name:en"] && !/[a-zA-Z]/.test(el.tags["name"])) nativeToEn.set(el.tags["name"], el.tags["name:en"]);
  if (el.type === "node") {
    nodes.set(el.id, el);
    if (el.tags?.["railway"] === "subway_entrance" && el.lat !== undefined && el.lon !== undefined) {
      const p = projectLatLon(el.lat, el.lon);
      if (within(p)) subwayEntrances.push({ at: p, name: el.tags["name:en"] || el.tags["name"] || el.tags["ref"] || "" });
    }
  } else if (el.type === "way") ways.set(el.id, el);
  else if (el.type === "relation") relations.push(el);
}

const snap = (v: number): number => Math.round(v * MAP_QUANTUM) / MAP_QUANTUM;
const quant = (p: P): [number, number] => [snap(p[0]), snap(p[1])];

function rawStopName(tags: Record<string, string> | undefined): string | undefined {
  if (!tags) return undefined;
  const native = tags["name"];
  if (native && /[a-zA-Z]/.test(native)) return native;
  return tags["name:en"] || (native ? nativeToEn.get(native) : undefined) || tags["int_name"] || tags["name:ja-Latn"] || native;
}

function stopPoint(el: RawElement): P | null {
  if (el.lat !== undefined && el.lon !== undefined) return projectLatLon(el.lat, el.lon);
  if (el.center) return projectLatLon(el.center.lat, el.center.lon);
  if (el.geometry?.length) {
    const mid = el.geometry[Math.floor(el.geometry.length / 2)]!;
    return projectLatLon(mid.lat, mid.lon);
  }
  return null;
}

function fallbackStopName(at: P, mode: string): string | undefined {
  const railMode = mode === "train" || mode === "subway";
  let best: { name: string; d: number } | undefined;
  for (const s of mapStops) {
    const kindMatch = railMode ? (s.kind === "station" || s.kind === "metro") : s.kind === mode;
    if (!kindMatch) continue;
    const d = dist(at, s.at);
    if (d <= 25 && (!best || d < best.d)) best = { name: s.name, d };
  }
  return best?.name;
}

// Stable split interface shared by city bakes (Amsterdam, Berlin, Florence, Tokyo, Paris):
// splits only on genuine off-map runs (> MAX_OFF_MAP_LENGTH or > MAX_OFF_MAP_DEPTH outside
// map.outline) and on in-extent surface segments that leave mapped tracks or drivable ways.
const segmentAllowed = (pts: readonly P[], spec: CityLineTimetable): boolean =>
  checkSegmentAllowed(pts, spec, bakeCtx);

// Extracts contiguous in-extent stop runs, splitting only when a route genuinely leaves the map
// (past the brief-graze margin) and never before deduplicating stop/platform member pairs.
function extractStopRuns(rel: RawElement, spec: CityLineTimetable): RawStop[][] {
  const runs: RawStop[][] = [];
  let current: RawStop[] = [];
  const flush = (): void => { if (current.length >= 2) runs.push(current); current = []; };
  for (const m of rel.members ?? []) {
    const isStopPos = /^stop($|_)/.test(m.role), isPlatform = /^platform($|_)/.test(m.role);
    if (!isStopPos && !isPlatform) continue;
    const el = m.type === "node" ? nodes.get(m.ref) : m.type === "way" ? ways.get(m.ref) : undefined;
    if (!el) continue;
    const at = stopPoint(el);
    if (!at) continue;
    const rawName = rawStopName(el.tags) ?? (within(at) ? fallbackStopName(at, spec.mode) : undefined);
    if (!rawName) continue;
    const cleaned = cleanStopName(rawName);
    if (!cleaned || /^spoor\s+\d|^\d+[ab]?$|\bplatform\b|番線/i.test(cleaned)) continue;
    const prev = current.at(-1);
    const prevSlug = prev ? slug(prev.name) : "";
    const curSlug = slug(cleaned);
    const prevBase = prev ? baseStopKey(prev.name) : "";
    const curBase = baseStopKey(cleaned);
    const sameAsPrev = !!prev && ((!!prevSlug && prevSlug === curSlug) || (!!prevBase && prevBase === curBase));
    if (!within(at)) {
      if (!sameAsPrev && farOutsideOutline(at, outline)) flush();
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

function nearestSubwayEntrance(stopAt: P, stopName: string): P | undefined {
  const key = slug(stopName);
  let bestNamed: { at: P; d: number } | undefined, bestAny: { at: P; d: number } | undefined;
  for (const ent of subwayEntrances) {
    const d = dist(stopAt, ent.at);
    if (d > 110) continue;
    if (!bestAny || d < bestAny.d) bestAny = { at: ent.at, d };
    if (key && slug(ent.name).includes(key) && (!bestNamed || d < bestNamed.d)) bestNamed = { at: ent.at, d };
  }
  return bestNamed?.at ?? bestAny?.at;
}
function bakeLine(spec: CityLineTimetable): BakedTransitLine | null {
  const candidates = relations.filter((r) => spec.osmRoutes.includes(r.tags?.["route"] ?? "") && r.tags?.["ref"] === spec.ref);
  const allowMixedLayers = !spec.underground && (spec.mode === "subway" || spec.mode === "train");
  const preferKey = spec.preferStop ? slug(spec.preferStop) : undefined;
  let best: { rel: RawElement; stops: RawStop[]; path: P[]; snappedStops: P[]; layers?: number[] | undefined; preferred: boolean } | undefined;
  for (const rel of candidates) {
    for (const run of extractStopRuns(rel, spec)) {
      const traced = traceRelationPath(rel, run, ways, projectLatLon, allowMixedLayers);
      for (const split of splitTracedRun(run, traced, spec, bakeCtx)) {
        const preferred = !!preferKey && split.stops.some((s) => slug(s.name).includes(preferKey));
        if (!best || (preferred && !best.preferred) || (preferred === best.preferred && split.stops.length > best.stops.length)) {
          best = { rel, ...split, preferred };
        }
      }
    }
  }
  void segmentAllowed;
  if (!best) {
    console.warn(`${id}: skipping ${spec.id} (ref=${spec.ref}): fewer than 2 stops inside extent`);
    return null;
  }
  const { path, snappedStops, layers } = best;
  const usedIds = new Set<string>();
  const stops: BakedTransitStop[] = best.stops.map((stop, i) => {
    let stopId = slug(stop.name) || `stop-${i + 1}`;
    if (usedIds.has(stopId)) stopId = `${stopId}-${i + 1}`;
    usedIds.add(stopId);
    const at = quant(snappedStops[i] ?? stop.at);
    const entrance = spec.underground && spec.mode === "subway" ? nearestSubwayEntrance(snappedStops[i] ?? stop.at, stop.name) : undefined;
    return { id: stopId, name: stop.name, at, ...(entrance ? { entrance: quant(entrance) } : {}) };
  });
  const encodedPath: number[] = [];
  encodeRun(path.map(quant), encodedPath);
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

const bakedLines = timetables.map(bakeLine).filter((line): line is BakedTransitLine => line !== null);
const entrances = extractStationEntrances(nodes, bakedLines, outline, projectLatLon, quant);
const output: CityTransitFile = {
  version: CITY_TRANSIT_VERSION,
  attribution: MAP_ATTRIBUTION,
  city: id,
  unit: CITY_UNIT,
  origin: [city.map.origin[0], city.map.origin[1]],
  lines: bakedLines,
  ...(entrances.length ? { entrances } : {}),
};

const json = JSON.stringify(output, null, 2) + "\n";
await writeFile(new URL("transit.json", folder), json);

// Sync the lightweight line metadata (without stops or polylines; those live in transit.json) into
// city.json's `transport.lines` while preserving the file's existing formatting and compact arrays.
const cityJsonUrl = new URL("city.json", folder);
const cityRawText = await readFile(cityJsonUrl, "utf8");
const cityRaw = JSON.parse(cityRawText) as Record<string, unknown>;
const transportRaw = (cityRaw["transport"] ?? {}) as Record<string, unknown>;
const syncedLines = bakedLines.map((line) => ({
  id: line.id,
  name: line.name,
  ref: line.ref,
  mode: line.mode,
  colour: line.colour,
  ...(line.operator ? { operator: line.operator } : {}),
  headway: line.headway,
  dwellSeconds: line.dwellSeconds,
  hours: line.hours,
  speedKmh: line.speedKmh,
  vehicleModel: line.vehicleModel,
  capacity: line.capacity,
  ...(line.underground ? { underground: true } : {}),
}));
transportRaw["lines"] = syncedLines;
cityRaw["transport"] = transportRaw;
parseCityDefinition(cityRaw, id);
const linesBlock = JSON.stringify(syncedLines, null, 2)
  .split("\n")
  .map((l, i) => (i === 0 ? l : `    ${l}`))
  .join("\n");
const updatedCityText = /"lines": \[[\s\S]*?\n {4}\]/.test(cityRawText)
  ? cityRawText.replace(/"lines": \[[\s\S]*?\n {4}\]/, `"lines": ${linesBlock}`)
  : cityRawText.replace(/("transport": \{[\s\S]*?)\n {2}\}/, `$1,\n    "lines": ${linesBlock}\n  }`);
parseCityDefinition(JSON.parse(updatedCityText), id);
await writeFile(cityJsonUrl, updatedCityText);

console.log(`${id}: baked ${bakedLines.length} lines, ${entrances.length} entrances (${(json.length / 1024).toFixed(1)} KB)`);
for (const line of bakedLines) {
  const tag = line.underground ? "underground" : line.layers ? `mixed[${Math.min(...line.layers)}..${Math.max(...line.layers)}]` : "surface";
  console.log(`  ${line.id.padEnd(10)} ${line.mode.padEnd(7)} ${line.colour} ${tag.padEnd(12)} stops=${line.stops.length} (${line.stops.map((s) => s.name).join(" -> ")})`);
}
