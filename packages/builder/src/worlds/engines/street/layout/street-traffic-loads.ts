// Pure geometry corridor index and per-street people/vehicle load aggregator for the Traffic Heatmap layer.
// Reads Simfile `flows.byLink` / `flows.byCorridor` when present, and falls back to live walker and vehicle poses.
import type { FlowSample, LiveCrowdSample } from "../../../contract/live-flows.ts";
import type { Point3, RoadSection, StreetNetwork } from "./street-path-types.ts";

export interface TrafficCorridor {
  readonly id: string;
  readonly label: string;
  readonly kind: "road" | "walkway" | "track";
  readonly polylines: readonly (readonly Point3[])[];
  readonly midpoint: Point3;
  readonly capacity: number;
  readonly length: number;
  readonly isTransitTrack: boolean;
}

export interface TrafficCorridorLoad {
  readonly corridor: TrafficCorridor;
  readonly people: number;
  readonly vehicles: number;
  readonly peopleRatio: number;
  readonly vehicleRatio: number;
  readonly transitActive: boolean;
  readonly delayed: number;
}

export interface TrafficHotspot {
  readonly id: string;
  readonly label: string;
  readonly at: Point3;
  readonly loadPct: number;
  readonly people: number;
  readonly vehicles: number;
  readonly delayed: number;
}

export interface TrafficLoadSnapshot {
  readonly corridors: readonly TrafficCorridorLoad[];
  readonly hotspots: readonly TrafficHotspot[];
  readonly totalPeople: number;
  readonly totalVehicles: number;
  readonly transitVehicles: number;
  readonly source: "flows" | "live";
}

export interface TrafficWalkerSample {
  readonly at?: readonly number[] | undefined;
  readonly mode?: string | undefined;
  readonly navigation?: unknown;
  readonly footFlow?: string | undefined;
}

export interface TrafficVehicleSample {
  readonly at?: readonly number[] | undefined;
  readonly mode?: unknown;
  readonly service?: unknown;
  readonly parked?: unknown;
  readonly waiting?: unknown;
  readonly navigation?: unknown;
  readonly underground?: unknown;
  readonly passengers?: readonly unknown[] | undefined;
  readonly stop?: unknown;
  readonly nextStop?: unknown;
}

export interface TrafficCorridorIndex {
  readonly corridors: readonly TrafficCorridor[];
  readonly byId: ReadonlyMap<string, number>;
  readonly grid: ReadonlyMap<string, readonly number[]>;
  readonly cellSize: number;
}

const CELL_SIZE = 24;
const SAMPLE_STEP = 12;
const HOTSPOT_MIN_DIST = 36;
const MAX_HOTSPOTS = 3;

const cellKey = (cx: number, cz: number): string => `${cx},${cz}`;

function polylineLength(pts: readonly Point3[]): number {
  let sum = 0;
  for (let i = 1; i < pts.length; i++) sum += Math.hypot(pts[i]![0] - pts[i - 1]![0], pts[i]![2] - pts[i - 1]![2]);
  return sum;
}

function polylineMidpoint(pts: readonly Point3[]): Point3 {
  if (pts.length <= 1) return pts[0] ?? [0, 0, 0];
  const half = polylineLength(pts) * 0.5;
  let seen = 0;
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1]!, b = pts[i]!, seg = Math.hypot(b[0] - a[0], b[2] - a[2]);
    if (seen + seg >= half && seg > 1e-6) {
      const t = (half - seen) / seg;
      return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
    }
    seen += seg;
  }
  return pts[Math.floor(pts.length / 2)]!;
}

function cleanStreetLabel(raw: string): string {
  return raw.replace(/\s*·\s*(?:sidewalk|pavement|footway|footpath|alley|walkway)\b/gi, "").trim() || raw;
}

const isGenericLabel = (label: string): boolean => /^(?:footpath|footway|sidewalk|pavement|walkway|alley|street corridor|transit corridor)$/i.test(label.trim());

function addSection(list: TrafficCorridor[], byId: Map<string, number>, section: RoadSection, kind: "road" | "walkway"): void {
  if (section.points.length < 2 || byId.has(section.id)) return;
  const length = polylineLength(section.points);
  if (length < 1) return;
  const lanes = section.lanes ?? Math.max(1, Math.round(section.halfWidth));
  const cap = kind === "walkway" ? Math.max(26, length * 0.95) : Math.max(14, lanes * Math.max(6, length / 4.5));
  byId.set(section.id, list.length);
  list.push({
    id: section.id, label: cleanStreetLabel(section.label || section.id), kind, polylines: [section.points],
    midpoint: polylineMidpoint(section.points), capacity: cap, length, isTransitTrack: false,
  });
}

function addGraphEdges(
  list: TrafficCorridor[],
  byId: Map<string, number>,
  edges: readonly { from: Point3; to: Point3; length: number; section?: string | undefined; surface: string }[],
  kind: "road" | "walkway" | "track",
  prefix: string,
): void {
  const grouped = new Map<string, Point3[][]>();
  for (const edge of edges) {
    if (edge.length < 0.8) continue;
    const midX = Math.round(((edge.from[0] + edge.to[0]) * 0.5) / 36);
    const midZ = Math.round(((edge.from[2] + edge.to[2]) * 0.5) / 36);
    const key = edge.section || `${prefix}:${midX},${midZ}`;
    if (byId.has(key)) continue;
    let lines = grouped.get(key);
    if (!lines) { lines = []; grouped.set(key, lines); }
    lines.push([edge.from, edge.to]);
  }
  for (const [id, polylines] of grouped) {
    let totalLen = 0;
    for (const line of polylines) totalLen += polylineLength(line);
    if (totalLen < 2) continue;
    const first = polylines[Math.floor(polylines.length / 2)] ?? polylines[0]!;
    const idx = list.length;
    const cleanLabel = id.startsWith(prefix + ":")
      ? (kind === "track" ? "Transit corridor" : kind === "walkway" ? "Walkway" : "Street corridor")
      : id.replace(/^(?:road|walk|track)\//, "").replaceAll("-", " ");
    list.push({
      id, label: cleanLabel, kind, polylines, midpoint: polylineMidpoint(first),
      capacity: Math.max(10, totalLen / 4.5), length: totalLen, isTransitTrack: kind === "track",
    });
    byId.set(id, idx);
  }
}

/** Builds an O(1) spatial hash over the street network's roads, walkways, and transit tracks once per scene. */
export function createTrafficCorridorIndex(network: StreetNetwork | undefined): TrafficCorridorIndex {
  const corridors: TrafficCorridor[] = [];
  const byId = new Map<string, number>();
  if (network) {
    for (const road of network.roads) addSection(corridors, byId, road, "road");
    for (const walk of network.walkways) addSection(corridors, byId, walk, "walkway");
    addGraphEdges(corridors, byId, network.track.edges, "track", "track");
    addGraphEdges(corridors, byId, network.road.edges, "road", "road-edge");
    addGraphEdges(corridors, byId, network.walk.edges, "walkway", "walk-edge");
  }
  const mutableGrid = new Map<string, number[]>();
  const stamp = (x: number, z: number, idx: number): void => {
    const cx = Math.floor(x / CELL_SIZE), cz = Math.floor(z / CELL_SIZE);
    for (let dx = -1; dx <= 1; dx++) {
      for (let dz = -1; dz <= 1; dz++) {
        const key = cellKey(cx + dx, cz + dz);
        let bucket = mutableGrid.get(key);
        if (!bucket) { bucket = []; mutableGrid.set(key, bucket); }
        if (bucket[bucket.length - 1] !== idx) bucket.push(idx);
      }
    }
  };
  for (let i = 0; i < corridors.length; i++) {
    const c = corridors[i]!;
    for (const line of c.polylines) {
      for (let j = 0; j < line.length; j++) {
        const a = line[j]!;
        stamp(a[0], a[2], i);
        if (j + 1 < line.length) {
          const b = line[j + 1]!;
          const dist = Math.hypot(b[0] - a[0], b[2] - a[2]);
          const steps = Math.min(24, Math.floor(dist / SAMPLE_STEP));
          for (let s = 1; s < steps; s++) {
            const t = s / steps;
            stamp(a[0] + (b[0] - a[0]) * t, a[2] + (b[2] - a[2]) * t, i);
          }
        }
      }
    }
  }
  return { corridors, byId, grid: mutableGrid, cellSize: CELL_SIZE };
}

function pointToSegmentDistSq(px: number, pz: number, a: Point3, b: Point3): number {
  const dx = b[0] - a[0], dz = b[2] - a[2];
  const lenSq = dx * dx + dz * dz;
  if (lenSq < 1e-6) return (px - a[0]) * (px - a[0]) + (pz - a[2]) * (pz - a[2]);
  const t = Math.max(0, Math.min(1, ((px - a[0]) * dx + (pz - a[2]) * dz) / lenSq));
  const cx = a[0] + t * dx, cz = a[2] + t * dz;
  return (px - cx) * (px - cx) + (pz - cz) * (pz - cz);
}

function nearestCorridorIndex(
  index: TrafficCorridorIndex,
  x: number,
  z: number,
  preferKind?: "road" | "walkway" | "track",
): number {
  const bucket = index.grid.get(cellKey(Math.floor(x / index.cellSize), Math.floor(z / index.cellSize)));
  if (!bucket?.length) return -1;
  let best = -1;
  let bestScore = Infinity;
  for (const idx of bucket) {
    const c = index.corridors[idx]!;
    let minSq = Infinity;
    for (const line of c.polylines) {
      for (let i = 1; i < line.length; i++) {
        const dSq = pointToSegmentDistSq(x, z, line[i - 1]!, line[i]!);
        if (dSq < minSq) minSq = dSq;
      }
    }
    const penalty = preferKind && c.kind !== preferKind ? 1.8 : 1.0;
    const score = minSq * penalty;
    if (score < bestScore) {
      bestScore = score;
      best = idx;
    }
  }
  return bestScore <= 22 * 22 ? best : -1;
}

function isVehicleProfile(key: string): boolean {
  const k = key.toLowerCase();
  return k.includes("car") || k.includes("drive") || k.includes("tram") || k.includes("bus")
    || k.includes("train") || k.includes("subway") || k.includes("ferry") || k.includes("rail")
    || k.includes("transit") || k.includes("service") || k.includes("vehicle") || k.includes("tug") || k.includes("van");
}

function isTransitProfile(key: string): boolean {
  const k = key.toLowerCase();
  return k.includes("tram") || k.includes("bus") || k.includes("train") || k.includes("subway")
    || k.includes("ferry") || k.includes("rail") || k.includes("transit") || k.includes("service");
}

function matchCorridorId(index: TrafficCorridorIndex, corridorId: string): number {
  const direct = index.byId.get(corridorId);
  if (direct !== undefined) return direct;
  const stripped = corridorId.replace(/^(?:walk|road|track)\//, "");
  return index.byId.get(stripped) ?? index.byId.get("road/" + stripped) ?? index.byId.get("walk/" + stripped) ?? -1;
}

export interface TrafficSmoothState {
  people: Float32Array;
  vehicles: Float32Array;
  initialized: boolean;
}

export function createTrafficSmoothState(corridorCount: number): TrafficSmoothState {
  return { people: new Float32Array(corridorCount), vehicles: new Float32Array(corridorCount), initialized: false };
}

export function aggregateTrafficLoads(
  index: TrafficCorridorIndex,
  input: {
    flows?: FlowSample | undefined;
    crowd?: LiveCrowdSample | undefined;
    walkers: readonly TrafficWalkerSample[];
    vehicles: readonly TrafficVehicleSample[];
  },
  smooth?: TrafficSmoothState,
): TrafficLoadSnapshot {
  const n = index.corridors.length;
  const rawPeople = new Float32Array(n);
  const rawVehicles = new Float32Array(n);
  const capacities = new Float32Array(n);
  const delayed = new Uint16Array(n);
  const transitActive = new Uint8Array(n);
  for (let i = 0; i < n; i++) capacities[i] = index.corridors[i]!.capacity;

  const flowCapacities = new Float32Array(n);
  const hasFlowCapacity = new Uint8Array(n);
  let usedFlows = false;
  let flowPeopleTotal = 0;
  let totalPeople = 0;
  let totalVehicles = 0;
  let transitVehicles = 0;

  if (input.flows?.byLink && Object.keys(input.flows.byLink).length > 0) {
    for (const entry of Object.values(input.flows.byLink)) {
      const idx = matchCorridorId(index, entry.corridor);
      if (idx < 0) continue;
      usedFlows = true;
      flowCapacities[idx] = (flowCapacities[idx] ?? 0) + Math.max(4, entry.capacity);
      hasFlowCapacity[idx] = 1;
      for (const [profile, count] of Object.entries(entry.byProfile)) {
        if (isVehicleProfile(profile)) {
          rawVehicles[idx] = (rawVehicles[idx] ?? 0) + count;
          if (isTransitProfile(profile)) transitActive[idx] = 1;
        } else {
          rawPeople[idx] = (rawPeople[idx] ?? 0) + count;
          flowPeopleTotal += count;
        }
      }
    }
    for (let i = 0; usedFlows && i < n; i++) if (hasFlowCapacity[i]) capacities[i] = flowCapacities[i]!;
  }

  let mappedWalkers = 0;
  if (!usedFlows) {
    for (const w of input.walkers) {
      if (!w.at || w.at.length < 3) continue;
      const isVeh = w.mode === "drive" || w.mode === "car";
      const idx = nearestCorridorIndex(index, w.at[0] ?? 0, w.at[2] ?? 0, isVeh ? "road" : "walkway");
      if (idx < 0) continue;
      if (isVeh) rawVehicles[idx] = (rawVehicles[idx] ?? 0) + 1;
      else { rawPeople[idx] = (rawPeople[idx] ?? 0) + 1; mappedWalkers++; }
      if (w.footFlow === "waiting" || w.navigation === "blocked" || w.navigation === "crowded" || w.navigation === "waiting") {
        delayed[idx] = (delayed[idx] ?? 0) + 1;
      }
    }
  }

  for (const v of input.vehicles) {
    if (v.parked || v.underground || !v.at || v.at.length < 3) continue;
    totalVehicles++;
    const isTransit = typeof v.service === "string" && v.service.length > 0;
    if (isTransit) transitVehicles++;
    if (usedFlows) continue;
    const prefer = v.mode === "tram" || v.mode === "train" ? "track" : "road";
    const idx = nearestCorridorIndex(index, v.at[0] ?? 0, v.at[2] ?? 0, prefer);
    if (idx < 0) continue;
    rawVehicles[idx] = (rawVehicles[idx] ?? 0) + (isTransit ? 2.5 : 1);
    if (isTransit) transitActive[idx] = 1;
    if (v.waiting || v.navigation === "blocked") delayed[idx] = (delayed[idx] ?? 0) + 1;
  }

  const crowdMoving = input.crowd?.travelling ?? 0;
  totalPeople = Math.max(input.walkers.length, crowdMoving, flowPeopleTotal);
  if (!usedFlows && mappedWalkers > 0 && crowdMoving > mappedWalkers) {
    const scale = Math.min(5, crowdMoving / mappedWalkers);
    for (let i = 0; i < n; i++) rawPeople[i] = (rawPeople[i] ?? 0) * scale;
  }

  const alpha = smooth && smooth.initialized ? 0.35 : 1.0;
  const corridors: TrafficCorridorLoad[] = [];
  const hotspotCandidates: TrafficHotspot[] = [];

  for (let i = 0; i < n; i++) {
    let p = rawPeople[i] ?? 0;
    let v = rawVehicles[i] ?? 0;
    if (smooth && smooth.people.length === n) {
      p = smooth.people[i]! + (p - smooth.people[i]!) * alpha;
      v = smooth.vehicles[i]! + (v - smooth.vehicles[i]!) * alpha;
      if (p < 0.05) p = 0;
      if (v < 0.05) v = 0;
      smooth.people[i] = p;
      smooth.vehicles[i] = v;
    }
    if (p <= 0 && v <= 0 && !transitActive[i]) continue;
    const cap = Math.max(6, capacities[i] ?? 12);
    const peopleRatio = Math.min(1.4, p / cap);
    const vehicleRatio = Math.min(1.4, v / Math.max(3, cap * 0.35));
    const c = index.corridors[i]!;
    corridors.push({
      corridor: c, people: Math.round(p), vehicles: Math.round(v), peopleRatio, vehicleRatio,
      transitActive: transitActive[i] === 1 || (c.isTransitTrack && v > 0), delayed: delayed[i] ?? 0,
    });
    const peakRatio = Math.max(peopleRatio, vehicleRatio);
    if (peakRatio >= 0.42 || (delayed[i] ?? 0) >= 1) {
      hotspotCandidates.push({
        id: c.id, label: c.label, at: c.midpoint, loadPct: Math.min(100, Math.round(peakRatio * 100)),
        people: Math.round(p), vehicles: Math.round(v), delayed: delayed[i] ?? 0,
      });
    }
  }
  if (smooth) smooth.initialized = true;

  const scoreHotspot = (h: TrafficHotspot): number => h.delayed * 30 + h.loadPct + (isGenericLabel(h.label) ? -45 : 0);
  hotspotCandidates.sort((a, b) => scoreHotspot(b) - scoreHotspot(a));
  const hotspots: TrafficHotspot[] = [];
  for (const cand of hotspotCandidates) {
    if (hotspots.length >= MAX_HOTSPOTS) break;
    const tooClose = hotspots.some((h) => Math.hypot(h.at[0] - cand.at[0], h.at[2] - cand.at[2]) < HOTSPOT_MIN_DIST);
    if (!tooClose) hotspots.push(cand);
  }

  return { corridors, hotspots, totalPeople: Math.round(totalPeople), totalVehicles, transitVehicles, source: usedFlows ? "flows" : "live" };
}
