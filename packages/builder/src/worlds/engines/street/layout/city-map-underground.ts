// Generic underground rapid-transit station visit builder.
// Turns any BakedUndergroundStation in transit.json into a standard MapVisit ({ building: StreetBuilding, shell: CitySolids })
// so it opens, orbits, steps through levels and closes through the exact same cutaway system as buildings.
import { CITY_UNIT } from "@noopolis/model";
import type { PlaceFrame, UndergroundCutSpec } from "../../../shared/layout/place-frame.ts";
import { cityTransit } from "./city-transit-data.ts";
import type { DecodedUndergroundStation } from "./city-transit-format.ts";
import { platformRailY } from "./city-transit-underground-track.ts";
import type { CityMap } from "./city-map-data.ts";
import { GROUND_Y, RESIDENT_SCALE, WALK_Y } from "./city-map-levels.ts";
import type { StreetBuilding, StreetRoom } from "./street-scene.ts";
import type { CitySolids } from "../../../shared/layout/city-solids.ts";
import type { Point2 } from "./street-path-types.ts";
import { buildUndergroundFixtures, stationMezzanineBox, UNDERGROUND_PLATFORM_RISE } from "./underground-station-fixtures.ts";
import { buildUndergroundShell } from "./underground-station-shell.ts";

export const UNDERGROUND_PREFIX = "underground/";

export const undergroundStationId = (stationId: string): string => UNDERGROUND_PREFIX + stationId;

export function parseUndergroundStationId(id: string | null | undefined): string | undefined {
  if (!id?.startsWith(UNDERGROUND_PREFIX)) return undefined;
  return id.slice(UNDERGROUND_PREFIX.length) || undefined;
}

const metres = (m: number): number => m / CITY_UNIT;

/** Returns all baked underground stations for `cityId`, or an empty list. */
export function undergroundStationsOf(cityId: string): readonly DecodedUndergroundStation[] {
  return cityTransit(cityId)?.stations ?? [];
}

/** Finds the baked underground station for a given city by station id, hub id or nearby entrance point. */
export function findUndergroundStation(
  cityId: string,
  query: { stationId?: string; hubId?: string; near?: Point2 },
): DecodedUndergroundStation | undefined {
  const stations = undergroundStationsOf(cityId);
  if (!stations.length) return undefined;
  if (query.stationId) {
    const slug = parseUndergroundStationId(query.stationId) ?? query.stationId;
    const hit = stations.find((s) => s.id === slug);
    if (hit) return hit;
  }
  if (query.hubId) {
    const hit = stations.find((s) => s.hubId === query.hubId);
    if (hit) return hit;
  }
  if (query.near) {
    const [x, z] = query.near;
    let best: DecodedUndergroundStation | undefined, bestD = 12;
    for (const s of stations) {
      for (const ent of s.entrances) {
        const d = Math.hypot(ent.at[0] - x, ent.at[1] - z);
        if (d < bestD) { bestD = d; best = s; }
      }
      const dc = Math.hypot(s.center[0] - x, s.center[1] - z);
      if (dc < 16 && dc < bestD) { bestD = dc; best = s; }
    }
    return best;
  }
  return undefined;
}

/** Builds a standard MapVisit ({ building, shell }) for any baked underground station. */
export function buildUndergroundStationVisit(
  map: CityMap,
  station: DecodedUndergroundStation,
): { building: StreetBuilding; shell: CitySolids } {
  const id = undergroundStationId(station.id);
  const transit = cityTransit(map.city);
  const linePointsById = new Map<string, readonly Point2[]>(
    (transit?.lines ?? []).map((l) => [l.id, l.points]),
  );

  const [cx, cz] = station.center;
  const cos = Math.cos(station.yaw), sin = Math.sin(station.yaw);
  const localRing: Point2[] = station.footprint.map(([x, z]) => {
    const dx = x - cx, dz = z - cz;
    return [cos * dx + sin * dz, -sin * dx + cos * dz];
  });
  let minU = Infinity, maxU = -Infinity, minV = Infinity, maxV = -Infinity;
  for (const [u, v] of localRing) {
    if (u < minU) minU = u; if (u > maxU) maxU = u;
    if (v < minV) minV = v; if (v > maxV) maxV = v;
  }

  const levels = [
    ...station.levels.map((l) => GROUND_Y - metres(l.depthMetres)),
    GROUND_Y,
  ];
  const ceilings = station.levels.map((l) => GROUND_Y - metres(l.ceilingMetres));
  const levelNames = station.levels.map((l) => l.name);
  const depthUnits = metres(station.depthMetres);
  const bottomY = GROUND_Y - depthUnits;

  const underground: UndergroundCutSpec = {
    stationId: station.id,
    hubId: station.hubId,
    lineIds: [...new Set(station.platforms.map((p) => p.lineId))],
    depth: depthUnits,
    surfaceY: GROUND_Y,
    platforms: station.platforms.map((p) => {
      const railY = platformRailY(p.depthMetres);
      return {
        id: p.id,
        lineId: p.lineId,
        depthMetres: p.depthMetres,
        center: p.center,
        yaw: p.yaw,
        length: metres(p.lengthMetres),
        width: metres(p.widthMetres),
        surfaceY: railY + UNDERGROUND_PLATFORM_RISE,
        railY,
      };
    }),
    mezzanineY: GROUND_Y - metres(station.mezzanineDepthMetres) + 0.04,
    mezzanineBox: stationMezzanineBox(station),
    entrances: station.entrances.map((e) => e.at),
  };

  const fixtures = buildUndergroundFixtures(station, linePointsById);
  const frame: PlaceFrame = {
    x: cx,
    z: cz,
    yaw: station.yaw,
    rings: [localRing],
    levels,
    ceilings,
    customLevels: true,
    levelNames,
    underground,
    layout: {
      scale: RESIDENT_SCALE,
      room: [4, 4],
      rows: 1,
      hall: [minV * 0.4, maxV * 0.4],
      hallRun: [minU * 0.9, maxU * 0.9],
      stairX: 0,
    },
    fixtures,
  };

  const floors: StreetRoom[][] = station.levels.map(() => []);
  const firstEnt = station.entrances[0]?.at ?? station.center;
  const lineRefs = [...new Set(station.platforms.map((p) => p.lineRef))].join(", ");
  const shell = buildUndergroundShell(station, id);

  const building: StreetBuilding = {
    id,
    name: station.name,
    kind: "office",
    use: "station",
    members: [],
    plan: { floors },
    frame,
    district: "",
    x: cx,
    z: cz,
    side: 1,
    childSkin: null,
    shell: {
      width: maxU - minU,
      depth: maxV - minV,
      base: bottomY,
      height: Math.max(1, GROUND_Y - bottomY),
      first: 0,
      end: 0,
    },
    entrance: [firstEnt[0], WALK_Y, firstEnt[1]],
    anchor: [cx, GROUND_Y + 0.4, cz],
    unitSites: [],
    visit: `Underground station (${lineRefs})`,
  };
  return { building, shell };
}
