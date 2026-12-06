// Bakes OpenStreetMap route relations downloaded in .local/osm/<id>/transit.json (scripts/city-transit-fetch.ts)
// into packages/registry/cities/<id>/transit.json. Every rule is general: clipped to map.json's outline, stops
// ordered along the real relation, track/road polylines stitched and simplified on the relation's own OSM ways.
//   node --conditions=noopolis-source packages/builder/scripts/city-transit-bake.ts <id>
import { readFile, writeFile } from "node:fs/promises";
import { cityProjection, parseCityDefinition } from "@noopolis/model";
import { decodeRuns, RAIL_KINDS, type CityMapFile } from "../src/worlds/engines/street/layout/city-map-format.ts";
import { lineIndex } from "../src/worlds/engines/street/layout/city-map-plane.ts";
import {
  CITY_TRANSIT_VERSION, CITY_UNIT, MAP_ATTRIBUTION, MAP_QUANTUM, encodeRun,
  type BakedTransitLine, type BakedTransitStop, type CityTransitFile,
} from "../src/worlds/engines/street/layout/city-transit-format.ts";
import { pointInPolygon, type P } from "./city-map-geometry.ts";
import { CITY_TIMETABLES, type CityLineTimetable } from "./city-transit-timetables.ts";

interface LatLon { lat: number; lon: number }
interface RawMember { type: "node" | "way" | "relation"; ref: number; role: string }
interface RawElement {
  type: "node" | "way" | "relation"; id: number; lat?: number; lon?: number;
  center?: LatLon; geometry?: LatLon[]; members?: RawMember[]; tags?: Record<string, string>;
}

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
const railIdx = lineIndex(railRuns.filter((_, i) => RAIL_KINDS[mapFile.rails.kind[i]!] === "rail"));
const tramIdx = lineIndex(railRuns.filter((_, i) => RAIL_KINDS[mapFile.rails.kind[i]!] === "tram"));
const wayIdx = lineIndex(decodeRuns(mapFile.ways.points));

const raw = JSON.parse(await readFile(new URL(`../../../.local/osm/${id}/transit.json`, import.meta.url), "utf8")) as { elements: RawElement[] };
const nodes = new Map<number, RawElement>();
const ways = new Map<number, RawElement>();
const relations: RawElement[] = [];
for (const el of raw.elements) {
  if (el.type === "node") nodes.set(el.id, el);
  else if (el.type === "way") ways.set(el.id, el);
  else if (el.type === "relation") relations.push(el);
}

const { project: projectLatLon } = cityProjection(city.map.origin);
const snap = (v: number): number => Math.round(v * MAP_QUANTUM) / MAP_QUANTUM;
const quant = (p: P): [number, number] => [snap(p[0]), snap(p[1])];
const dist = (a: readonly [number, number], b: readonly [number, number]): number => Math.hypot(a[0] - b[0], a[1] - b[1]);

const slug = (text: string): string => text
  .normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/ß/g, "ss").toLowerCase()
  .replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

function cleanStopName(rawName: string): string {
  return rawName
    .replace(/^Amsterdam,\s*/i, "")
    .replace(/^Berlin\s+/i, "")
    .replace(/\bstr\./gi, "straße")
    .replace(/\s*\(tief\)$/i, "")
    .replace(/\s*\(Invalidenstraße\)$/i, "")
    .replace(/\/(Memhardstraße|Gontardstraße|Dircksenstraße|Grunerstraße|Washingtonplatz)$/i, "")
    .replace(/\u200B/g, "")
    .trim();
}

const baseStopKey = (name: string): string =>
  slug(name.replace(/^(s\+u|s|u)\s+/i, "").replace(/\/.*$/, ""));

function stopPoint(el: RawElement): P | null {
  if (el.lat !== undefined && el.lon !== undefined) return projectLatLon(el.lat, el.lon);
  if (el.center) return projectLatLon(el.center.lat, el.center.lon);
  if (el.geometry?.length) {
    const mid = el.geometry[Math.floor(el.geometry.length / 2)]!;
    return projectLatLon(mid.lat, mid.lon);
  }
  return null;
}

interface RawStop { name: string; at: P; isStopPos: boolean }

function stopAllowed(at: P, spec: CityLineTimetable): boolean {
  if (!within(at)) return false;
  if (spec.underground) return true;
  if (spec.mode === "train") return !!railIdx.near(at, 3);
  if (spec.mode === "tram") return !!tramIdx.near(at, 3);
  return spec.mode === "bus" ? !!wayIdx.near(at, 5) : true;
}

function segmentAllowed(pts: readonly P[], spec: CityLineTimetable): boolean {
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1]!, b = pts[i]!, mid: P = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    if (!within(mid)) return false;
    if (!spec.underground && spec.mode === "train" && !railIdx.near(mid, 3)) return false;
    if (!spec.underground && spec.mode === "tram" && !tramIdx.near(mid, 3)) return false;
  }
  return true;
}

// Extracts contiguous in-extent stop runs so a line leaving and re-entering the map never stitches across void.
function extractStopRuns(rel: RawElement, spec: CityLineTimetable): RawStop[][] {
  const runs: RawStop[][] = [];
  let current: RawStop[] = [];
  const flush = (): void => { if (current.length >= 2) runs.push(current); current = []; };
  for (const m of rel.members ?? []) {
    const isStopPos = /^stop($|_)/.test(m.role), isPlatform = /^platform($|_)/.test(m.role);
    if (!isStopPos && !isPlatform) continue;
    const el = m.type === "node" ? nodes.get(m.ref) : m.type === "way" ? ways.get(m.ref) : undefined;
    const name = el?.tags?.["name"];
    if (!el || !name) continue;
    const at = stopPoint(el);
    if (!at || !stopAllowed(at, spec)) { flush(); continue; }
    const cleaned = cleanStopName(name);
    if (!cleaned || /^spoor\s+\d|^\d+[ab]?$/i.test(cleaned)) continue;
    const prev = current.at(-1);
    if (prev && (slug(prev.name) === slug(cleaned) || baseStopKey(prev.name) === baseStopKey(cleaned) || dist(prev.at, at) < 12)) {
      if (isStopPos && !prev.isStopPos) current[current.length - 1] = { name: cleaned, at, isStopPos };
      continue;
    }
    current.push({ name: cleaned, at, isStopPos });
  }
  flush();
  return runs;
}

// Project a point onto a segment [a, b].
function projectOnSeg(p: P, a: P, b: P): { at: P; t: number; d: number } {
  const dx = b[0] - a[0], dz = b[1] - a[1], l2 = dx * dx + dz * dz;
  const t = l2 > 0 ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dz) / l2)) : 0;
  const at: P = [a[0] + dx * t, a[1] + dz * t];
  return { at, t, d: dist(p, at) };
}

// Douglas-Peucker polyline simplification keeping endpoints.
function simplify(points: readonly P[], tol: number): P[] {
  if (points.length <= 2) return [...points];
  const first = points[0]!, last = points.at(-1)!;
  let maxD = 0, idx = 0;
  for (let i = 1; i + 1 < points.length; i++) {
    const d = projectOnSeg(points[i]!, first, last).d;
    if (d > maxD) { maxD = d; idx = i; }
  }
  if (maxD > tol) {
    const left = simplify(points.slice(0, idx + 1), tol);
    const right = simplify(points.slice(idx), tol);
    return [...left.slice(0, -1), ...right];
  }
  return [first, last];
}

// Build an undirected graph over the relation's OSM ways, snap stops onto it, and trace shortest paths between consecutive stops.
function traceRelationPath(
  rel: RawElement,
  stops: readonly RawStop[],
): { path: P[]; snappedStops: P[]; segments: P[][] } {
  const wayPolys: P[][] = [];
  for (const m of rel.members ?? []) {
    if (m.type !== "way" || /platform/.test(m.role)) continue;
    const w = ways.get(m.ref);
    if (!w?.geometry || w.geometry.length < 2) continue;
    wayPolys.push(w.geometry.map((g) => projectLatLon(g.lat, g.lon)));
  }
  if (!wayPolys.length) {
    const pts = stops.map((s) => s.at);
    return { path: pts, snappedStops: pts, segments: pts.slice(0, -1).map((p, i) => [p, pts[i + 1]!]) };
  }

  // Build spatial vertex merge (merge vertices within 0.6 units = ~1.4m so adjacent OSM ways join cleanly).
  const verts: P[] = [];
  const adj: Map<number, number>[] = [];
  const cellKey = (x: number, z: number) => `${Math.round(x * 1.5)},${Math.round(z * 1.5)}`;
  const grid = new Map<string, number[]>();
  const addVert = (p: P): number => {
    const cx = Math.round(p[0] * 1.5), cz = Math.round(p[1] * 1.5);
    for (let dx = -1; dx <= 1; dx++) {
      for (let dz = -1; dz <= 1; dz++) {
        for (const i of grid.get(`${cx + dx},${cz + dz}`) ?? []) {
          if (dist(verts[i]!, p) < 0.6) return i;
        }
      }
    }
    const idx = verts.length;
    verts.push(p);
    adj.push(new Map());
    const key = cellKey(p[0], p[1]);
    const list = grid.get(key);
    if (list) list.push(idx); else grid.set(key, [idx]);
    return idx;
  };
  const link = (a: number, b: number): void => {
    if (a === b) return;
    const d = dist(verts[a]!, verts[b]!);
    const prev = adj[a]!.get(b);
    if (prev === undefined || d < prev) {
      adj[a]!.set(b, d);
      adj[b]!.set(a, d);
    }
  };

  // Insert stops into the nearest way segment so stop points become exact graph vertices.
  const segPins = new Map<string, { t: number; at: P }[]>();
  const snappedStops: P[] = [];
  for (const stop of stops) {
    let best: { w: number; s: number; t: number; at: P; d: number } | undefined;
    for (let w = 0; w < wayPolys.length; w++) {
      const pts = wayPolys[w]!;
      for (let s = 0; s + 1 < pts.length; s++) {
        const hit = projectOnSeg(stop.at, pts[s]!, pts[s + 1]!);
        if (!best || hit.d < best.d) best = { w, s, t: hit.t, at: hit.at, d: hit.d };
      }
    }
    if (best && best.d < 15) {
      const k = `${best.w}/${best.s}`;
      const list = segPins.get(k) ?? [];
      list.push({ t: best.t, at: best.at });
      segPins.set(k, list);
      snappedStops.push(best.at);
    } else {
      snappedStops.push(stop.at);
    }
  }

  for (let w = 0; w < wayPolys.length; w++) {
    const pts = wayPolys[w]!;
    let prev = addVert(pts[0]!);
    for (let s = 0; s + 1 < pts.length; s++) {
      const pins = (segPins.get(`${w}/${s}`) ?? []).sort((a, b) => a.t - b.t);
      for (const pin of pins) {
        const v = addVert(pin.at);
        link(prev, v);
        prev = v;
      }
      const next = addVert(pts[s + 1]!);
      link(prev, next);
      prev = next;
    }
  }

  // Bridge small gaps (< 12 units = ~29 m) between disconnected way components if OSM omitted a short link.
  const stopVerts = snappedStops.map((p) => addVert(p));
  const shortest = (from: number, to: number): number[] | null => {
    const n = verts.length;
    const d = new Float64Array(n).fill(Infinity);
    const prev = new Int32Array(n).fill(-1);
    const done = new Uint8Array(n);
    d[from] = 0;
    const heap: [number, number][] = [[0, from]];
    while (heap.length) {
      heap.sort((a, b) => a[0] - b[0]);
      const [curD, u] = heap.shift()!;
      if (done[u]) continue;
      done[u] = 1;
      if (u === to) {
        const out: number[] = [];
        for (let x = to; x !== -1; x = prev[x]!) out.push(x);
        return out.reverse();
      }
      for (const [v, w] of adj[u]!) {
        const nd = curD + w;
        if (nd < d[v]!) {
          d[v] = nd;
          prev[v] = u;
          heap.push([nd, v]);
        }
      }
    }
    return null;
  };

  const fullPath: P[] = [];
  const segments: P[][] = [];
  for (let i = 0; i + 1 < stopVerts.length; i++) {
    const a = stopVerts[i]!, b = stopVerts[i + 1]!;
    const seg = shortest(a, b);
    const rawPts = seg && seg.length >= 2 ? seg.map((idx) => verts[idx]!) : [snappedStops[i]!, snappedStops[i + 1]!];
    const simp = simplify(rawPts, 0.25);
    segments.push(simp);
    if (fullPath.length) fullPath.push(...simp.slice(1));
    else fullPath.push(...simp);
  }
  return { path: fullPath.length >= 2 ? fullPath : snappedStops, snappedStops, segments };
}

const stitchSegments = (segments: readonly (readonly P[])[]): P[] =>
  segments.reduce<P[]>((out, seg) => (out.push(...(out.length ? seg.slice(1) : seg)), out), []);

function bakeLine(spec: CityLineTimetable): BakedTransitLine | null {
  const candidates = relations.filter((r) => spec.osmRoutes.includes(r.tags?.["route"] ?? "") && r.tags?.["ref"] === spec.ref);
  let best: { rel: RawElement; stops: RawStop[]; path: P[]; snappedStops: P[] } | undefined;
  for (const rel of candidates) {
    for (const run of extractStopRuns(rel, spec)) {
      const traced = traceRelationPath(rel, run);
      let start = 0;
      for (let i = 0; i <= traced.segments.length; i++) {
        if (i < traced.segments.length && segmentAllowed(traced.segments[i]!, spec)) continue;
        const count = i - start + 1;
        if (count >= 2 && (!best || count > best.stops.length)) {
          const subSnapped = traced.snappedStops.slice(start, i + 1);
          const subPath = stitchSegments(traced.segments.slice(start, i));
          best = { rel, stops: run.slice(start, i + 1), snappedStops: subSnapped, path: subPath.length >= 2 ? subPath : subSnapped };
        }
        start = i + 1;
      }
    }
  }
  if (!best) {
    console.warn(`${id}: skipping ${spec.id} (ref=${spec.ref}): fewer than 2 stops inside extent`);
    return null;
  }
  const { path, snappedStops } = best;
  const usedIds = new Set<string>();
  const stops: BakedTransitStop[] = best.stops.map((stop, i) => {
    let stopId = slug(stop.name) || `stop-${i + 1}`;
    if (usedIds.has(stopId)) stopId = `${stopId}-${i + 1}`;
    usedIds.add(stopId);
    return { id: stopId, name: stop.name, at: quant(snappedStops[i] ?? stop.at) };
  });
  const encodedPath: number[] = [];
  encodeRun(path.map(quant), encodedPath);
  const osmColour = best.rel.tags?.["colour"];
  const colour = osmColour && /^#[0-9a-fA-F]{6}$/.test(osmColour) ? osmColour.toUpperCase() : spec.colour;
  return {
    id: spec.id, ref: spec.ref, name: spec.name, mode: spec.mode, colour, operator: spec.operator,
    ...(spec.underground ? { underground: true } : {}), stops, path: encodedPath,
    headway: spec.headway, dwellSeconds: spec.dwellSeconds, hours: spec.hours,
    speedKmh: spec.speedKmh, capacity: spec.capacity, vehicleModel: spec.vehicleModel,
  };
}

const bakedLines = timetables.map(bakeLine).filter((line): line is BakedTransitLine => line !== null);
const output: CityTransitFile = {
  version: CITY_TRANSIT_VERSION,
  attribution: MAP_ATTRIBUTION,
  city: id,
  unit: CITY_UNIT,
  origin: [city.map.origin[0], city.map.origin[1]],
  lines: bakedLines,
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

console.log(`${id}: baked ${bakedLines.length} lines (${(json.length / 1024).toFixed(1)} KB)`);
for (const line of bakedLines) {
  console.log(`  ${line.id.padEnd(10)} ${line.mode.padEnd(7)} ${line.colour} stops=${line.stops.length} (${line.stops.map((s) => s.name).join(" -> ")})`);
}
