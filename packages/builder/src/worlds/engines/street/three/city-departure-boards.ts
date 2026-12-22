// City-specific live departure board mount placements and route formatters.
// Currently mounts Berlin Friedrichstrasse; other city visual themes live in station-departure-themes.ts.
import type { CityMap } from "../layout/city-map-data.ts";
import { CITY_UNIT } from "../layout/city-map-format.ts";
import { PLATFORM_OVER_TRACK, VIADUCT_TRACK_Y } from "../layout/city-map-levels.ts";
import { columns, isFriedrichstrasse, stationPoint, stationYaw } from "./berlin-friedrichstrasse.ts";
import { analyzePlatformHole, localHolePoint } from "./city-platform-openings.ts";
import { BERLIN_SBAHN_BOARD_THEME, type DepartureBoardTheme } from "./station-departure-themes.ts";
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

const BERLIN_TERMINI: Readonly<Record<string, readonly [forward: string, reverse: string]>> = {
  "line-s1": ["Oranienburg", "Wannsee"],
  "line-s3": ["Spandau", "Erkner"],
  "line-s5": ["Westkreuz", "Strausberg Nord"],
  "line-s7": ["Potsdam Hbf", "Ahrensfelde"],
  "line-s9": ["Spandau", "Flughafen BER"],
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

function formatBerlinService(
  serviceId: string,
  stopId: string,
): { readonly line: string; readonly destination: string; readonly viaLines?: readonly [string, string] | undefined } {
  const reverse = stopId.endsWith("-r");
  const line = serviceId.replace(/^line-/, "").toUpperCase();
  const termini = BERLIN_TERMINI[serviceId];
  const destination = termini ? termini[reverse ? 1 : 0] : (reverse ? "Outbound" : "Central");
  const via = BERLIN_VIA_STOPS[serviceId]?.[reverse ? 1 : 0];
  return via ? { line, destination, viaLines: via } : { line, destination };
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
          formatService: formatBerlinService,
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
          formatService: formatBerlinService,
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
            formatService: formatBerlinService,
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

/** Returns active live departure board mounts for the city (Berlin enabled; other cities use station-departure-themes.ts). */
export function cityDepartureBoards(cityId: string | undefined, map?: CityMap): DepartureBoardMount[] {
  if (cityId === "berlin") return berlinFriedrichstrasseBoards(map);
  return [];
}
