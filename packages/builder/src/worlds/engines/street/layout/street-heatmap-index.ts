// Pure geometry spatial index of transit lines, stops, and activity places for street heatmap layers.
import type { Point3 } from "./street-path-types.ts";
import type { StreetBuilding, StreetScene } from "./street-scene.ts";

export type ActivityCategory = "home" | "work" | "square" | "venue";

export interface IndexedTransitLine {
  readonly id: string;
  readonly label: string;
  readonly mode: string;
  readonly capacity: number;
  readonly underground: boolean;
  readonly polylines: readonly (readonly Point3[])[];
}

export interface IndexedTransitStop {
  readonly id: string;
  readonly label: string;
  readonly at: Point3;
  readonly modes: readonly string[];
  readonly lineIds: readonly string[];
  readonly hub: boolean;
}

export interface IndexedActivityPlace {
  readonly id: string;
  readonly label: string;
  readonly at: Point3;
  readonly category: ActivityCategory;
  readonly baseMembers: number;
  readonly radius: number;
}

export interface HeatmapSceneIndex {
  readonly transitLines: readonly IndexedTransitLine[];
  readonly transitLineById: ReadonlyMap<string, number>;
  readonly transitStops: readonly IndexedTransitStop[];
  readonly stopByKey: ReadonlyMap<string, number>;
  readonly places: readonly IndexedActivityPlace[];
  readonly placeById: ReadonlyMap<string, number>;
}

const STOP_MERGE_DIST = 6;

export const isTransitMode = (mode: unknown): boolean => {
  if (typeof mode !== "string") return false;
  const m = mode.toLowerCase();
  return m === "tram" || m === "bus" || m === "train" || m === "subway" || m === "metro" || m === "rail" || m === "ferry";
};

function classifyPlace(b: StreetBuilding): ActivityCategory {
  const kind = (b.kind || "").toLowerCase();
  const use = (b.use || "").toLowerCase();
  if (kind === "house" || kind === "apartments" || use === "home" || use === "apartments" || use === "residential") return "home";
  if (kind === "workplace" || kind === "office" || use === "work" || use === "office") return "work";
  if (kind === "park" || kind === "square" || kind === "plaza" || use === "park" || use === "square") return "square";
  return "venue";
}

function legsToPolylines(legs: readonly { readonly from: Point3; readonly to: Point3 }[]): Point3[][] {
  const lines: Point3[][] = [];
  let current: Point3[] = [];
  for (const leg of legs) {
    const prev = current[current.length - 1];
    if (!prev || Math.hypot(prev[0] - leg.from[0], prev[2] - leg.from[2]) > 2.5) {
      if (current.length >= 2) lines.push(current);
      current = [leg.from, leg.to];
    } else if (Math.hypot(prev[0] - leg.to[0], prev[2] - leg.to[2]) > 0.2) {
      current.push(leg.to);
    }
  }
  if (current.length >= 2) lines.push(current);
  return lines;
}

function buildingCenter(b: StreetBuilding): Point3 {
  if (b.stay) return b.stay;
  if (b.anchor) return b.anchor;
  if (b.entrance) return b.entrance;
  return [b.x, b.shell.base, b.z];
}

/** Builds a lightweight spatial index of transit lines, stops, and activity places once per street scene. */
export function createHeatmapSceneIndex(city: Pick<StreetScene, "buildings" | "places" | "districts" | "transit" | "streetRouter">): HeatmapSceneIndex {
  const transitLines: IndexedTransitLine[] = [];
  const transitLineById = new Map<string, number>();

  const addLine = (id: string, mode: string, polylines: Point3[][]): void => {
    if (!polylines.length || transitLineById.has(id)) return;
    const meta = city.transit?.lines?.get(id);
    transitLineById.set(id, transitLines.length);
    transitLines.push({
      id,
      label: meta?.ref || meta?.name || id,
      mode: meta?.mode || mode,
      capacity: Math.max(18, meta?.capacity ?? (mode === "train" || mode === "subway" ? 120 : 48)),
      underground: Boolean(meta?.underground || mode === "subway"),
      polylines,
    });
  };

  for (const svc of city.streetRouter?.services ?? []) {
    if (!isTransitMode(svc.mode)) continue;
    addLine(svc.id, svc.mode, legsToPolylines(svc.path.legs));
  }
  if (city.transit?.stopPoses) {
    for (const [serviceId, stops] of city.transit.stopPoses) {
      if (transitLineById.has(serviceId)) continue;
      const pts = [...stops.values()];
      if (pts.length >= 2) {
        const meta = city.transit.lines?.get(serviceId);
        addLine(serviceId, meta?.mode || "subway", [pts]);
      }
    }
  }

  interface MutableStop {
    id: string;
    label: string;
    at: Point3;
    modes: Set<string>;
    lineIds: Set<string>;
    hub: boolean;
  }
  const mergedStops: MutableStop[] = [];
  const stopByKey = new Map<string, number>();

  const registerStop = (key: string, label: string, at: Point3, mode: string, lineId: string, hub: boolean): void => {
    let found = -1;
    for (let i = 0; i < mergedStops.length; i++) {
      const s = mergedStops[i]!;
      if (Math.hypot(s.at[0] - at[0], s.at[2] - at[2]) <= STOP_MERGE_DIST) { found = i; break; }
    }
    if (found < 0) {
      found = mergedStops.length;
      mergedStops.push({ id: key, label, at, modes: new Set([mode]), lineIds: new Set(lineId ? [lineId] : []), hub });
    } else {
      const s = mergedStops[found]!;
      s.modes.add(mode);
      if (lineId) s.lineIds.add(lineId);
      if (hub) s.hub = true;
    }
    stopByKey.set(key, found);
    if (lineId) stopByKey.set(`${lineId}:${key}`, found);
  };

  for (const station of city.transit?.stations.values() ?? []) {
    registerStop(station.id, station.name, station.at, station.mode, station.line, station.terminal);
    if (station.stop) {
      const idx = stopByKey.get(station.id);
      if (idx !== undefined) {
        stopByKey.set(station.stop, idx);
        if (station.line) stopByKey.set(`${station.line}:${station.stop}`, idx);
      }
    }
  }
  if (city.transit?.stopPoses) {
    for (const [serviceId, stops] of city.transit.stopPoses) {
      const mode = city.transit.lines?.get(serviceId)?.mode || "transit";
      const names = city.transit.names.get(serviceId);
      for (const [stopId, at] of stops) registerStop(stopId, names?.get(stopId) || stopId, at, mode, serviceId, false);
    }
  }
  if (city.transit?.hubs) {
    for (const [hubId, hub] of city.transit.hubs) registerStop(hubId, hub.name, hub.at, "subway", "", true);
  }

  const transitStops: IndexedTransitStop[] = mergedStops.map((s) => ({
    id: s.id,
    label: s.label,
    at: s.at,
    modes: [...s.modes],
    lineIds: [...s.lineIds],
    hub: s.hub || s.lineIds.size >= 2,
  }));

  const places: IndexedActivityPlace[] = [];
  const placeById = new Map<string, number>();

  for (const building of city.buildings.values()) {
    const idx = places.length;
    const category = classifyPlace(building);
    const span = Math.max(building.shell.width, building.shell.depth, 6);
    const radius = category === "square" ? Math.max(14, Math.min(28, span * 0.55)) : Math.max(8, Math.min(20, span * 0.45));
    places.push({ id: building.id, label: building.name, at: buildingCenter(building), category, baseMembers: building.members.length, radius });
    placeById.set(building.id, idx);
    for (const unit of building.unitSites) placeById.set(unit.id, idx);
  }
  for (const [siteId, site] of city.places) {
    if (!placeById.has(siteId)) {
      const bIdx = placeById.get(site.building.id);
      if (bIdx !== undefined) placeById.set(siteId, bIdx);
    }
  }
  for (const [districtId, district] of city.districts) {
    if (placeById.has(districtId)) continue;
    const [l, r, n, f] = district.bounds;
    const idx = places.length;
    places.push({ id: districtId, label: district.name, at: [(l + r) * 0.5, 0, (n + f) * 0.5], category: "square", baseMembers: 0, radius: 22 });
    placeById.set(districtId, idx);
  }

  return { transitLines, transitLineById, transitStops, stopByKey, places, placeById };
}
