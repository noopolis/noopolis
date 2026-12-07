// Pure load aggregators for the Transit and Activity heatmap layers.
// Reuses HeatmapSceneIndex, live frame crowd/flows, and TrafficLoadSnapshot.
import type { FlowSample, LiveCrowdSample } from "../../../contract/live-flows.ts";
import type { LiveAgent } from "../../../contract/live-frame.ts";
import {
  createHeatmapSceneIndex,
  isTransitMode,
  type ActivityCategory,
  type HeatmapSceneIndex,
  type IndexedActivityPlace,
  type IndexedTransitLine,
  type IndexedTransitStop,
} from "./street-heatmap-index.ts";
import type { Point3 } from "./street-path-types.ts";
import type {
  TrafficCorridorLoad,
  TrafficLoadSnapshot,
  TrafficVehicleSample,
  TrafficWalkerSample,
} from "./street-traffic-loads.ts";

export {
  createHeatmapSceneIndex,
  type ActivityCategory,
  type HeatmapSceneIndex,
  type IndexedActivityPlace,
  type IndexedTransitLine,
  type IndexedTransitStop,
};

export interface TransitLineLoad {
  readonly line: IndexedTransitLine;
  readonly riders: number;
  readonly vehicles: number;
  readonly loadRatio: number;
}

export interface TransitStopLoad {
  readonly stop: IndexedTransitStop;
  readonly load: number;
  readonly loadRatio: number;
}

export interface TransitLoadSnapshot {
  readonly lines: readonly TransitLineLoad[];
  readonly stops: readonly TransitStopLoad[];
  readonly corridors: readonly TrafficCorridorLoad[];
  readonly totalRiders: number;
  readonly activeVehicles: number;
  readonly activeLines: number;
  readonly activeStops: number;
}

export interface ActivityPointLoad {
  readonly id: string;
  readonly label: string;
  readonly at: Point3;
  readonly category: ActivityCategory;
  readonly count: number;
  readonly intensity: number;
  readonly radius: number;
}

export interface ActivityLoadSnapshot {
  readonly points: readonly ActivityPointLoad[];
  readonly totalPeople: number;
  readonly atHomes: number;
  readonly atWork: number;
  readonly atSquares: number;
  readonly atVenues: number;
}

const WALK_CELL_SIZE = 18;

function profileMatchesMode(profile: string, mode: string): boolean {
  const p = profile.toLowerCase(), m = mode.toLowerCase();
  if (p.includes(m)) return true;
  if (m === "subway" && (p.includes("metro") || p.includes("rail") || p.includes("transit"))) return true;
  if ((m === "tram" || m === "train") && (p.includes("rail") || p.includes("transit"))) return true;
  return p.includes("transit") || p.includes("service");
}

function categoryFromKey(key: string): ActivityCategory {
  const k = key.toLowerCase();
  if (k.includes("home") || k.includes("house") || k.includes("apart") || k.includes("resid")) return "home";
  if (k.includes("work") || k.includes("office") || k.includes("studio") || k.includes("bank") || k.includes("lab")) return "work";
  if (k.includes("park") || k.includes("square") || k.includes("plaza") || k.includes("plein") || k.includes("platz")) return "square";
  return "venue";
}

/** Aggregates per-line and per-stop transit rider load, including underground metro/subway vehicles and coarse jump flows. */
export function aggregateTransitLoads(
  scene: HeatmapSceneIndex,
  trafficLoad: TrafficLoadSnapshot | null,
  input: {
    agents?: readonly LiveAgent[] | undefined;
    flows?: FlowSample | undefined;
    vehicles: readonly TrafficVehicleSample[];
  },
): TransitLoadSnapshot {
  const lineCount = scene.transitLines.length;
  const stopCount = scene.transitStops.length;
  const lineRiders = new Float32Array(lineCount);
  const lineVehicles = new Float32Array(lineCount);
  const stopLoads = new Float32Array(stopCount);

  let totalRiders = 0;
  let activeVehicles = 0;

  for (const v of input.vehicles) {
    if (v.parked) continue;
    const service = typeof v.service === "string" && v.service ? v.service : "";
    if (!service && !isTransitMode(v.mode)) continue;
    activeVehicles++;
    const pax = v.passengers?.length ?? 0;
    totalRiders += pax;
    const lIdx = service ? scene.transitLineById.get(service) : undefined;
    if (lIdx !== undefined) {
      lineVehicles[lIdx] = (lineVehicles[lIdx] ?? 0) + 1;
      lineRiders[lIdx] = (lineRiders[lIdx] ?? 0) + pax;
    }
    const stopKey = typeof v.stop === "string" ? v.stop : typeof v.nextStop === "string" ? v.nextStop : "";
    const sIdx = (service && stopKey ? scene.stopByKey.get(`${service}:${stopKey}`) : undefined)
      ?? (stopKey ? scene.stopByKey.get(stopKey) : undefined);
    if (sIdx !== undefined) {
      stopLoads[sIdx] = (stopLoads[sIdx] ?? 0) + Math.max(1, pax * 0.65);
    } else if (v.at && v.at.length >= 3) {
      let best = -1, bestD = 16;
      for (let i = 0; i < stopCount; i++) {
        const st = scene.transitStops[i]!;
        const d = Math.hypot(st.at[0] - (v.at[0] ?? 0), st.at[2] - (v.at[2] ?? 0));
        if (d < bestD) { bestD = d; best = i; }
      }
      if (best >= 0) stopLoads[best] = (stopLoads[best] ?? 0) + Math.max(1, pax * 0.5);
    }
  }

  for (const agent of input.agents ?? []) {
    if (!agent.service && !isTransitMode(agent.mode)) continue;
    const service = agent.service ?? "";
    const lIdx = service ? scene.transitLineById.get(service) : undefined;
    if (lIdx !== undefined && agent.stage === "ride" && lineVehicles[lIdx] === 0) {
      lineRiders[lIdx] = (lineRiders[lIdx] ?? 0) + 1;
      totalRiders++;
    }
    if (agent.board) {
      const sIdx = (service ? scene.stopByKey.get(`${service}:${agent.board}`) : undefined)
        ?? scene.stopByKey.get(agent.board);
      if (sIdx !== undefined) stopLoads[sIdx] = (stopLoads[sIdx] ?? 0) + 1.5;
    }
  }

  if (input.flows?.byProfile && activeVehicles === 0) {
    for (const [profile, count] of Object.entries(input.flows.byProfile)) {
      if (count <= 0) continue;
      const matching: number[] = [];
      for (let i = 0; i < lineCount; i++) {
        if (profileMatchesMode(profile, scene.transitLines[i]!.mode)) matching.push(i);
      }
      if (!matching.length) continue;
      const share = count / matching.length;
      for (const idx of matching) lineRiders[idx] = (lineRiders[idx] ?? 0) + share;
      totalRiders += count;
    }
  }

  const lines: TransitLineLoad[] = [];
  let activeLines = 0;
  for (let i = 0; i < lineCount; i++) {
    const line = scene.transitLines[i]!;
    const riders = lineRiders[i] ?? 0;
    const vehicles = lineVehicles[i] ?? 0;
    if (riders > 0 || vehicles > 0) activeLines++;
    const loadRatio = Math.min(1.4, (riders + vehicles * 2.5) / Math.max(12, line.capacity * 0.45));
    lines.push({ line, riders: Math.round(riders), vehicles: Math.round(vehicles), loadRatio });
  }

  const stops: TransitStopLoad[] = [];
  let activeStops = 0;
  for (let i = 0; i < stopCount; i++) {
    const stop = scene.transitStops[i]!;
    let load = stopLoads[i] ?? 0;
    for (const lineId of stop.lineIds) {
      const lIdx = scene.transitLineById.get(lineId);
      if (lIdx !== undefined) load += (lineRiders[lIdx] ?? 0) * 0.12 + (lineVehicles[lIdx] ?? 0) * 0.4;
    }
    if (load > 0) activeStops++;
    const loadRatio = Math.min(1.4, load / (stop.hub ? 18 : 10));
    stops.push({ stop, load: Math.round(load), loadRatio });
  }

  const corridors = (trafficLoad?.corridors ?? []).filter((c) => c.transitActive || c.corridor.isTransitTrack);
  return { lines, stops, corridors, totalRiders: Math.round(totalRiders), activeVehicles, activeLines, activeStops };
}

/** Aggregates resident and crowd presence at homes, workplaces, squares, venues, busy streets, and active hubs. */
export function aggregateActivityLoads(
  scene: HeatmapSceneIndex,
  input: {
    crowd?: LiveCrowdSample | undefined;
    agents?: readonly LiveAgent[] | undefined;
    walkers: readonly TrafficWalkerSample[];
    trafficLoad?: TrafficLoadSnapshot | null | undefined;
  },
): ActivityLoadSnapshot {
  const n = scene.places.length;
  const counts = new Float32Array(n);
  let hasLiveCounts = false;
  const byCategory: Record<ActivityCategory, number[]> = { home: [], work: [], square: [], venue: [] };
  for (let i = 0; i < n; i++) byCategory[scene.places[i]!.category].push(i);

  if (input.crowd?.at) {
    for (const [placeId, count] of Object.entries(input.crowd.at)) {
      if (count <= 0) continue;
      const idx = scene.placeById.get(placeId);
      if (idx !== undefined) { counts[idx] = (counts[idx] ?? 0) + count; hasLiveCounts = true; continue; }
      const cat = categoryFromKey(placeId);
      const targets = byCategory[cat].length ? byCategory[cat] : byCategory.venue;
      if (!targets.length) continue;
      const share = count / targets.length;
      for (const tIdx of targets) counts[tIdx] = (counts[tIdx] ?? 0) + share;
      hasLiveCounts = true;
    }
  }

  for (const agent of input.agents ?? []) {
    if (agent.moving || agent.offstage || !agent.place) continue;
    const idx = scene.placeById.get(agent.place);
    if (idx === undefined) continue;
    counts[idx] = (counts[idx] ?? 0) + 1;
    hasLiveCounts = true;
  }

  const walkCells = new Map<string, { x: number; y: number; z: number; count: number; fieldOnly: boolean }>();
  const addWalkPoint = (x: number, y: number, z: number, weight: number, fieldOnly = false): void => {
    const key = `${Math.floor(x / WALK_CELL_SIZE)},${Math.floor(z / WALK_CELL_SIZE)}`;
    const cell = walkCells.get(key);
    if (cell) {
      const next = cell.count + weight;
      cell.x = (cell.x * cell.count + x * weight) / next;
      cell.y = (cell.y * cell.count + y * weight) / next;
      cell.z = (cell.z * cell.count + z * weight) / next;
      cell.count = next;
      if (!fieldOnly) cell.fieldOnly = false;
    } else {
      walkCells.set(key, { x, y, z, count: weight, fieldOnly });
    }
    if (!fieldOnly) hasLiveCounts = true;
  };

  for (const w of input.walkers) {
    if (!w.at || w.at.length < 3) continue;
    addWalkPoint(w.at[0] ?? 0, w.at[1] ?? 0, w.at[2] ?? 0, 1, false);
  }

  // Feed busy pedestrian corridors and major transit hubs into the visual density field
  // without double-counting them into the legend's headcount totals.
  for (const item of input.trafficLoad?.corridors ?? []) {
    if (item.people <= 0) continue;
    const weight = Math.max(2, item.people * 0.45);
    addWalkPoint(item.corridor.midpoint[0], item.corridor.midpoint[1], item.corridor.midpoint[2], weight, true);
    const poly = item.corridor.polylines[0];
    if (poly && poly.length >= 2) {
      const a = poly[0]!, b = poly[poly.length - 1]!;
      addWalkPoint(a[0], a[1], a[2], weight * 0.6, true);
      addWalkPoint(b[0], b[1], b[2], weight * 0.6, true);
    }
  }
  if (input.trafficLoad) {
    for (const stop of scene.transitStops) {
      if (!stop.hub) continue;
      addWalkPoint(stop.at[0], stop.at[1], stop.at[2], Math.max(4, stop.lineIds.length * 4), true);
    }
  }

  if (!hasLiveCounts) {
    for (let i = 0; i < n; i++) {
      const base = scene.places[i]!.baseMembers;
      if (base > 0) counts[i] = base;
    }
  }

  let peak = 1;
  for (let i = 0; i < n; i++) if ((counts[i] ?? 0) > peak) peak = counts[i]!;
  for (const cell of walkCells.values()) if (cell.count > peak) peak = cell.count;
  const norm = Math.max(4, peak);

  const points: ActivityPointLoad[] = [];
  let totalPeople = 0, atHomes = 0, atWork = 0, atSquares = 0, atVenues = 0;

  for (let i = 0; i < n; i++) {
    const count = Math.round(counts[i] ?? 0);
    if (count <= 0) continue;
    const place = scene.places[i]!;
    const intensity = Math.min(1, Math.pow(count / norm, 0.45));
    points.push({ id: place.id, label: place.label, at: place.at, category: place.category, count, intensity, radius: place.radius });
    totalPeople += count;
    if (place.category === "home") atHomes += count;
    else if (place.category === "work") atWork += count;
    else if (place.category === "square") atSquares += count;
    else atVenues += count;
  }

  for (const [key, cell] of walkCells) {
    const count = Math.round(cell.count);
    if (count <= 0) continue;
    const intensity = Math.min(1, Math.pow(cell.count / norm, 0.45));
    points.push({
      id: `walk:${key}`, label: "Street crowd",
      at: [cell.x, cell.y, cell.z],
      category: "square", count, intensity, radius: 18,
    });
    if (!cell.fieldOnly) {
      totalPeople += count;
      atSquares += count;
    }
  }

  return { points, totalPeople, atHomes, atWork, atSquares, atVenues };
}
