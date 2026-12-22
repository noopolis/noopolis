// Reusable 3D live departure board (Zugzielanzeiger / passenger information display).
// Supports both the authentic Berlin S-Bahn 3.6:1 single-train backlit teal LCD layout
// (with uneven backlight, via-stops, train-length pictogram, round steel poles and CCTV camera)
// and standard multi-row city themes for Amsterdam, Tokyo, Paris, New York, Buenos Aires, Rome.
import type { Society } from "@noopolis/model";
import {
  cityMesh, drawSignLine, finishTintedMesh, materialRgb, selfLit,
  type CityMesh, type Material, type TrafficInstance,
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

function verticalPole(mesh: CityMesh, x: number, y0: number, y1: number, r: number, color: Material): void {
  const sides = 8;
  const r0: [number, number, number][] = [], r1: [number, number, number][] = [];
  for (let i = 0; i < sides; i++) {
    const a = (i / sides) * Math.PI * 2;
    r0.push([x + Math.cos(a) * r, y0, Math.sin(a) * r]);
    r1.push([x + Math.cos(a) * r, y1, Math.sin(a) * r]);
  }
  for (let i = 0; i < sides; i++) {
    const next = (i + 1) % sides;
    const light = 0.78 + 0.18 * Math.cos((i / sides) * Math.PI * 2 - 0.6);
    mesh.face([r0[i]!, r0[next]!, r1[next]!, r1[i]!], color, light);
  }
}

function addTopCamera(mesh: CityMesh, x: number, yTop: number): void {
  // Compact light-grey CCTV camera on angled mounting arm above the left end of the screen case.
  mesh.box(x, yTop, 0, 0.045, 0.11, 0.045, "#2b323a");
  mesh.box(x, yTop + 0.10, 0.02, 0.095, 0.082, 0.24, "#a6aba7");
  mesh.box(x, yTop + 0.135, 0.05, 0.105, 0.022, 0.27, "#8e9490");
  mesh.box(x, yTop + 0.105, 0.145, 0.068, 0.058, 0.02, "#171c20");
}

function readoutKey(mount: DepartureBoardMount, departures: readonly StationDeparture[]): string {
  const rows = departures.map((d) =>
    `${d.line}|${d.destination}|${d.status}|${formatDepartureMinutes(d.remainingSeconds, d.atPlatform, d.status, mount.theme.labels)}`,
  );
  return `${mount.id}::${mount.layout ?? "list"}::${mount.mountStyle ?? "suspended"}::${rows.join(";")}`;
}

function drawDbLcdFace(
  mesh: CityMesh,
  mount: DepartureBoardMount,
  entry: StationDeparture | undefined,
  dir: 1 | -1,
): void {
  const { widthMetres: w, heightMetres: h, depthMetres: d, theme } = mount;
  const reverse = dir < 0;
  const xPos = (lx: number) => dir * lx;
  const border = 0.066;
  const insetW = w - border * 2, insetH = h - border * 2;
  // Inner core stops short of +/-d/2 so the LCD glass sits deeply recessed behind the thick dark frame
  // with generous z-separation (>= 4 mm) between glass layers to prevent depth z-fighting at 25+ m.
  const recessZ = dir * (d / 2 - 0.042);
  const lcdZ = dir * (d / 2 - 0.034);
  const sillZ = dir * (d / 2 - 0.030);
  const mullionZ = dir * (d / 2 - 0.026);
  const textZ = dir * (d / 2 - 0.018);
  const frameDepth = 0.048;
  const bezelZ = dir * (d / 2 - frameDepth / 2);

  // Thick dark charcoal-blue perimeter frame setting the LCD glass visibly back.
  mesh.box(0, h / 2 - border, bezelZ, w, border, frameDepth, theme.housing);
  mesh.box(0, -h / 2, bezelZ, w, border, frameDepth, theme.housing);
  mesh.box(-w / 2 + border / 2, -h / 2, bezelZ, border, h, frameDepth, theme.housing);
  mesh.box(w / 2 - border / 2, -h / 2, bezelZ, border, h, frameDepth, theme.housing);

  // Continuous backlit teal-blue LCD (readable from 25 m by day, darker slate edges, brighter teal middle).
  const lcdBands = ["#163a5c", "#1c4f75", "#22628a", "#1e567d", "#184266"] as const;
  const rect = (x0: number, x1: number, y0: number, y1: number, z: number, col: Material) =>
    mesh.face([[xPos(x0), y0, z], [xPos(x1), y0, z], [xPos(x1), y1, z], [xPos(x0), y1, z]], col);
  // Thin inner dark LCD perimeter mask inside the recessed cover glass (matches crop-screen.jpg).
  rect(-insetW / 2, insetW / 2, -insetH / 2, insetH / 2, recessZ, selfLit("#102840"));
  const padX = 0.045, padY = 0.036;
  const innerW = insetW - padX * 2;
  const innerBandW = innerW / lcdBands.length;
  lcdBands.forEach((hex, i) => rect(-innerW / 2 + i * innerBandW, -innerW / 2 + (i + 1) * innerBandW, -insetH / 2 + padY, insetH / 2 - padY, lcdZ, selfLit(hex)));
  // Subtle mirrored hall-window sill and thin vertical mullions reflected across the recessed cover glass.
  const mullion = selfLit("#133654");
  rect(-insetW / 2, insetW / 2, -insetH / 2, -insetH / 2 + padY + 0.025, sillZ, selfLit("#286a90"));
  rect(-insetW / 2, insetW / 2, -insetH / 2 + padY + 0.025, -insetH / 2 + padY + 0.038, mullionZ, mullion);
  for (let p = 0; p < 6; p++) {
    const mx = -insetW * 0.42 + p * (insetW * 0.165);
    rect(mx, mx + 0.011, -insetH / 2, insetH / 2, mullionZ, mullion);
  }
  const splitX = -insetW / 2 + insetW * 0.22;
  rect(splitX - 0.002, splitX + 0.002, -insetH / 2 + padY, insetH / 2 - padY, mullionZ, mullion);

  if (!entry) {
    drawSignLine(mesh, `${mount.spec.platformLabel}  S-Bahn`, {
      x: 0, y: -0.02, z: textZ, height: 0.095, width: insetW * 0.78,
      depth: 0, face: theme.emptyText, reverse,
    });
    return;
  }

  // Left column: medium-weight line badge (S5), smaller "in 1 min" below, compact 4-car train length pictogram at bottom.
  const leftW = insetW * 0.19;
  const leftCx = -insetW / 2 + 0.032 + leftW / 2;
  drawSignLine(mesh, entry.line, {
    x: xPos(leftCx), y: insetH * 0.13, z: textZ, height: insetH * 0.225, width: leftW * 0.62,
    depth: 0, face: theme.primaryText, reverse,
  });
  const baseMin = formatDepartureMinutes(entry.remainingSeconds, entry.atPlatform, entry.status, theme.labels);
  const minText = entry.status === "on_time" && !entry.atPlatform && entry.minutes > 0 ? `in ${baseMin}` : baseMin;
  const minFace = entry.status === "cancelled"
    ? theme.cancelledText
    : entry.status === "delayed"
      ? theme.delayedText
      : theme.minuteText;
  drawSignLine(mesh, minText, {
    x: xPos(leftCx), y: -insetH * 0.08, z: textZ, height: insetH * 0.098, width: leftW * 0.76,
    depth: 0, face: minFace, reverse,
  });
  // Small white train-length pictogram (4 slanted coach silhouettes for a full Vollzug).
  const iconY0 = -insetH / 2 + 0.044, iconY1 = iconY0 + 0.034;
  for (let c = 0; c < 4; c++) {
    const cx0 = -insetW / 2 + 0.046 + c * 0.072, cx1 = cx0 + 0.058;
    mesh.face(
      [
        [xPos(cx0), iconY0, textZ], [xPos(cx1), iconY0, textZ],
        [xPos(cx1 - (c === 3 ? 0.011 : 0)), iconY1, textZ],
        [xPos(cx0 + (c === 0 ? 0.011 : 0)), iconY1, textZ],
      ],
      theme.primaryText,
    );
  }

  // Right column: left-aligned small intermediate stops above left-aligned destination (matching crop-screen.jpg).
  const rightX0 = splitX + 0.042;
  const rightW = insetW / 2 - rightX0 - 0.035;
  if (entry.viaLines) {
    const viaH = insetH * 0.082;
    const drawVia = (line: string, y: number) => {
      const vw = Math.min(rightW * 0.96, Math.max(rightW * 0.35, line.length * viaH * 0.56));
      drawSignLine(mesh, line, {
        x: xPos(rightX0 + vw / 2), y, z: textZ, height: viaH, width: vw,
        depth: 0, face: theme.secondaryText, reverse,
      });
    };
    drawVia(entry.viaLines[0], insetH * 0.26);
    drawVia(entry.viaLines[1], insetH * 0.13);
  }
  const destH = insetH * 0.235;
  const destW = Math.min(rightW * 0.80, Math.max(rightW * 0.32, entry.destination.length * destH * 0.62));
  drawSignLine(mesh, entry.destination, {
    x: xPos(rightX0 + destW / 2), y: -insetH * 0.25, z: textZ, height: destH, width: destW,
    depth: 0, face: theme.primaryText, reverse,
  });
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
  // Recessed db-lcd core sits inside the outer bezel walls so the glass and text sit visibly inset.
  const coreDepth = mount.layout === "db-lcd" ? Math.max(0.06, d - 0.072) : d;
  mesh.box(0, -h / 2, 0, w, h, coreDepth, theme.housing);
  if (mount.mountStyle === "totem") {
    for (const hx of [-w * 0.36, w * 0.36]) {
      verticalPole(mesh, hx, -2.48, -h / 2, 0.032, "#4c545c");
      mesh.box(hx, -2.48, 0, 0.14, 0.04, 0.14, "#24282d");
    }
  } else if (mount.mountStyle === "poles") {
    // Two round brushed steel ceiling suspension poles (matching real Berlin S-Bahn screens).
    for (const hx of [-w * 0.30, w * 0.30]) verticalPole(mesh, hx, h / 2, h / 2 + 1.65, 0.032, "#59646d");
  } else {
    for (const hx of [-w * 0.34, w * 0.34]) mesh.box(hx, h / 2, 0, 0.028, 0.28, 0.028, theme.housing);
  }
  if (mount.hasCamera) addTopCamera(mesh, -w * 0.39, h / 2);

  const sides = mount.doubleSided !== false ? ([1, -1] as const) : ([1] as const);
  if (mount.layout === "db-lcd") {
    for (const dir of sides) drawDbLcdFace(mesh, mount, departures[0], dir);
  } else {
    const insetW = w - 0.06, insetH = h - 0.06;
    for (const dir of sides) {
      const faceZ = dir * (d / 2 + 0.003), textZ = dir * (d / 2 + 0.009), reverse = dir < 0;
      const xPos = (lx: number) => dir * lx;
      mesh.face(
        [[xPos(-insetW / 2), -insetH / 2, faceZ], [xPos(insetW / 2), -insetH / 2, faceZ],
          [xPos(insetW / 2), insetH / 2, faceZ], [xPos(-insetW / 2), insetH / 2, faceZ]],
        theme.face,
      );
      mesh.face(
        [[xPos(-insetW / 2), insetH / 2 - 0.04, faceZ + dir * 0.001], [xPos(insetW / 2), insetH / 2 - 0.04, faceZ + dir * 0.001],
          [xPos(insetW / 2), insetH / 2, faceZ + dir * 0.001], [xPos(-insetW / 2), insetH / 2, faceZ + dir * 0.001]],
        theme.headerBar,
      );
      const barY = -insetH / 2 + 0.025;
      for (let s = 0; s < 4; s++) {
        const bx0 = -insetW / 2 + 0.06 + s * (insetW - 0.12) * 0.25, bx1 = bx0 + (insetW - 0.12) * 0.21;
        mesh.face(
          [[xPos(bx0), barY, faceZ + dir * 0.001], [xPos(bx1), barY, faceZ + dir * 0.001],
            [xPos(bx1), barY + 0.022, faceZ + dir * 0.001], [xPos(bx0), barY + 0.022, faceZ + dir * 0.001]],
          theme.sectionBar,
        );
      }
      if (!departures.length) {
        drawSignLine(mesh, mount.spec.platformLabel, {
          x: 0, y: 0.01, z: textZ, height: Math.min(0.11, h * 0.24), width: insetW * 0.88,
          depth: 0, face: theme.emptyText, reverse,
        });
        continue;
      }
      const leftWidth = insetW * 0.59, rightWidth = insetW * 0.27;
      const leftCenter = -insetW / 2 + 0.045 + leftWidth / 2;
      const rightCenter = insetW / 2 - 0.045 - rightWidth / 2;
      departures.slice(0, 2).forEach((entry, rowIdx) => {
        const primary = rowIdx === 0;
        const rowH = primary ? Math.min(0.128, h * 0.30) : Math.min(0.096, h * 0.23);
        const rowY = primary ? h * 0.13 : -h * 0.17;
        const minText = formatDepartureMinutes(entry.remainingSeconds, entry.atPlatform, entry.status, theme.labels);
        const rightFace = entry.status === "cancelled" ? theme.cancelledText
          : entry.status === "delayed" ? theme.delayedText
            : primary ? theme.minuteText : theme.secondaryText;
        drawSignLine(mesh, `${entry.line} ${entry.destination}`, {
          x: xPos(leftCenter), y: rowY, z: textZ, height: rowH, width: leftWidth,
          depth: 0, face: primary ? theme.primaryText : theme.secondaryText, reverse,
        });
        drawSignLine(mesh, minText, {
          x: xPos(rightCenter), y: rowY, z: textZ, height: rowH * 0.92, width: rightWidth,
          depth: 0, face: rightFace, reverse,
        });
      });
    }
  }

  const reachY = mount.mountStyle === "totem" ? 2.65 : mount.mountStyle === "poles" ? h / 2 + 1.8 : h / 2 + 0.35;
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
  const face = selfLit("#f5f5ec");
  const topInk = "#162d54";
  // Large DB dark-blue station name board (3.40 m x 0.56 m) with crisp white upper strip on a round grey steel pole.
  verticalPole(mesh, 0, -2.95, -0.28, 0.056, "#6d747b");
  mesh.box(0, -0.30, 0, 3.40, 0.56, 0.15, "#162d54");
  mesh.box(0, 0.26, 0, 3.40, 0.16, 0.152, "#eaeae4");
  for (const dir of [1, -1] as const) {
    const rev = dir < 0;
    drawSignLine(mesh, "Berlin Friedrichstraße", {
      x: 0, y: -0.10, z: dir * 0.082, height: 0.215, width: 3.12, depth: 0, face, reverse: rev,
    });
    drawSignLine(mesh, "S-Bahn Berlin  BVG", {
      x: 0, y: 0.305, z: dir * 0.083, height: 0.082, width: 1.55, depth: 0, face: topInk, reverse: rev,
    });
  }
  return (stationNameSignMesh = boostSelfLitMesh(finishTintedMesh(mesh, 3.25), 1.9));
}

let exitSignTextMesh: CityMesh | undefined;
function berlinExitSignTextMesh(): CityMesh {
  if (exitSignTextMesh) return exitSignTextMesh;
  const mesh = cityMesh();
  const face = selfLit("#ffffff");
  for (const dir of [1, -1] as const) {
    const rev = dir < 0;
    const xPos = (lx: number) => dir * lx;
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
        mode: "boat", model: "boat", at: [...mount.at],
        heading: mount.heading, turn: [Math.cos(mount.heading), Math.sin(mount.heading)],
        scale: unit, step: 0, ink: INK, mesh,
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
        mode: "boat", model: "boat", at: [x, platY + 2.95 * unit, z],
        heading: stationYaw, turn: [Math.cos(stationYaw), Math.sin(stationYaw)],
        scale: unit, step: 0, ink: INK, mesh: nameMesh,
      });
    }
    const exitHeading = stationYaw + Math.PI / 2;
    for (const u of EXIT_SIGN_US) {
      const [x, , z] = stationPoint(u, SPINE_V, 0);
      out.push({
        id: `station-exit-sign/friedrichstrasse-${u}`,
        mode: "boat", model: "boat", at: [x, platY + 3.82 * unit, z],
        heading: exitHeading, turn: [Math.cos(exitHeading), Math.sin(exitHeading)],
        scale: unit, step: 0, ink: INK, mesh: exitMesh,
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
