// Pure geometry, OSM way-layer tracing and subway entrance matching helpers for scripts/city-transit-bake.ts.
import { pointInPolygon, type P } from "./city-map-geometry.ts";

export interface StationEntranceOut {
  id: string;
  name: string;
  mode: "subway" | "train";
  at: [number, number];
  label?: string | undefined;
}

export interface EntranceLineInput {
  id: string;
  mode: string;
  underground?: boolean | undefined;
  stops: readonly { id: string; name: string; at: readonly number[] }[];
  path: readonly number[];
  layers?: readonly number[] | undefined;
}

export interface LatLon { lat: number; lon: number }
export interface RawMember { type: "node" | "way" | "relation"; ref: number; role: string }
export interface RawElement {
  type: "node" | "way" | "relation";
  id: number;
  lat?: number;
  lon?: number;
  center?: LatLon;
  geometry?: LatLon[];
  members?: RawMember[];
  tags?: Record<string, string>;
}
export interface RawStop { name: string; at: P; isStopPos: boolean }

export const dist = (a: readonly [number, number], b: readonly [number, number]): number =>
  Math.hypot(a[0] - b[0], a[1] - b[1]);

export const slug = (text: string): string => text
  .normalize("NFD")
  .replace(/[\u0300-\u036f]/g, "")
  .replace(/ß/g, "ss")
  .toLowerCase()
  .replace(/[^a-z0-9]+/g, "-")
  .replace(/^-|-$/g, "");

export const baseStopKey = (name: string): string =>
  slug(name.replace(/^(s\+u|s|u)\s+/i, "").replace(/\/.*$/, ""));

export function cleanStopName(rawName: string): string {
  return rawName
    .replace(/^Amsterdam,\s*/i, "")
    .replace(/^Berlin\s+/i, "")
    .replace(/\bstr\./gi, "straße")
    .replace(/\s*\(tief\)$/i, "")
    .replace(/\s*\(Invalidenstraße\)$/i, "")
    .replace(/\s*\(RER\)$/i, "")
    .replace(/\/(Memhardstraße|Gontardstraße|Dircksenstraße|Grunerstraße|Washingtonplatz)$/i, "")
    .replace(/\s*[\u2013\u2014]\s*/g, " - ")
    .replace(/^Paris Austerlitz$/i, "Gare d'Austerlitz")
    .replace(/\u200B/g, "")
    .replace(/\s{2,}/g, " ")
    .trim();
}

export function projectOnSeg(p: P, a: P, b: P): { at: P; t: number; d: number } {
  const dx = b[0] - a[0], dz = b[1] - a[1], l2 = dx * dx + dz * dz;
  const t = l2 > 0 ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dz) / l2)) : 0;
  const at: P = [a[0] + dx * t, a[1] + dz * t];
  return { at, t, d: dist(p, at) };
}

export function simplify(points: readonly P[], tol: number): P[] {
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

export function wayLayer(tags?: Record<string, string>): number {
  if (!tags) return 0;
  const tunnel = tags["tunnel"];
  if (tunnel && tunnel !== "no") return -1;
  const layer = Number(tags["layer"] ?? "0");
  const bridge = tags["bridge"];
  if (bridge && bridge !== "no") return Number.isFinite(layer) && layer > 0 ? Math.round(layer) : 1;
  if (Number.isFinite(layer) && layer < 0) return -1;
  if (Number.isFinite(layer) && layer > 0) return Math.round(layer);
  return 0;
}

/** Traces shortest paths between consecutive stops over the relation's OSM ways, preserving OSM bridge/tunnel layer tags. */
export function traceRelationPath(
  rel: RawElement,
  stops: readonly RawStop[],
  ways: ReadonlyMap<number, RawElement>,
  projectLatLon: (lat: number, lon: number) => P,
  preserveMixedLayers = false,
): { path: P[]; layers: number[]; snappedStops: P[]; segments: P[][]; segmentLayers: number[][] } {
  const wayPolys: { pts: P[]; layer: number }[] = [];
  for (const m of rel.members ?? []) {
    if (m.type !== "way" || /platform/.test(m.role)) continue;
    const w = ways.get(m.ref);
    if (!w?.geometry || w.geometry.length < 2) continue;
    wayPolys.push({ pts: w.geometry.map((g) => projectLatLon(g.lat, g.lon)), layer: wayLayer(w.tags) });
  }
  if (!wayPolys.length) {
    const pts = stops.map((s) => s.at);
    return {
      path: pts,
      layers: pts.map(() => 0),
      snappedStops: pts,
      segments: pts.slice(0, -1).map((p, i) => [p, pts[i + 1]!]),
      segmentLayers: pts.slice(0, -1).map(() => [0, 0]),
    };
  }

  const verts: P[] = [];
  const adj: Map<number, { d: number; layer: number }>[] = [];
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
  const link = (a: number, b: number, layer: number): void => {
    if (a === b) return;
    const d = dist(verts[a]!, verts[b]!);
    const prev = adj[a]!.get(b);
    if (!prev || d < prev.d) {
      adj[a]!.set(b, { d, layer });
      adj[b]!.set(a, { d, layer });
    }
  };

  const segPins = new Map<string, { t: number; at: P }[]>();
  const snappedStops: P[] = [];
  for (const stop of stops) {
    let best: { w: number; s: number; t: number; at: P; d: number } | undefined;
    for (let w = 0; w < wayPolys.length; w++) {
      const pts = wayPolys[w]!.pts;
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
    const { pts, layer } = wayPolys[w]!;
    let prev = addVert(pts[0]!);
    for (let s = 0; s + 1 < pts.length; s++) {
      const pins = (segPins.get(`${w}/${s}`) ?? []).sort((a, b) => a.t - b.t);
      for (const pin of pins) {
        const v = addVert(pin.at);
        link(prev, v, layer);
        prev = v;
      }
      const next = addVert(pts[s + 1]!);
      link(prev, next, layer);
      prev = next;
    }
  }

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
      for (const [v, edge] of adj[u]!) {
        const nd = curD + edge.d;
        if (nd < d[v]!) {
          d[v] = nd;
          prev[v] = u;
          heap.push([nd, v]);
        }
      }
    }
    return null;
  };

  const segs: (number[] | null)[] = [];
  let hasUndergroundEdge = false, hasSurfaceEdge = false;
  for (let i = 0; i + 1 < stopVerts.length; i++) {
    const seg = shortest(stopVerts[i]!, stopVerts[i + 1]!);
    segs.push(seg);
    if (seg && seg.length >= 2) {
      for (let k = 0; k + 1 < seg.length; k++) {
        const layer = adj[seg[k]!]?.get(seg[k + 1]!)?.layer ?? 0;
        if (layer < 0) hasUndergroundEdge = true;
        else hasSurfaceEdge = true;
      }
    }
  }
  const splitByLayer = preserveMixedLayers && hasUndergroundEdge && hasSurfaceEdge;

  const fullPath: P[] = [];
  const fullLayers: number[] = [];
  const segments: P[][] = [];
  const segmentLayers: number[][] = [];
  for (let i = 0; i + 1 < stopVerts.length; i++) {
    const seg = segs[i] ?? null;
    if (!seg || seg.length < 2) {
      const fallback = [snappedStops[i]!, snappedStops[i + 1]!];
      segments.push(fallback);
      segmentLayers.push([0, 0]);
      if (!fullPath.length) { fullPath.push(fallback[0]!); fullLayers.push(0); }
      fullPath.push(fallback[1]!);
      fullLayers.push(0);
      continue;
    }
    if (!splitByLayer) {
      const layer = adj[seg[0]!]?.get(seg[1]!)?.layer ?? 0;
      const simp = simplify(seg.map((idx) => verts[idx]!), 0.25);
      segments.push(simp);
      segmentLayers.push(simp.map(() => layer));
      for (let j = 0; j < simp.length; j++) {
        if (fullPath.length && j === 0) continue;
        fullPath.push(simp[j]!);
        fullLayers.push(layer);
      }
      continue;
    }
    // Split mixed underground/surface traces into uniform-layer runs so Douglas-Peucker keeps portal transitions intact.
    const segPts: P[] = [];
    const segLay: number[] = [];
    let runStart = 0;
    while (runStart + 1 < seg.length) {
      const layer = adj[seg[runStart]!]?.get(seg[runStart + 1]!)?.layer ?? 0;
      let runEnd = runStart + 1;
      while (runEnd + 1 < seg.length && (adj[seg[runEnd]!]?.get(seg[runEnd + 1]!)?.layer ?? 0) === layer) {
        runEnd++;
      }
      const subPts = seg.slice(runStart, runEnd + 1).map((idx) => verts[idx]!);
      const simp = simplify(subPts, 0.25);
      for (let j = 0; j < simp.length; j++) {
        if (segPts.length && j === 0) continue;
        segPts.push(simp[j]!);
        segLay.push(layer);
      }
      for (let j = 0; j < simp.length; j++) {
        if (fullPath.length && j === 0) continue;
        fullPath.push(simp[j]!);
        fullLayers.push(layer);
      }
      runStart = runEnd;
    }
    segments.push(segPts);
    segmentLayers.push(segLay);
  }
  return {
    path: fullPath.length >= 2 ? fullPath : snappedStops,
    layers: fullLayers.length >= 2 ? fullLayers : snappedStops.map(() => 0),
    snappedStops,
    segments,
    segmentLayers,
  };
}

/** Matches real OSM `railway=subway_entrance` nodes inside the city outline to underground transit station hubs. */
export function extractStationEntrances(
  nodes: ReadonlyMap<number, RawElement>,
  lines: readonly EntranceLineInput[],
  outline: readonly P[],
  projectLatLon: (lat: number, lon: number) => P,
  quant: (p: P) => [number, number],
): StationEntranceOut[] {
  const osmEntrances: { at: P; label?: string }[] = [];
  for (const el of nodes.values()) {
    if (el.tags?.["railway"] !== "subway_entrance" || el.lat === undefined || el.lon === undefined) continue;
    const at = projectLatLon(el.lat, el.lon);
    if (!pointInPolygon(at, outline)) continue;
    const rawLabel = el.tags["name"] ?? el.tags["ref"];
    const label = rawLabel ? cleanStopName(rawLabel) : undefined;
    osmEntrances.push({ at, ...(label ? { label } : {}) });
  }
  if (!osmEntrances.length) return [];

  // Group underground stops into station hubs (same base name within 110 units).
  interface HubSeed { key: string; name: string; mode: "subway" | "train"; sumX: number; sumZ: number; count: number; lines: Set<string> }
  const hubs: HubSeed[] = [];
  for (const line of lines) {
    if (line.mode !== "subway" && line.mode !== "train") continue;
    for (let si = 0; si < line.stops.length; si++) {
      const stop = line.stops[si]!;
      const isUndergroundStop = Boolean(line.underground) || (line.layers ? stopLayerAt(line, stop.at) < 0 : false);
      if (!isUndergroundStop) continue;
      const key = baseStopKey(stop.name) || stop.id;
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

  const out: StationEntranceOut[] = [];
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

function stopLayerAt(line: EntranceLineInput, at: readonly number[]): number {
  if (!line.layers?.length) return line.underground ? -1 : 0;
  // Decode delta-coded path pairs to find nearest vertex's layer.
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
