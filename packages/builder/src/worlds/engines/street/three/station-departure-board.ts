// Reusable 3D live departure board (Zugzielanzeiger / passenger information display).
// Accepts any station, platform, mounting pose and visual theme so every city can
// reuse one live board component driven by actual simulation train arrivals.
import type { Society } from "@noopolis/model";
import {
  cityMesh, drawSignLine, finishTintedMesh, materialRgb, selfLit,
  type CityMesh, type TrafficInstance,
} from "../../../shared/three/index.ts";
import { CITY_UNIT } from "../layout/city-map-format.ts";
import type { CityMap } from "../layout/city-map-data.ts";
import { VIADUCT_TRACK_Y, PLATFORM_OVER_TRACK } from "../layout/city-map-levels.ts";
import {
  computePlatformDepartures, formatDepartureMinutes, resolveTransitCircuits,
  type LiveTransitVehicle, type ServiceCircuit, type StationDeparture,
} from "../layout/station-departures.ts";
import { isFriedrichstrasse, stationPoint, stationYaw } from "./berlin-friedrichstrasse.ts";
import { EXIT_SIGN_US, SPINE_V, TWIN_POST_SIGN_US } from "./berlin-platform-furniture.ts";
import { berlinPlatformPropInstances } from "./berlin-platform-props.ts";
import {
  berlinFriedrichstrasseBoards, cityDepartureBoards, type DepartureBoardMount,
} from "./city-departure-boards.ts";
import {
  AMSTERDAM_NS_BOARD_THEME, BERLIN_SBAHN_BOARD_THEME, BUENOS_AIRES_SUBTE_BOARD_THEME,
  CITY_DEPARTURE_THEMES, NEW_YORK_MTA_BOARD_THEME, PARIS_RATP_BOARD_THEME,
  ROME_RFI_BOARD_THEME, TOKYO_JR_BOARD_THEME,
  boostSelfLitMesh, cityDepartureTheme, type DepartureBoardTheme,
} from "./station-departure-themes.ts";

export {
  AMSTERDAM_NS_BOARD_THEME, BERLIN_SBAHN_BOARD_THEME, BUENOS_AIRES_SUBTE_BOARD_THEME,
  CITY_DEPARTURE_THEMES, NEW_YORK_MTA_BOARD_THEME, PARIS_RATP_BOARD_THEME,
  ROME_RFI_BOARD_THEME, TOKYO_JR_BOARD_THEME,
  berlinFriedrichstrasseBoards, boostSelfLitMesh, cityDepartureBoards, cityDepartureTheme,
  type DepartureBoardMount, type DepartureBoardTheme,
};

const INK = materialRgb("#808080");
const boardMeshCache = new Map<string, CityMesh>();
const MAX_BOARD_CACHE = 160;

function readoutKey(mount: DepartureBoardMount, departures: readonly StationDeparture[]): string {
  const rows = departures.map((d) =>
    `${d.line}|${d.destination}|${d.status}|${formatDepartureMinutes(d.remainingSeconds, d.atPlatform, d.status, mount.theme.labels)}`,
  );
  return `${mount.id}::${mount.mountStyle ?? "suspended"}::${rows.join(";")}`;
}

/** Builds a cached 3D departure board CityMesh in local metres for one mount and live readout. */
export function buildDepartureBoardMesh(
  mount: DepartureBoardMount,
  departures: readonly StationDeparture[],
): CityMesh {
  const key = readoutKey(mount, departures);
  const cached = boardMeshCache.get(key);
  if (cached) return cached;

  const { widthMetres: w, heightMetres: h, depthMetres: d, theme } = mount;
  const mesh = cityMesh();
  // Outer metal housing box centered vertically around y = 0.
  mesh.box(0, -h / 2, 0, w, h, d, theme.housing);
  if (mount.mountStyle === "totem") {
    // Twin anodized street-entrance totem legs anchored down to sidewalk level (-2.24 m).
    for (const hx of [-w * 0.36, w * 0.36]) {
      mesh.box(hx, -2.24, 0, 0.055, 2.24 - h / 2, 0.055, theme.housing);
      mesh.box(hx, -2.24, 0, 0.14, 0.04, 0.14, "#24282d");
    }
  } else {
    // Twin slender ceiling hanger rods for overhead platform screens.
    for (const hx of [-w * 0.34, w * 0.34]) mesh.box(hx, h / 2, 0, 0.028, 0.28, 0.028, theme.housing);
  }
  const sides = mount.doubleSided !== false ? ([1, -1] as const) : ([1] as const);
  const insetW = w - 0.06, insetH = h - 0.06;

  for (const dir of sides) {
    const faceZ = dir * (d / 2 + 0.003);
    const textZ = dir * (d / 2 + 0.009);
    const reverse = dir < 0;
    const xPos = (localX: number) => dir * localX;
    // Recessed backlit LED/LCD screen face.
    mesh.face(
      [
        [xPos(-insetW / 2), -insetH / 2, faceZ],
        [xPos(insetW / 2), -insetH / 2, faceZ],
        [xPos(insetW / 2), insetH / 2, faceZ],
        [xPos(-insetW / 2), insetH / 2, faceZ],
      ],
      theme.face,
    );
    // City-styled top accent bar and bottom section indicator bars.
    mesh.face(
      [
        [xPos(-insetW / 2), insetH / 2 - 0.04, faceZ + dir * 0.001],
        [xPos(insetW / 2), insetH / 2 - 0.04, faceZ + dir * 0.001],
        [xPos(insetW / 2), insetH / 2, faceZ + dir * 0.001],
        [xPos(-insetW / 2), insetH / 2, faceZ + dir * 0.001],
      ],
      theme.headerBar,
    );
    const barY = -insetH / 2 + 0.025;
    for (let s = 0; s < 4; s++) {
      const bx0 = -insetW / 2 + 0.06 + s * (insetW - 0.12) * 0.25;
      const bx1 = bx0 + (insetW - 0.12) * 0.21;
      mesh.face(
        [
          [xPos(bx0), barY, faceZ + dir * 0.001],
          [xPos(bx1), barY, faceZ + dir * 0.001],
          [xPos(bx1), barY + 0.022, faceZ + dir * 0.001],
          [xPos(bx0), barY + 0.022, faceZ + dir * 0.001],
        ],
        theme.sectionBar,
      );
    }

    const rows = departures.length ? departures : [];
    if (!rows.length) {
      drawSignLine(mesh, mount.spec.platformLabel, {
        x: 0, y: 0.01, z: textZ, height: Math.min(0.11, h * 0.24), width: insetW * 0.88,
        depth: 0, face: theme.emptyText, reverse,
      });
      continue;
    }

    const leftWidth = insetW * 0.59, rightWidth = insetW * 0.27;
    const leftCenter = -insetW / 2 + 0.045 + leftWidth / 2;
    const rightCenter = insetW / 2 - 0.045 - rightWidth / 2;

    rows.slice(0, 2).forEach((entry, rowIdx) => {
      const primary = rowIdx === 0;
      const rowH = primary ? Math.min(0.128, h * 0.30) : Math.min(0.096, h * 0.23);
      const rowY = primary ? h * 0.13 : -h * 0.17;
      const label = `${entry.line} ${entry.destination}`;
      const minText = formatDepartureMinutes(entry.remainingSeconds, entry.atPlatform, entry.status, theme.labels);
      const rightFace = entry.status === "cancelled"
        ? theme.cancelledText
        : entry.status === "delayed"
          ? theme.delayedText
          : primary
            ? theme.minuteText
            : theme.secondaryText;
      drawSignLine(mesh, label, {
        x: xPos(leftCenter), y: rowY, z: textZ, height: rowH, width: leftWidth,
        depth: 0, face: primary ? theme.primaryText : theme.secondaryText, reverse,
      });
      drawSignLine(mesh, minText, {
        x: xPos(rightCenter), y: rowY, z: textZ, height: rowH * 0.92, width: rightWidth,
        depth: 0, face: rightFace, reverse,
      });
    });
  }

  const reachY = mount.mountStyle === "totem" ? 2.95 : h / 2 + 0.3;
  const radius = Math.hypot(w / 2, reachY, d / 2) + 0.15;
  boostSelfLitMesh(finishTintedMesh(mesh, radius), theme.dayBoost ?? 2.25);
  if (boardMeshCache.size >= MAX_BOARD_CACHE) boardMeshCache.clear();
  boardMeshCache.set(key, mesh);
  return mesh;
}

let stationNameSignMesh: CityMesh | undefined;
function berlinStationNameSignMesh(): CityMesh {
  if (stationNameSignMesh) return stationNameSignMesh;
  const mesh = cityMesh();
  const face = selfLit("#ffffff");
  for (const dir of [1, -1] as const) {
    drawSignLine(mesh, "Berlin Friedrichstraße", {
      x: 0, y: -0.04, z: dir * 0.08, height: 0.21, width: 2.24, depth: 0, face, reverse: dir < 0,
    });
  }
  return (stationNameSignMesh = boostSelfLitMesh(finishTintedMesh(mesh, 1.35), 2.35));
}

let exitSignTextMesh: CityMesh | undefined;
function berlinExitSignTextMesh(): CityMesh {
  if (exitSignTextMesh) return exitSignTextMesh;
  const mesh = cityMesh();
  const face = selfLit("#ffffff");
  for (const dir of [1, -1] as const) {
    const rev = dir < 0;
    const xPos = (localX: number) => dir * localX;
    drawSignLine(mesh, "Ausgang", {
      x: xPos(-0.18), y: 0.055, z: dir * 0.078, height: 0.125, width: 0.88, depth: 0, face, reverse: rev,
    });
    drawSignLine(mesh, "Friedrichstraße", {
      x: xPos(-0.18), y: -0.095, z: dir * 0.078, height: 0.092, width: 0.90, depth: 0, face, reverse: rev,
    });
  }
  return (exitSignTextMesh = boostSelfLitMesh(finishTintedMesh(mesh, 1.15), 2.35));
}

/** Produces ready-to-render TrafficInstance meshes for every live station departure board. */
export function stationDepartureBoardInstances(
  mounts: readonly DepartureBoardMount[],
  services: Readonly<Record<string, ServiceCircuit>> | undefined,
  vehicles: Iterable<LiveTransitVehicle>,
  renderTick: number,
  tickSeconds: number,
): TrafficInstance[] {
  if (!mounts.length) return [];
  const list = Array.isArray(vehicles) ? vehicles : [...vehicles];
  const unit = 1 / CITY_UNIT;
  const out: TrafficInstance[] = [];
  if (services) {
    for (const mount of mounts) {
      const departures = computePlatformDepartures(mount.spec, services, list, renderTick, tickSeconds, mount.maxEntries ?? 2);
      const mesh = buildDepartureBoardMesh(mount, departures);
      out.push({
        id: "departure-board/" + mount.id,
        mode: "boat",
        model: "boat",
        at: [...mount.at],
        heading: mount.heading,
        turn: [Math.cos(mount.heading), Math.sin(mount.heading)],
        scale: unit,
        step: 0,
        ink: INK,
        mesh,
      });
    }
  }
  if (mounts[0]?.spec.stationId === "berlin-friedrichstrasse") {
    const nameMesh = berlinStationNameSignMesh();
    const exitMesh = berlinExitSignTextMesh();
    const platY = VIADUCT_TRACK_Y + PLATFORM_OVER_TRACK;
    for (const u of TWIN_POST_SIGN_US) {
      const [x, , z] = stationPoint(u, SPINE_V, 0);
      out.push({
        id: `station-name-sign/friedrichstrasse-${u}`,
        mode: "boat",
        model: "boat",
        at: [x, platY + 2.47 * unit, z],
        heading: stationYaw,
        turn: [Math.cos(stationYaw), Math.sin(stationYaw)],
        scale: unit,
        step: 0,
        ink: INK,
        mesh: nameMesh,
      });
    }
    const exitHeading = stationYaw + Math.PI / 2;
    for (const u of EXIT_SIGN_US) {
      const [x, , z] = stationPoint(u, SPINE_V, 0);
      out.push({
        id: `station-exit-sign/friedrichstrasse-${u}`,
        mode: "boat",
        model: "boat",
        at: [x, platY + 3.82 * unit, z],
        heading: exitHeading,
        turn: [Math.cos(exitHeading), Math.sin(exitHeading)],
        scale: unit,
        step: 0,
        ink: INK,
        mesh: exitMesh,
      });
    }
  }
  return out;
}

/** Stateful holder wired once per live street view; keeps replay deterministic. */
export function createStationDepartureBoards(cityId: string | undefined, project: Society) {
  let mounts: DepartureBoardMount[] | undefined;
  let vehicles: LiveTransitVehicle[] = [];
  let cachedStep = -1;
  let cachedServices: Readonly<Record<string, ServiceCircuit>> | undefined;
  const circuits = (tickSeconds: number): Readonly<Record<string, ServiceCircuit>> | undefined => {
    const step = Math.max(1, tickSeconds);
    if (step !== cachedStep) {
      cachedStep = step;
      cachedServices = resolveTransitCircuits(project, step);
    }
    return cachedServices;
  };
  return {
    update(live: Iterable<LiveTransitVehicle>): void {
      vehicles = Array.from(live);
    },
    circuits,
    vehicles: (): readonly LiveTransitVehicle[] => vehicles,
    instances(map: CityMap | undefined, renderTick: number, tickSeconds: number): TrafficInstance[] {
      if (!map) return [];
      const step = Math.max(1, tickSeconds);
      mounts ??= cityDepartureBoards(cityId, map);
      const out = stationDepartureBoardInstances(mounts, circuits(step), vehicles, renderTick, step);
      if (cityId === "berlin") {
        const cover = map.cover.find((c) => isFriedrichstrasse(map.city, c));
        out.push(...berlinPlatformPropInstances(cover));
      }
      return out;
    },
  };
}
