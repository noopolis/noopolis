// Deterministic residential, workplace and transit-gateway places drawn from a real city's baked OSM map
// for statistical crowd cohorts, placed outside named characters' interiors so adaptive foot detail stays fast.
import type { MapArea, PlaceAffordance, PopulationPlace } from "@noopolis/model";
import { cityMapFor, croppedMapInfo } from "./city-map-crop.ts";
import { cityMapLoaded, type MapBuilding } from "./city-map-data.ts";
import { cityById } from "./city-registry.ts";

export interface BakedPopulationPlace extends PopulationPlace {
  label: string;
  at: readonly [number, number, number];
}

export interface DistrictBounds {
  bounds: readonly number[];
  name?: string | undefined;
}

const AVOID_RADIUS = 30;
const MAX_HOMES = 6;
const MAX_HOMES_PER_DISTRICT = 2;
const MAX_WORKS = 6;
const MAX_WORKS_PER_DISTRICT = 2;
const MAX_GATES = 3;

const HOME_AFFORDANCES: readonly PlaceAffordance[] = [
  { kind: "home", satisfies: ["home", "rest"] },
];

const GATE_AFFORDANCES: readonly PlaceAffordance[] = [
  { kind: "work", satisfies: ["work"] },
  { kind: "social", satisfies: ["social", "leisure"] },
];

const WORK_KINDS: readonly { use: string; kind: string; affordances: readonly PlaceAffordance[] }[] = [
  {
    use: "city-hall",
    kind: "city-hall",
    affordances: [
      { kind: "work", satisfies: ["work", "errands", "social"] },
      { kind: "school", satisfies: ["school", "teach"] },
    ],
  },
  {
    use: "market",
    kind: "market",
    affordances: [
      { kind: "work", satisfies: ["work"] },
      { kind: "shopping", satisfies: ["shopping", "store_goods", "eating"] },
    ],
  },
  {
    use: "bank",
    kind: "bank",
    affordances: [
      { kind: "work", satisfies: ["work", "errands"] },
    ],
  },
  {
    use: "cafe",
    kind: "cafe",
    affordances: [
      { kind: "work", satisfies: ["work"] },
      { kind: "eating", satisfies: ["eating", "social", "leisure"] },
    ],
  },
  {
    use: "workshop",
    kind: "workshop",
    affordances: [
      { kind: "work", satisfies: ["work", "errands"] },
      { kind: "shopping", satisfies: ["shopping"] },
    ],
  },
  {
    use: "museum",
    kind: "museum",
    affordances: [
      { kind: "work", satisfies: ["work"] },
      { kind: "leisure", satisfies: ["leisure", "social", "worship"] },
    ],
  },
  {
    use: "school",
    kind: "school",
    affordances: [
      { kind: "work", satisfies: ["work"] },
      { kind: "school", satisfies: ["school", "teach"] },
    ],
  },
  {
    use: "theater",
    kind: "theater",
    affordances: [
      { kind: "work", satisfies: ["work"] },
      { kind: "leisure", satisfies: ["leisure", "social", "rest"] },
    ],
  },
];

function dist2(ax: number, az: number, bx: number, bz: number): number {
  const dx = ax - bx;
  const dz = az - bz;
  return dx * dx + dz * dz;
}

function farEnough(x: number, z: number, points: readonly (readonly [number, number])[], radius: number): boolean {
  const r2 = radius * radius;
  for (const [px, pz] of points) {
    if (dist2(x, z, px, pz) < r2) return false;
  }
  return true;
}

function districtForPoint(
  x: number,
  z: number,
  districts: readonly [string, DistrictBounds][],
): string | undefined {
  let bestInside: string | undefined;
  let bestArea = Infinity;
  let nearest: string | undefined;
  let nearestD2 = Infinity;
  for (const [id, info] of districts) {
    const [l = 0, r = 0, n = 0, f = 0] = info.bounds;
    if (x >= l && x <= r && z >= n && z <= f) {
      const area = Math.abs((r - l) * (f - n));
      if (area < bestArea) {
        bestArea = area;
        bestInside = id;
      }
    }
    const d2 = dist2(x, z, (l + r) / 2, (n + f) / 2);
    if (d2 < nearestD2) {
      nearestD2 = d2;
      nearest = id;
    }
  }
  return bestInside ?? nearest;
}

function pickSpread<T>(
  candidates: readonly T[],
  coordsOf: (item: T) => readonly [number, number],
  limit: number,
  spacing: number,
  fallbackSpacing: number,
  avoid: readonly (readonly [number, number])[],
  taken: [number, number][],
): T[] {
  const chosen: T[] = [];
  const chosenSet = new Set<T>();
  for (const minGap of [spacing, fallbackSpacing]) {
    for (const item of candidates) {
      if (chosen.length >= limit) return chosen;
      if (chosenSet.has(item)) continue;
      const [x, z] = coordsOf(item);
      if (!farEnough(x, z, avoid, AVOID_RADIUS)) continue;
      if (!farEnough(x, z, taken, minGap)) continue;
      chosen.push(item);
      chosenSet.add(item);
      taken.push([x, z]);
    }
  }
  return chosen;
}

function nearestDist2(x: number, z: number, points: readonly (readonly [number, number])[]): number {
  if (!points.length) return 0;
  let best = Infinity;
  for (const [px, pz] of points) {
    const d = dist2(x, z, px, pz);
    if (d < best) best = d;
  }
  return best;
}

/**
 * Selects deterministic baked-map residential, workplace and transit-gateway places
 * across a real city's districts for population cohorts, preferring transit-served blocks.
 */
export function bakedPopulationPlaces(
  cityId: string | undefined,
  districtsMap: ReadonlyMap<string, DistrictBounds> | undefined,
  avoidPoints: readonly (readonly [number, number])[],
  transitPoints: readonly (readonly [number, number])[] = [],
  mapArea?: MapArea,
): BakedPopulationPlace[] {
  if (!cityId || !cityMapLoaded(cityId)) return [];
  const map = cityMapFor(cityId, mapArea);
  const compact = Boolean(croppedMapInfo(map));
  const spacingScale = compact ? 0.55 : 1;
  const districts = [...(districtsMap?.entries() ?? [])].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  const out: BakedPopulationPlace[] = [];
  const taken: [number, number][] = [];

  const homesByDistrict = new Map<string, MapBuilding[]>();
  const worksByDistrict = new Map<string, MapBuilding[]>();
  for (const b of map.buildings) {
    if (b.hidden || b.outline) continue;
    const isHome = b.use === "house" || b.use === "houseboat";
    const isWork = b.use === "shop" || b.use === "civic" || b.use === "works";
    if (!isHome && !isWork) continue;
    const district = districtForPoint(b.centre[0], b.centre[1], districts) ?? "centre";
    const target = isHome ? homesByDistrict : worksByDistrict;
    const list = target.get(district);
    if (list) list.push(b);
    else target.set(district, [b]);
  }

  const byTransit = (list: MapBuilding[]): MapBuilding[] => {
    if (!transitPoints.length) return list;
    return [...list].sort(
      (a, b) => nearestDist2(a.centre[0], a.centre[1], transitPoints) - nearestDist2(b.centre[0], b.centre[1], transitPoints) || a.index - b.index,
    );
  };

  const districtKeys = districts.length ? districts.map(([id]) => id) : ["centre"];
  const homeQuota = Math.max(1, Math.min(MAX_HOMES_PER_DISTRICT, Math.floor(MAX_HOMES / Math.max(1, districtKeys.length))));
  let homeCount = 0;
  for (const district of districtKeys) {
    const candidates = homesByDistrict.get(district) ?? [];
    const remaining = MAX_HOMES - homeCount;
    if (remaining <= 0) break;
    const picked = pickSpread(candidates, (b) => b.centre, Math.min(homeQuota, remaining), 55 * spacingScale, 28 * spacingScale, avoidPoints, taken);
    const labelBase = districtsMap?.get(district)?.name ?? district;
    picked.forEach((b, idx) => {
      homeCount += 1;
      out.push({
        id: `map-home-${district}-${idx + 1}`,
        label: b.name || `${labelBase} residences ${idx + 1}`,
        district,
        use: "house",
        kind: "house",
        isHome: true,
        capacity: Math.max(2, Math.round((b.top - b.base) / 3)),
        affordances: HOME_AFFORDANCES,
        at: [b.centre[0], 0, b.centre[1]],
      });
    });
  }

  let workCount = 0;
  const transitWorkDistrict = districtKeys[0];
  for (const district of districtKeys) {
    const raw = worksByDistrict.get(district) ?? [];
    const candidates = district === transitWorkDistrict ? byTransit(raw) : raw;
    const remaining = MAX_WORKS - workCount;
    if (remaining <= 0) break;
    const quota = Math.min(MAX_WORKS_PER_DISTRICT, Math.ceil(remaining / Math.max(1, districtKeys.length - districtKeys.indexOf(district))));
    const picked = pickSpread(candidates, (b) => b.centre, quota, 75 * spacingScale, 35 * spacingScale, avoidPoints, taken);
    const labelBase = districtsMap?.get(district)?.name ?? district;
    picked.forEach((b, idx) => {
      const profile = WORK_KINDS[workCount % WORK_KINDS.length] ?? WORK_KINDS[0];
      if (!profile) return;
      workCount += 1;
      out.push({
        id: `map-work-${district}-${idx + 1}`,
        label: b.name || `${labelBase} ${profile.kind} ${idx + 1}`,
        district,
        use: profile.use,
        kind: profile.kind,
        isHome: false,
        capacity: Math.max(4, Math.round((b.top - b.base) / 2.5)),
        affordances: profile.affordances,
        at: [b.centre[0], 0, b.centre[1]],
      });
    });
  }

  const stopOrder: Record<string, number> = { station: 0, metro: 1, tram: 2, bus: 3, ferry: 4 };
  const byTransitStop = [...map.stops].sort((a, b) =>
    nearestDist2(a.at[0], a.at[1], transitPoints) - nearestDist2(b.at[0], b.at[1], transitPoints)
    || (stopOrder[a.kind] ?? 9) - (stopOrder[b.kind] ?? 9),
  );
  const byKindStop = [...map.stops].sort((a, b) => (stopOrder[a.kind] ?? 9) - (stopOrder[b.kind] ?? 9));
  const pickedStops = [
    ...pickSpread(byTransitStop, (s) => s.at, transitPoints.length ? 1 : 0, 80 * spacingScale, 32 * spacingScale, avoidPoints, taken),
    ...pickSpread(byKindStop, (s) => s.at, MAX_GATES - (transitPoints.length ? 1 : 0), 140 * spacingScale, 50 * spacingScale, avoidPoints, taken),
  ];
  pickedStops.forEach((stop, idx) => {
    const district = districtForPoint(stop.at[0], stop.at[1], districts);
    out.push({
      id: `map-gate-${idx + 1}`,
      label: stop.name || `Transit gate ${idx + 1}`,
      district,
      use: "depot",
      kind: "depot",
      isHome: false,
      affordances: GATE_AFFORDANCES,
      at: [stop.at[0], map.groundOffset(stop.at[0], stop.at[1]), stop.at[1]],
    });
  });

  // Historical or transit-free cities without modern stops anchor visitors at city gates (e.g. Dipylon, Porta).
  if (!pickedStops.length) {
    const gateBuildings = map.buildings
      .filter((b) => !b.hidden && !b.outline && b.name && /\b(gate|porta)\b/i.test(b.name))
      .sort((a, b) => a.index - b.index)
      .slice(0, MAX_GATES);
    gateBuildings.forEach((b, idx) => {
      const district = districtForPoint(b.centre[0], b.centre[1], districts);
      out.push({
        id: `map-gate-${idx + 1}`,
        label: b.name || `City gate ${idx + 1}`,
        district,
        use: "depot",
        kind: "depot",
        isHome: false,
        affordances: GATE_AFFORDANCES,
        at: [b.centre[0], map.groundOffset(b.centre[0], b.centre[1]), b.centre[1]],
      });
    });
  }

  // The city's portals: real stops where people from beyond the map enter it, one place each, kind `portal-<id>`.
  for (const portal of cityById(cityId).definition.transport.portals ?? []) {
    const stop = map.stops.find((s) => s.name === portal.stop);
    if (!stop) continue;
    out.push({
      id: `map-portal-${portal.id}`,
      label: portal.name,
      district: districtForPoint(stop.at[0], stop.at[1], districts),
      use: "portal",
      kind: `portal-${portal.id}`,
      isHome: false,
      affordances: GATE_AFFORDANCES,
      at: [stop.at[0], map.groundOffset(stop.at[0], stop.at[1]), stop.at[1]],
    });
  }

  return out;
}

/** Explicitly selected addresses stay out of the statistical city-wide pool. */
export function populationAddresses(cityId: string | undefined, names: ReadonlySet<string>, area?: MapArea): BakedPopulationPlace[] {
  if (!cityId || !cityMapLoaded(cityId)) return [];
  const selected: BakedPopulationPlace[] = [];
  for (const id of names) {
    const index = /^osm-building-([0-9]+)$/.exec(id)?.[1];
    if (!index) continue;
    const full = cityMapFor(cityId), map = cityMapFor(cityId, area);
    const target = full.buildings[Number(index)];
    if (!target) throw Error("No mapped address for " + id);
    const site = full === map ? target : map.buildings.filter(b => b.use === target.use)
      .sort((a, b) => dist2(a.centre[0], a.centre[1], target.centre[0], target.centre[1]) - dist2(b.centre[0], b.centre[1], target.centre[0], target.centre[1]))[0];
    if (!site) throw Error("No eligible " + target.use + " for " + id);
    const [x, z] = site.centre;
    selected.push({ id, label: site.name ?? id, at: [x, map.groundOffset(x, z), z], use: site.use, kind: site.use,
      isHome: site.use === "house", affordances: site.use === "shop" ? [{ kind: "shopping", satisfies: ["shopping"] }] : [] });
  }
  return selected;
}
