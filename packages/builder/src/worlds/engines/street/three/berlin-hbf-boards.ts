// Live simulation-driven departure board mounts for Berlin Hauptbahnhof,
// reusing the shared station-departure-board.ts screen renderer and Berlin DB theme.
import { renderLook, type RenderLook } from "../../../core/index.ts";
import type { CityMap } from "../layout/city-map-data.ts";
import { CITY_UNIT } from "../layout/city-map-format.ts";
import { GROUND_Y } from "../layout/city-map-levels.ts";
import { findHauptbahnhof, hauptbahnhofFrame } from "../layout/berlin-landmark-hauptbahnhof-frame.ts";
import { BERLIN_SBAHN_BOARD_THEME, type DepartureBoardMount } from "./station-departure-themes.ts";

export const HBF_SBAHN_SERVICES = ["line-s3", "line-s5", "line-s7", "line-s9"] as const;

const HBF_TERMINI: Readonly<Record<string, readonly [west: string, east: string]>> = {
  "line-s3": ["Spandau", "Erkner"],
  "line-s5": ["Westkreuz", "Strausberg Nord"],
  "line-s7": ["Potsdam Hbf", "Ahrensfelde"],
  "line-s9": ["Spandau", "Flughafen BER"],
};

const HBF_VIA: Readonly<Record<string, readonly [west: readonly [string, string], east: readonly [string, string]]>> = {
  "line-s3": [
    ["Bellevue - Tiergarten - Zoologischer Garten -", "Charlottenburg - Westkreuz - Spandau"],
    ["Friedrichstrasse - Hackescher Markt - Alexanderplatz -", "Ostbahnhof - Ostkreuz - Karlshorst - Erkner"],
  ],
  "line-s5": [
    ["Bellevue - Tiergarten - Zoologischer Garten -", "Savignyplatz - Charlottenburg - Westkreuz"],
    ["Friedrichstrasse - Alexanderplatz - Ostbahnhof -", "Lichtenberg - Mahlsdorf - Strausberg Nord"],
  ],
  "line-s7": [
    ["Bellevue - Zoologischer Garten - Charlottenburg -", "Westkreuz - Grunewald - Wannsee - Potsdam Hbf"],
    ["Friedrichstrasse - Alexanderplatz - Ostbahnhof -", "Lichtenberg - Springpfuhl - Marzahn - Ahrensfelde"],
  ],
  "line-s9": [
    ["Bellevue - Tiergarten - Zoologischer Garten -", "Charlottenburg - Olympiastadion - Spandau"],
    ["Friedrichstrasse - Alexanderplatz - Ostbahnhof -", "Treptower Park - Schoeneweide - Flughafen BER"],
  ],
};

function formatHbfService(
  serviceId: string,
  east: boolean,
): { readonly line: string; readonly destination: string; readonly viaLines?: readonly [string, string] | undefined } {
  const line = serviceId.replace(/^line-/, "").toUpperCase();
  const dest = HBF_TERMINI[serviceId]?.[east ? 1 : 0] ?? (east ? "Ostbahnhof" : "Westkreuz");
  const via = HBF_VIA[serviceId]?.[east ? 1 : 0];
  return via ? { line, destination: dest, viaLines: via } : { line, destination: dest };
}

/** Curve helper matching the elevated Stadtbahn alignment in local Hauptbahnhof metres. */
export function hbfCurvePoint(sM: number, offM: number): readonly [number, number] {
  const tc = -7.15 + 0.225 * sM + 0.00081 * sM * sM;
  const dt = 0.225 + 0.00162 * sM;
  const inv = 1 / Math.hypot(1, dt);
  return [sM + (-dt * inv) * offM, tc + inv * offM];
}

/** Returns live Berlin Hauptbahnhof concourse and upper S-Bahn platform departure board mounts (Detailed look only). */
export function berlinHauptbahnhofBoards(map?: CityMap, look: RenderLook = renderLook()): DepartureBoardMount[] {
  if (look !== "detailed" || !map || map.city !== "berlin") return [];
  const hbf = findHauptbahnhof(map);
  if (!hbf) return [];
  const frame = hauptbahnhofFrame(hbf);
  const at = (sM: number, tM: number, zM: number): readonly [number, number, number] => [
    frame.centre[0] + (frame.ew[0] * sM + frame.ns[0] * tM) / CITY_UNIT,
    GROUND_Y + zM / CITY_UNIT,
    frame.centre[1] + (frame.ew[1] * sM + frame.ns[1] * tM) / CITY_UNIT,
  ];

  // Local +X along board width: frame.yaw faces +t (south); frame.yaw + PI/2 faces +s (east).
  const faceNS = frame.yaw;
  const faceEW = frame.yaw + Math.PI / 2;
  const [gl15S, gl15T] = hbfCurvePoint(-10.0, -21.2);
  const [gl16S, gl16T] = hbfCurvePoint(18.0, -21.2);

  return [
    {
      id: "berlin-hbf-hall-north",
      spec: {
        stationId: "berlin-hauptbahnhof",
        platformLabel: "S-Bahn Gl. 15/16",
        stopIds: ["hauptbahnhof"],
        services: HBF_SBAHN_SERVICES,
        formatService: (svc) => formatHbfService(svc, true),
      },
      at: at(-8.0, -5.0, 3.65),
      heading: faceNS,
      widthMetres: 2.15,
      heightMetres: 0.72,
      depthMetres: 0.20,
      doubleSided: true,
      maxEntries: 2,
      mountStyle: "suspended",
      theme: BERLIN_SBAHN_BOARD_THEME,
    },
    {
      id: "berlin-hbf-hall-south",
      spec: {
        stationId: "berlin-hauptbahnhof",
        platformLabel: "S-Bahn Gl. 15/16",
        stopIds: ["hauptbahnhof"],
        services: HBF_SBAHN_SERVICES,
        formatService: (svc) => formatHbfService(svc, false),
      },
      at: at(8.0, 5.0, 3.65),
      heading: faceNS,
      widthMetres: 2.15,
      heightMetres: 0.72,
      depthMetres: 0.20,
      doubleSided: true,
      maxEntries: 2,
      mountStyle: "suspended",
      theme: BERLIN_SBAHN_BOARD_THEME,
    },
    // Upper S-Bahn platform live 3.6:1 Berlin DB LCD screens on Platform A (Gleis 15/16, clear of tracks).
    {
      id: "berlin-hbf-gl15",
      spec: {
        stationId: "berlin-hauptbahnhof",
        platformLabel: "Gl. 15",
        stopIds: ["hauptbahnhof"],
        services: HBF_SBAHN_SERVICES,
        formatService: (svc) => formatHbfService(svc, true),
      },
      at: at(gl15S, gl15T, 15.10),
      heading: faceEW,
      widthMetres: 2.10,
      heightMetres: 0.58,
      depthMetres: 0.20,
      doubleSided: true,
      maxEntries: 1,
      mountStyle: "poles",
      layout: "db-lcd",
      hasCamera: true,
      theme: BERLIN_SBAHN_BOARD_THEME,
    },
    {
      id: "berlin-hbf-gl16",
      spec: {
        stationId: "berlin-hauptbahnhof",
        platformLabel: "Gl. 16",
        stopIds: ["hauptbahnhof"],
        services: HBF_SBAHN_SERVICES,
        formatService: (svc) => formatHbfService(svc, false),
      },
      at: at(gl16S, gl16T, 15.10),
      heading: faceEW,
      widthMetres: 2.10,
      heightMetres: 0.58,
      depthMetres: 0.20,
      doubleSided: true,
      maxEntries: 1,
      mountStyle: "poles",
      layout: "db-lcd",
      hasCamera: true,
      theme: BERLIN_SBAHN_BOARD_THEME,
    },
  ];
}
