// City-specific departure board mount placements and route formatters for all
// Builder cities with trains or subways: Berlin, Amsterdam, Tokyo, Paris,
// New York, Buenos Aires, and extensible to Rome / future rail cities.
import type { Point2 } from "../../../shared/layout/index.ts";
import type { CityMap } from "../layout/city-map-data.ts";
import { CITY_UNIT } from "../layout/city-map-format.ts";
import { GROUND_Y, PLATFORM_OVER_TRACK, VIADUCT_TRACK_Y } from "../layout/city-map-levels.ts";
import { cityTransit } from "../layout/city-transit-data.ts";
import { cityRailElevation } from "../layout/city-transit-elevation.ts";
import type { DecodedTransitLine } from "../layout/city-transit-format.ts";
import { columns, isFriedrichstrasse, stationPoint, stationYaw } from "./berlin-friedrichstrasse.ts";
import { analyzePlatformHole, localHolePoint } from "./city-platform-openings.ts";
import {
  BERLIN_SBAHN_BOARD_THEME, cityDepartureTheme, type DepartureBoardTheme,
} from "./station-departure-themes.ts";
import type { PlatformDepartureSpec } from "../layout/station-departures.ts";

export interface DepartureBoardMount {
  readonly id: string;
  readonly spec: PlatformDepartureSpec;
  /** World-space center of the board housing. */
  readonly at: readonly [number, number, number];
  /** Heading in radians: local +X runs along board width, local +Z faces the primary viewer. */
  readonly heading: number;
  readonly widthMetres: number;
  readonly heightMetres: number;
  readonly depthMetres: number;
  readonly doubleSided?: boolean | undefined;
  readonly maxEntries?: number | undefined;
  /** Suspended from overhead rods/poles (platforms) or twin ground posts (street subway entrances). */
  readonly mountStyle?: "suspended" | "totem" | "poles" | undefined;
  /** Berlin DB single-train 3.6:1 LCD layout vs standard two-row list layout. */
  readonly layout?: "list" | "db-lcd" | undefined;
  /** Mounts a compact platform CCTV camera on top of the screen case. */
  readonly hasCamera?: boolean | undefined;
  readonly theme: DepartureBoardTheme;
}

const CITY_TERMINI: Readonly<Record<string, readonly [forward: string, reverse: string]>> = {
  // Berlin S-Bahn
  "line-s1": ["Oranienburg", "Wannsee"],
  "line-s3": ["Spandau", "Erkner"],
  "line-s5": ["Westkreuz", "Strausberg Nord"],
  "line-s7": ["Potsdam Hbf", "Ahrensfelde"],
  "line-s9": ["Spandau", "Flughafen BER"],
  // Amsterdam NS & Metro
  "line-ic-direct": ["Rotterdam C", "Amsterdam C"],
  "line-sprinter-zaandam": ["Zaandam", "Amsterdam C"],
  "line-ic-schiphol": ["Schiphol", "Amsterdam C"],
  "line-m52": ["Zuid", "Noord"],
  "line-m53": ["Gaasperplas", "Centraal"],
  "line-m54": ["Gein", "Centraal"],
  // Tokyo JR East
  "line-jr-jy": ["Shinagawa", "Ueno"],
  "line-jr-jk": ["Ofuna", "Omiya"],
  "line-jr-jc": ["Takao", "Tokyo"],
  "line-jr-jb": ["Mitaka", "Chiba"],
  // Paris RATP Metro & RER
  "line-m1": ["La Defense", "Vincennes"],
  "line-m4": ["Clignancourt", "Bagneux"],
  "line-m5": ["Pl. d'Italie", "Bobigny"],
  "line-m6": ["Etoile", "Nation"],
  "line-m14": ["Saint-Denis", "Orly"],
  "line-rer-a": ["St-Germain", "Marne"],
  "line-rer-b": ["Robinson", "CDG Airport"],
  "line-rer-c": ["Versailles", "Massy"],
  // New York MTA Subway
  "line-mta-1": ["South Ferry", "242 St"],
  "line-mta-a": ["Far Rockaway", "Inwood 207"],
  "line-mta-e": ["WTC", "Jamaica Ctr"],
  "line-mta-f": ["Coney Island", "Jamaica 179"],
  "line-mta-q": ["Coney Island", "96 St"],
  "line-mta-6": ["Brooklyn Br", "Pelham Bay"],
  "line-mta-7": ["Hudson Yards", "Flushing"],
  // Buenos Aires Subte
  "line-subte-a": ["San Pedrito", "Plaza de Mayo"],
};

const LINE_SHORT_CODE: Readonly<Record<string, string>> = {
  "line-ic-direct": "IC",
  "line-sprinter-zaandam": "SPR",
  "line-ic-schiphol": "IC",
  "line-jr-jy": "JY",
  "line-jr-jk": "JK",
  "line-jr-jc": "JC",
  "line-jr-jb": "JB",
  "line-mta-1": "1",
  "line-mta-a": "A",
  "line-mta-e": "E",
  "line-mta-f": "F",
  "line-mta-q": "Q",
  "line-mta-6": "6",
  "line-mta-7": "7",
  "line-subte-a": "A",
};

const BERLIN_VIA_STOPS: Readonly<Record<string, readonly [west: readonly [string, string], east: readonly [string, string]]>> = {
  "line-s3": [
    ["Berlin Hbf - Tiergarten - Zoologischer Garten -", "Charlottenburg - Westkreuz - Messe Sud"],
    ["Hackescher Markt - Alexanderplatz - Jannowitzbrucke -", "Ostbahnhof - Ostkreuz - Karlshorst - Kopenick"],
  ],
  "line-s5": [
    ["Berlin Hbf - Bellevue - Tiergarten -", "Zoologischer Garten - Savignyplatz - Charlottenburg"],
    ["Hackescher Markt - Alexanderplatz - Jannowitzbrucke -", "Ostbahnhof - Lichtenberg - Mahlsdorf - Hoppegarten"],
  ],
  "line-s7": [
    ["Berlin Hbf - Zoologischer Garten - Charlottenburg -", "Westkreuz - Grunewald - Wannsee - Babelsberg"],
    ["Hackescher Markt - Alexanderplatz - Jannowitzbrucke -", "Ostbahnhof - Lichtenberg - Springpfuhl - Marzahn"],
  ],
  "line-s9": [
    ["Berlin Hbf - Bellevue - Tiergarten -", "Zoologischer Garten - Charlottenburg - Olympiastadion"],
    ["Hackescher Markt - Alexanderplatz - Jannowitzbrucke -", "Ostbahnhof - Treptower Park - Schoneweide - Adlershof"],
  ],
};

function formatCityService(
  serviceId: string,
  stopId: string,
): { readonly line: string; readonly destination: string; readonly viaLines?: readonly [string, string] | undefined } {
  const reverse = stopId.endsWith("-r");
  const line = LINE_SHORT_CODE[serviceId]
    ?? serviceId.replace(/^line-/, "").replace(/^rer-/, "RER ").replace(/^metro-/, "M").toUpperCase();
  const termini = CITY_TERMINI[serviceId];
  const destination = termini ? termini[reverse ? 1 : 0] : (reverse ? "Outbound" : "Central");
  const via = BERLIN_VIA_STOPS[serviceId]?.[reverse ? 1 : 0];
  return via ? { line, destination, viaLines: via } : { line, destination };
}

function railTangentAt(map: CityMap, at: Point2): number {
  let bestDist = Infinity;
  let bestAngle = 0;
  for (const rail of map.rails) {
    if (rail.kind === "tram") continue;
    const pts = rail.points;
    for (let i = 0; i + 1 < pts.length; i++) {
      const a = pts[i]!, b = pts[i + 1]!;
      const mx = (a[0] + b[0]) / 2, mz = (a[1] + b[1]) / 2;
      const d = Math.hypot(mx - at[0], mz - at[1]);
      if (d < bestDist) {
        bestDist = d;
        bestAngle = Math.atan2(b[1] - a[1], b[0] - a[0]);
      }
    }
  }
  return bestDist < 40 ? bestAngle : 0;
}

/** Berlin Friedrichstraße live platform (Track 5 & Track 6) and stair-head departure board mounts. */
export function berlinFriedrichstrasseBoards(map?: CityMap): DepartureBoardMount[] {
  const heading = stationYaw + Math.PI / 2;
  const sBahnServices = ["line-s3", "line-s5", "line-s7", "line-s9"] as const;
  const mounts: DepartureBoardMount[] = [];

  for (const u of [-12, 37] as const) {
    const [north, divider] = columns(u);
    const centre = (north + divider) / 2;
    mounts.push(
      {
        id: `berlin-friedrichstrasse-gl5-${u}`,
        spec: {
          stationId: "berlin-friedrichstrasse",
          platformLabel: "Gl. 5",
          stopIds: ["friedrichstrasse"],
          services: sBahnServices,
          formatService: formatCityService,
        },
        at: stationPoint(u, centre + 1.12, 4.46),
        heading,
        widthMetres: 1.98,
        heightMetres: 0.55,
        depthMetres: 0.19,
        doubleSided: true,
        maxEntries: 1,
        mountStyle: "poles",
        layout: "db-lcd",
        hasCamera: true,
        theme: BERLIN_SBAHN_BOARD_THEME,
      },
      {
        id: `berlin-friedrichstrasse-gl6-${u}`,
        spec: {
          stationId: "berlin-friedrichstrasse",
          platformLabel: "Gl. 6",
          stopIds: ["friedrichstrasse-r"],
          services: sBahnServices,
          formatService: formatCityService,
        },
        at: stationPoint(u, centre - 1.12, 4.46),
        heading,
        widthMetres: 1.98,
        heightMetres: 0.55,
        depthMetres: 0.19,
        doubleSided: true,
        maxEntries: 1,
        mountStyle: "poles",
        layout: "db-lcd",
        hasCamera: true,
        theme: BERLIN_SBAHN_BOARD_THEME,
      },
    );
  }

  if (map) {
    const cover = map.cover.find((c) => isFriedrichstrasse(map.city, c));
    const platY = VIADUCT_TRACK_Y + PLATFORM_OVER_TRACK;
    if (cover) {
      let stairIdx = 0;
      for (const ring of cover.rings.slice(1)) {
        const frame = analyzePlatformHole(ring);
        if (!frame || frame.kind !== "stair" || frame.length < 3) continue;
        const uPos = -frame.entrySign * (frame.length / 2 + 0.02);
        const [x, y, z] = localHolePoint(frame, uPos, 0, platY + 2.86 / CITY_UNIT);
        mounts.push({
          id: `berlin-friedrichstrasse-stair-${stairIdx++}`,
          spec: {
            stationId: "berlin-friedrichstrasse",
            platformLabel: "Gl. 5/6",
            stopIds: ["friedrichstrasse-r", "friedrichstrasse"],
            services: sBahnServices,
            formatService: formatCityService,
          },
          at: [x, y, z],
          heading: Math.atan2(frame.n[1], frame.n[0]),
          widthMetres: 1.48,
          heightMetres: 0.40,
          depthMetres: 0.16,
          doubleSided: true,
          maxEntries: 2,
          mountStyle: "suspended",
          theme: BERLIN_SBAHN_BOARD_THEME,
        });
      }
    }
  }
  return mounts;
}

function surfaceRailBoards(
  cityId: string,
  map: CityMap,
  lines: readonly DecodedTransitLine[],
  theme: DepartureBoardTheme,
): DepartureBoardMount[] {
  const elev = cityRailElevation(map);
  const mounts: DepartureBoardMount[] = [];
  const placed: Point2[] = [];
  for (const line of lines) {
    if (line.underground || (line.mode !== "train" && line.mode !== "subway")) continue;
    const serviceId = `line-${line.id}`;
    for (const stop of line.stops) {
      if (stop.edge) continue;
      // Avoid stacking duplicate boards within 5 units (~12 m) on shared island platforms.
      const existing = mounts.find((m) => Math.hypot(m.at[0] - stop.at[0], m.at[2] - stop.at[1]) < 5.5);
      if (existing) {
        const services = existing.spec.services as string[];
        if (!services.includes(serviceId)) services.push(serviceId);
        const stopIds = existing.spec.stopIds as string[];
        for (const sid of [stop.id, `${stop.id}-r`]) if (!stopIds.includes(sid)) stopIds.push(sid);
        continue;
      }
      const trackY = elev.trackYAt(stop.at[0], stop.at[1]);
      const platY = trackY + PLATFORM_OVER_TRACK;
      const tangent = railTangentAt(map, stop.at);
      // Offset 1.8 m laterally off track centerline onto the adjacent platform deck.
      const off = 1.8 / CITY_UNIT;
      const bx = stop.at[0] - Math.sin(tangent) * off;
      const bz = stop.at[1] + Math.cos(tangent) * off;
      placed.push([bx, bz]);
      const boardClearance = cityId === "paris" ? 2.75 : 3.45;
      mounts.push({
        id: `${cityId}-${line.id}-${stop.id}`,
        spec: {
          stationId: `${cityId}-${stop.id}`,
          platformLabel: stop.name.slice(0, 14),
          stopIds: [stop.id, `${stop.id}-r`],
          services: [serviceId],
          formatService: formatCityService,
        },
        at: [bx, platY + boardClearance / CITY_UNIT, bz],
        heading: tangent + Math.PI / 2,
        widthMetres: 1.38,
        heightMetres: 0.48,
        depthMetres: 0.18,
        doubleSided: true,
        maxEntries: 2,
        mountStyle: cityId === "paris" ? "totem" : "suspended",
        theme,
      });
    }
  }
  return mounts;
}

function undergroundEntranceBoards(
  cityId: string,
  map: CityMap,
  lines: readonly DecodedTransitLine[],
  entrances: readonly { readonly id: string; readonly name: string; readonly at: Point2 }[],
  theme: DepartureBoardTheme,
  maxTotems: number,
): DepartureBoardMount[] {
  const ugLines = lines.filter((l) => l.underground && (l.mode === "subway" || l.mode === "train"));
  if (!ugLines.length) return [];
  interface Candidate { id: string; name: string; at: Point2; stopIds: string[]; services: string[] }
  const clusters: Candidate[] = [];
  const add = (id: string, name: string, at: Point2, stopId: string, serviceId: string) => {
    const near = clusters.find((c) => Math.hypot(c.at[0] - at[0], c.at[1] - at[1]) < 18);
    if (near) {
      if (!near.services.includes(serviceId)) near.services.push(serviceId);
      for (const sid of [stopId, `${stopId}-r`]) if (!near.stopIds.includes(sid)) near.stopIds.push(sid);
      return;
    }
    clusters.push({ id, name, at, stopIds: [stopId, `${stopId}-r`], services: [serviceId] });
  };
  for (const line of ugLines) {
    const serviceId = `line-${line.id}`;
    for (const stop of line.stops) {
      if (stop.edge) continue;
      if (stop.entrance) {
        add(`${cityId}-ent-${stop.id}`, stop.name, stop.entrance, stop.id, serviceId);
        continue;
      }
      const match = entrances.find((e) => Math.hypot(e.at[0] - stop.at[0], e.at[1] - stop.at[1]) < 28);
      if (match) add(`${cityId}-${match.id}`, match.name, match.at, stop.id, serviceId);
    }
  }
  // Prioritize multi-line interchange hubs first so key city stations always get street totems.
  clusters.sort((a, b) => b.services.length - a.services.length);
  const unit = 1 / CITY_UNIT;
  return clusters.slice(0, maxTotems).map((c) => {
    const heading = railTangentAt(map, c.at);
      const offsetM = 3.2;
      const sx = c.at[0] + Math.cos(heading) * offsetM * unit;
      const sz = c.at[1] + Math.sin(heading) * offsetM * unit;
      return {
      id: c.id,
      spec: {
        stationId: `${cityId}-${c.id}`,
        platformLabel: c.name.slice(0, 14),
        stopIds: c.stopIds,
        services: c.services,
        formatService: formatCityService,
      },
      at: [sx, GROUND_Y + 2.48 * unit, sz],
      heading,
      widthMetres: 1.32,
      heightMetres: 0.44,
      depthMetres: 0.16,
      doubleSided: true,
      maxEntries: 2,
      mountStyle: "totem",
      theme,
    };
  });
}

/** Reusable rail/entrance board placement helper kept ready for photo-matched mounting in other cities. */
export function cityRailDepartureBoards(cityId: string | undefined, map?: CityMap): DepartureBoardMount[] {
  if (!cityId || !map) return [];
  const transit = cityTransit(cityId);
  if (!transit?.lines.length) return [];
  const theme = cityDepartureTheme(cityId);
  const surface = surfaceRailBoards(cityId, map, transit.lines, theme);
  const maxTotems = cityId === "new-york" ? 12 : cityId === "paris" ? 8 : cityId === "buenos-aires-almagro" ? 6 : 0;
  const totems = maxTotems > 0
    ? undergroundEntranceBoards(cityId, map, transit.lines, transit.entrances ?? [], theme, maxTotems)
    : [];
  return [...surface, ...totems];
}

/** Returns active live departure board mounts for the city (Berlin enabled; other cities wait for photo-matched mounts). */
export function cityDepartureBoards(cityId: string | undefined, map?: CityMap): DepartureBoardMount[] {
  if (cityId === "berlin") return berlinFriedrichstrasseBoards(map);
  return [];
}
