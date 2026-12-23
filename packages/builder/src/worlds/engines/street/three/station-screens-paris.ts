// Paris Metro (Line 6 Bir-Hakeim/Dupleix/Passy & Line 5 viaduct) 2026 RATP SIEL
// departure displays with live digital clocks, navy/brown enamel station nameplates,
// blue conical pendant lamps and white shell platform seats placed strictly on platforms.
import { renderLook } from "../../../core/index.ts";
import { drawSignLine, type CityMesh, type Material, type TrafficInstance } from "../../../shared/three/index.ts";
import { orientedBox } from "../../../shared/layout/index.ts";
import type { CityMap, MapCover } from "../layout/city-map-data.ts";
import { CITY_UNIT } from "../layout/city-map-format.ts";
import { PLATFORM_OVER_TRACK } from "../layout/city-map-levels.ts";
import { ringCentre } from "../layout/city-map-plane.ts";
import { birHakeimLocalToWorld, worldToBirHakeimLocal } from "../layout/paris-bir-hakeim-track.ts";
import { cityTransit } from "../layout/city-transit-data.ts";
import { cityRailElevation } from "../layout/city-transit-elevation.ts";
import { platformBesideLine, platformStopIds } from "../layout/platform-stops.ts";
import {
  computePlatformDepartures, type PlatformDepartureSpec, type StationDeparture,
} from "../layout/station-departures.ts";
import { birHakeimHall } from "./station-place-paris.ts";
import {
  addBirdSpikes, addGlassReflection, addPlatformPosts, addTwinHangers, bevelBox, calibrateBoardMesh,
  cityMesh, createScreenCache, drawFaceDisc, drawFaceRect, drawFaceRing, liveRoofHeightAbove,
  resolveGroundPostSpot, roundPole, safePlatformSpot, selfLit, simClockParts, toBoardInstance,
  type ScreenPlacementRecord, type StationScreenContext,
} from "./station-screens-kit.ts";

// Depths in metres: `badge` and `glass` in front of the face, `text` in front of the board's middle plane at half its
// depth, `over` for text on a badge, `card` in front of a badge, and how far the casing stays behind (`recess`).
export const PARIS_SIEL_METRICS = {
  widthM: 1.18, heightM: 0.48, depthM: 0.14, screenFaceHeightM: 0.322, digitHeightM: 0.142,
  badge: 0.002, glass: 0.002, text: 0.007, over: 0, card: 0.001, divider: 0.005, recess: 0,
};
// The Detailed look draws the board at its photographed size, its layers far enough apart to stay steady up close.
const DETAILED_SIEL_METRICS: typeof PARIS_SIEL_METRICS = {
  widthM: 1.08, heightM: 0.44, depthM: 0.13, screenFaceHeightM: 0.295, digitHeightM: 0.132,
  badge: 0.006, glass: 0.004, text: 0.014, over: 0.002, card: 0.003, divider: 0.006, recess: 0.024,
};
const sielMetrics = () => renderLook() === "detailed" ? DETAILED_SIEL_METRICS : PARIS_SIEL_METRICS;

// The boards of the hall hang from its rafters, between the lamps and clear of the ribs and the stair wells (metres in the hall's frame).
const HALL_BOARDS = { s: [-6.87, 15.11], t: 4.9, roof: 4.76 };

const HEADER_PEARL = "#e0dcd2", NAVY_INK = "#192642", SCREEN_BLACK = "#0b0d10";
const CARD_WHITE = "#d0d8e2", AMBER_LED = "#ffc824", RED_ALERT = "#e04838";
const RATP_BLUE = "#1c3568", TOURIST_BROWN = "#7d522c", GALV_PIPE = "#6f777f";

const LINE_COLORS: Readonly<Record<string, { readonly bg: string; readonly ink: string; readonly code: string; readonly termini: readonly [string, string] }>> = {
  "line-m6": { bg: "#7ad892", ink: "#12161c", code: "6", termini: ["Étoile", "Nation"] },
  "line-m5": { bg: "#ff7e2e", ink: "#12161c", code: "5", termini: ["Pl. d'Italie", "Bobigny"] },
  "line-m1": { bg: "#ffcd00", ink: "#12161c", code: "1", termini: ["La Défense", "Vincennes"] },
};

const STATION_SUBTITLES: Readonly<Record<string, readonly [string, string]>> = {
  "bir-hakeim": ["Bir-Hakeim", "Tour Eiffel"],
  dupleix: ["Dupleix", ""],
  passy: ["Passy", ""],
  "quai-de-la-rapee": ["Quai de la Rapée", ""],
  "gare-d-austerlitz": ["Gare d'Austerlitz", ""],
};

const sielCache = createScreenCache(160);
const nameSignCache = new Map<string, CityMesh>();
const sortieSignCache = new Map<string, CityMesh>();
let lampCache: CityMesh | undefined;
let seatCache: CityMesh | undefined;

type ParisMountSpec =
  | { readonly mode: "ceiling"; readonly hangerLenM: number; readonly roofH: number }
  | { readonly mode: "ground"; readonly centerHeightM: number; readonly postHalfSpanM: number };

function formatSielDigit(entry: StationDeparture | undefined): { readonly text: string; readonly col: Material } {
  if (!entry) return { text: "--", col: selfLit("#9c8030") };
  if (entry.status === "cancelled") return { text: "X", col: selfLit(RED_ALERT) };
  if (entry.status === "delayed") return { text: `+${Math.max(1, entry.delayMinutes)}`, col: selfLit("#ff8e28") };
  // The display counts down to 1 and shows 0 only while the train stands at the platform.
  if (entry.atPlatform) return { text: "0", col: selfLit(AMBER_LED) };
  return { text: String(Math.min(99, Math.max(1, entry.minutes))), col: selfLit(AMBER_LED) };
}

function drawSielFace(
  mesh: CityMesh, lineId: string, directionLabel: string, departures: readonly StationDeparture[], simSecondsOfDay: number, dir: 1 | -1,
): void {
  const M = sielMetrics(), hw = M.widthM / 2, hh = M.heightM / 2;
  const lineMeta = LINE_COLORS[lineId] ?? LINE_COLORS["line-m6"]!;
  const reverse = dir < 0, xPos = (lx: number) => dir * lx;
  const faceZ = dir * (M.depthM / 2 + 0.002), badgeZ = faceZ + dir * M.badge, textZ = dir * (M.depthM / 2 + M.text);
  const headerH = 0.120, screenTop = hh - headerH, screenBot = -hh + 0.038;

  // Pearl-white enamel top header: (M) ring + solid line-color circle + dark-navy terminus.
  drawFaceRect(mesh, -hw, hw, screenTop, hh, faceZ, selfLit(HEADER_PEARL), dir);
  drawFaceRing(mesh, -hw + 0.115, screenTop + headerH * 0.50, badgeZ, 0.039, 0.047, 18, NAVY_INK, dir);
  drawSignLine(mesh, "M", { x: xPos(-hw + 0.115), y: screenTop + headerH * 0.28, z: textZ, height: 0.056, width: 0.056, depth: 0, face: NAVY_INK, reverse });
  drawFaceDisc(mesh, -hw + 0.235, screenTop + headerH * 0.50, badgeZ, 0.047, 18, selfLit(lineMeta.bg), dir);
  drawSignLine(mesh, lineMeta.code, { x: xPos(-hw + 0.235), y: screenTop + headerH * 0.25, z: textZ, height: 0.062, width: 0.052, depth: 0, face: lineMeta.ink, reverse });
  drawSignLine(mesh, directionLabel, { x: xPos(0.11), y: screenTop + headerH * 0.20, z: textZ, height: 0.072, width: M.widthM - 0.36, depth: 0, face: NAVY_INK, reverse });
  drawFaceRect(mesh, -hw, hw, -hh, screenBot, faceZ, selfLit(lineMeta.bg), dir);

  // Split 50/50 TFT display: jet-black countdown left + crisp white info card right.
  const splitX = -0.02;
  drawFaceRect(mesh, -hw + 0.014, splitX, screenBot + 0.008, screenTop - 0.006, faceZ, selfLit(SCREEN_BLACK), dir);
  drawFaceRect(mesh, splitX, hw - 0.014, screenBot + 0.008, screenTop - 0.006, faceZ, selfLit(CARD_WHITE), dir);
  addGlassReflection(mesh, -hw + 0.014, splitX, screenBot + 0.008, screenTop - 0.006, faceZ + dir * M.glass, dir, "#1c222a");

  const leftMid = (-hw + 0.014 + splitX) / 2, col1X = -hw + 0.165, col2X = splitX - 0.145;
  drawSignLine(mesh, "1er métro", { x: xPos(col1X), y: screenTop - 0.052, z: textZ, height: 0.030, width: 0.22, depth: 0, face: selfLit("#f4f8fc"), reverse });
  drawSignLine(mesh, "2e métro", { x: xPos(col2X), y: screenTop - 0.052, z: textZ, height: 0.030, width: 0.22, depth: 0, face: selfLit("#f4f8fc"), reverse });
  drawFaceRect(mesh, leftMid - 0.005, leftMid + 0.005, screenBot + 0.060, screenTop - 0.088, faceZ + dir * M.divider, selfLit("#f4f8fc"), dir);

  const d1 = formatSielDigit(departures[0]), d2 = formatSielDigit(departures[1]);
  drawSignLine(mesh, d1.text, { x: xPos(col1X), y: screenBot + 0.068, z: textZ, height: M.digitHeightM, width: 0.22, depth: 0, face: d1.col, reverse });
  drawSignLine(mesh, d2.text, { x: xPos(col2X), y: screenBot + 0.068, z: textZ, height: M.digitHeightM, width: 0.22, depth: 0, face: d2.col, reverse });

  // Top-right black digital clock box tracking simulation time to the second + [i] status card.
  const clock = simClockParts(simSecondsOfDay);
  const clkX0 = hw - 0.255, clkX1 = hw - 0.024, clkY0 = screenTop - 0.066, clkY1 = screenTop - 0.012;
  drawFaceRect(mesh, clkX0, clkX1, clkY0, clkY1, badgeZ, selfLit("#101318"), dir);
  drawSignLine(mesh, clock.hhmmss, { x: xPos((clkX0 + clkX1) / 2), y: clkY0 + 0.011, z: textZ + dir * M.over, height: 0.032, width: clkX1 - clkX0 - 0.02, depth: 0, face: selfLit(AMBER_LED), reverse });
  const ix0 = splitX + 0.030, iy0 = screenTop - 0.066;
  drawFaceRect(mesh, ix0, ix0 + 0.048, iy0, iy0 + 0.048, badgeZ, RATP_BLUE, dir);
  drawFaceRect(mesh, ix0 + 0.005, ix0 + 0.043, iy0 + 0.005, iy0 + 0.043, badgeZ + dir * M.card, selfLit(CARD_WHITE), dir);
  drawSignLine(mesh, "i", { x: xPos(ix0 + 0.024), y: iy0 + 0.010, z: textZ + dir * M.over, height: 0.030, width: 0.024, depth: 0, face: RATP_BLUE, reverse });

  const primary = departures[0];
  const lines = primary?.status === "cancelled" ? ["Train supprimé", "Prochain départ", "sur ce quai"]
    : primary?.status === "delayed" ? ["Trafic perturbé", `Retard +${Math.max(1, primary.delayMinutes)} min`, "Merci de patienter"]
      : primary?.atPlatform ? ["Train à quai", "Attention à la", "fermeture portes"]
        : ["Trafic normal", "sur la ligne"];
  const infoX = (splitX + hw - 0.014) / 2, infoW = hw - 0.014 - splitX - 0.05;
  lines.forEach((txt, idx) => drawSignLine(mesh, txt, { x: xPos(infoX), y: screenTop - 0.130 - idx * 0.062, z: textZ, height: 0.036, width: infoW, depth: 0, face: NAVY_INK, reverse }));
}

/** Builds a cached 2026 Paris RATP SIEL CityMesh tracking live train minutes and simulation clock. */
export function buildParisSielMesh(
  lineId: string, directionLabel: string, departures: readonly StationDeparture[], simSecondsOfDay: number,
  mount: ParisMountSpec = { mode: "ground", centerHeightM: 2.95, postHalfSpanM: 0.65 },
): CityMesh {
  const sec = Math.floor(((simSecondsOfDay % 86400) + 86400) % 86400);
  const mKey = mount.mode === "ceiling" ? `c:${mount.hangerLenM.toFixed(2)}` : `g:${mount.centerHeightM.toFixed(2)}:${mount.postHalfSpanM.toFixed(2)}`;
  const M = sielMetrics();
  const depKey = departures.map((d) => `${d.status}:${d.delayMinutes}:${d.atPlatform ? 0 : d.minutes}`).join(";");
  return sielCache.getOrBuild(`paris-siel::${M.widthM}::${lineId}::${directionLabel}::${mKey}::${sec}::${depKey}`, () => {
    const mesh = cityMesh();
    bevelBox(mesh, 0, -M.heightM / 2, 0, M.widthM, M.heightM, M.depthM - M.recess, 0.012, "#1c2026");
    for (const dir of [1, -1] as const) drawSielFace(mesh, lineId, directionLabel, departures, simSecondsOfDay, dir);
    if (mount.mode === "ceiling") {
      addTwinHangers(mesh, 0.34, M.heightM / 2, mount.hangerLenM, 0.018, GALV_PIPE, true);
      mesh.box(0, M.heightM / 2 + mount.hangerLenM - 0.02, 0, 0.92, 0.05, 0.06, "#4c545c");
    } else {
      addPlatformPosts(mesh, mount.postHalfSpanM, -mount.centerHeightM, -M.heightM / 2, M.heightM / 2, M.widthM / 2, 0.036, GALV_PIPE);
    }
    addBirdSpikes(mesh, -M.widthM / 2 + 0.04, M.widthM / 2 - 0.04, M.heightM / 2, 12);
    const rad = mount.mode === "ceiling" ? Math.max(1.85, M.heightM / 2 + mount.hangerLenM + 0.3) : Math.max(3.35, mount.centerHeightM + 0.4);
    return calibrateBoardMesh(mesh, rad, 1.18, 1.24);
  });
}

/** Builds an authentic RATP dark-navy (with brown tourist sub-band for Bir-Hakeim) enamel station sign. */
export function buildParisNameSignMesh(
  stationKey: string,
  mount: ParisMountSpec = { mode: "ground", centerHeightM: 2.95, postHalfSpanM: 0.84 },
): CityMesh {
  const mKey = mount.mode === "ceiling" ? `c:${mount.hangerLenM.toFixed(2)}` : `g:${mount.centerHeightM.toFixed(2)}:${mount.postHalfSpanM.toFixed(2)}`;
  const key = `${stationKey}::${mKey}`, cached = nameSignCache.get(key);
  if (cached) return cached;
  const [title, subtitle] = STATION_SUBTITLES[stationKey] ?? [stationKey, ""];
  const mesh = cityMesh(), w = 1.56, h = 0.54, d = 0.08;
  bevelBox(mesh, 0, -h / 2, 0, w, h, d, 0.010, RATP_BLUE);
  if (mount.mode === "ceiling") {
    addTwinHangers(mesh, 0.54, h / 2, mount.hangerLenM, 0.016, GALV_PIPE, false);
  } else {
    addPlatformPosts(mesh, mount.postHalfSpanM, -mount.centerHeightM, -h / 2, h / 2, w / 2, 0.034, GALV_PIPE);
  }
  for (const dir of [1, -1] as const) {
    const fz = dir * (d / 2 + 0.003), tz = dir * (d / 2 + 0.007), rev = dir < 0;
    if (subtitle) {
      drawFaceRect(mesh, -w / 2 + 0.01, w / 2 - 0.01, -h / 2 + 0.01, -0.09, fz, TOURIST_BROWN, dir);
      drawFaceRect(mesh, -w / 2 + 0.01, w / 2 - 0.01, -0.096, -0.084, fz + dir * 0.001, "#eef0f4", dir);
      drawSignLine(mesh, title, { x: 0, y: -0.02, z: tz, height: 0.195, width: w - 0.16, depth: 0, face: selfLit("#f5f7fa"), reverse: rev });
      drawSignLine(mesh, subtitle, { x: 0, y: -0.22, z: tz, height: 0.095, width: w - 0.30, depth: 0, face: selfLit("#f5f7fa"), reverse: rev });
    } else {
      drawFaceRect(mesh, -w / 2 + 0.02, w / 2 - 0.02, h / 2 - 0.032, h / 2 - 0.02, fz, "#eef0f4", dir);
      drawFaceRect(mesh, -w / 2 + 0.02, w / 2 - 0.02, -h / 2 + 0.02, -h / 2 + 0.032, fz, "#eef0f4", dir);
      drawSignLine(mesh, title, { x: 0, y: -0.095, z: tz, height: 0.185, width: w - 0.18, depth: 0, face: selfLit("#f5f7fa"), reverse: rev });
    }
  }
  const rad = mount.mode === "ceiling" ? Math.max(2.05, h / 2 + mount.hangerLenM + 0.3) : Math.max(3.35, mount.centerHeightM + 0.4);
  const built = calibrateBoardMesh(mesh, rad, 1.40, 1.05);
  nameSignCache.set(key, built);
  return built;
}

function buildParisSortieMesh(mount: ParisMountSpec): CityMesh {
  const mKey = mount.mode === "ceiling" ? `c:${mount.hangerLenM.toFixed(2)}` : `g:${mount.centerHeightM.toFixed(2)}:${mount.postHalfSpanM.toFixed(2)}`;
  const cached = sortieSignCache.get(mKey);
  if (cached) return cached;
  const mesh = cityMesh(), w = 0.96, h = 0.34, d = 0.09;
  bevelBox(mesh, 0, -h / 2, 0, w, h, d, 0.010, RATP_BLUE);
  if (mount.mode === "ceiling") {
    addTwinHangers(mesh, 0.30, h / 2, mount.hangerLenM, 0.016, GALV_PIPE, false);
  } else {
    addPlatformPosts(mesh, mount.postHalfSpanM, -mount.centerHeightM, -h / 2, h / 2, w / 2, 0.032, GALV_PIPE);
  }
  for (const dir of [1, -1] as const) {
    drawSignLine(mesh, "Sortie", { x: 0, y: -0.065, z: dir * (d / 2 + 0.007), height: 0.135, width: 0.72, depth: 0, face: selfLit("#f5f7fa"), reverse: dir < 0 });
  }
  const rad = mount.mode === "ceiling" ? Math.max(1.90, h / 2 + mount.hangerLenM + 0.3) : Math.max(3.25, mount.centerHeightM + 0.4);
  const built = calibrateBoardMesh(mesh, rad, 1.40, 1.05);
  sortieSignCache.set(mKey, built);
  return built;
}

function buildParisBluePendantLampMesh(): CityMesh {
  if (lampCache) return lampCache;
  const mesh = cityMesh();
  roundPole(mesh, 0, 0.12, 1.15, 0.015, "#565e66");
  bevelBox(mesh, 0, 0.06, 0, 0.44, 0.11, 0.44, 0.045, "#365578");
  mesh.box(0, 0.01, 0, 0.24, 0.06, 0.24, selfLit("#f2ecd8"));
  return (lampCache = calibrateBoardMesh(mesh, 1.30, 1.30, 1.02));
}

function buildParisShellSeatMesh(): CityMesh {
  if (seatCache) return seatCache;
  const mesh = cityMesh();
  bevelBox(mesh, 0, 0, 0, 1.72, 0.36, 0.44, 0.020, "#d8d6ce");
  for (const x of [-0.52, 0, 0.52]) {
    bevelBox(mesh, x, 0.36, -0.02, 0.44, 0.06, 0.38, 0.018, "#ecebe4");
    bevelBox(mesh, x, 0.41, 0.15, 0.44, 0.36, 0.055, 0.016, "#ecebe4");
  }
  return (seatCache = calibrateBoardMesh(mesh, 1.15, 1.15, 1.0));
}

interface ParisPlatformMount {
  readonly id: string; readonly lineId: string; readonly stationId: string; readonly directionLabel: string;
  readonly spec: PlatformDepartureSpec; readonly at: readonly [number, number, number]; readonly heading: number;
  readonly postPoints: readonly (readonly [number, number])[];
  readonly deckY: number; readonly mount: ParisMountSpec;
}

const parisLayoutCache = new WeakMap<CityMap, Map<string, {
  readonly siels: readonly ParisPlatformMount[];
  readonly signs: readonly { readonly id: string; readonly kind: "name" | "sortie"; readonly stationId: string; readonly at: readonly [number, number, number]; readonly heading: number; readonly postPoints: readonly (readonly [number, number])[]; readonly deckY: number; readonly mount: ParisMountSpec }[];
  readonly props: readonly { readonly id: string; readonly kind: "lamp" | "seat"; readonly at: readonly [number, number, number]; readonly heading: number }[];
}>>();

function resolveParisLayout(map: CityMap) {
  const hall = birHakeimHall(map), M = sielMetrics(), mode = `${M.widthM}:${hall ? "hall" : "map"}`;
  let byMode = parisLayoutCache.get(map);
  const cached = byMode?.get(mode);
  if (cached) return cached;
  const transit = cityTransit("paris"), elev = cityRailElevation(map), unit = 1 / CITY_UNIT;
  const siels: ParisPlatformMount[] = [];
  const signs: { readonly id: string; readonly kind: "name" | "sortie"; readonly stationId: string; readonly at: readonly [number, number, number]; readonly heading: number; readonly postPoints: readonly (readonly [number, number])[]; readonly deckY: number; readonly mount: ParisMountSpec }[] = [];
  const props: { readonly id: string; readonly kind: "lamp" | "seat"; readonly at: readonly [number, number, number]; readonly heading: number }[] = [];
  const used = new Set<MapCover>();

  for (const line of transit?.lines ?? []) {
    if (line.underground || (line.mode !== "subway" && line.mode !== "train")) continue;
    const serviceId = `line-${line.id}`, meta = LINE_COLORS[serviceId];
    if (!meta) continue;
    for (const stop of line.stops) {
      if (stop.edge) continue;
      const near = map.cover
        .filter((c) => c.kind === "platform" && c.rings[0] && !used.has(c))
        .map((c) => ({ c, d: Math.hypot(ringCentre(c.rings[0]!)[0] - stop.at[0], ringCentre(c.rings[0]!)[1] - stop.at[1]) }))
        .filter((x) => x.d < 30).sort((a, b) => a.d - b.d).slice(0, 2);
      near.forEach(({ c }, sideIdx) => {
        used.add(c);
        const ring = c.rings[0]!, { u, v, lo, hi } = orientedBox(ring);
        if ((hi[0] - lo[0]) * CITY_UNIT < 20 || (hi[1] - lo[1]) * CITY_UNIT < 2.6) return;
        const midT = (lo[1] + hi[1]) / 2, span = hi[0] - lo[0];
        const along = Math.atan2(u[1], u[0]), across = along + Math.PI / 2;
        const platY = elev.platformYAt(c) ?? (elev.trackYAt(stop.at[0], stop.at[1]) + PLATFORM_OVER_TRACK);
        const { forward } = platformBesideLine(line, ringCentre(ring)), dirLabel = meta.termini[forward ? 0 : 1];
        const stopIds = platformStopIds(line, stop.id, forward);
        const ptAt = (f: number): readonly [number, number] => [u[0] * (lo[0] + span * f) + v[0] * midT, u[1] * (lo[0] + span * f) + v[1] * midT];

        const isBirHakeim = stop.id === "bir-hakeim" ? hall : null;
        const heading = isBirHakeim ? Math.atan2(isBirHakeim.uz, isBirHakeim.ux) + Math.PI / 2 : across;
        // Where the line ends, no train ever leaves from the far side, so no board hangs there.
        const spots = !stopIds.length ? [] : isBirHakeim ? HALL_BOARDS.s.map((s) => birHakeimLocalToWorld(isBirHakeim, s,
          Math.sign(worldToBirHakeimLocal(isBirHakeim, ...ringCentre(ring))[1]) * HALL_BOARDS.t)) : [0.30, 0.70].map(ptAt);
        for (const [k, pt] of spots.entries()) {
          const roofH = isBirHakeim ? HALL_BOARDS.roof : liveRoofHeightAbove(map, pt, platY);
          if (roofH !== undefined) {
            const posts = safePlatformSpot(map, ring, pt, across, 0.34);
            if (!posts) continue;
            const centerH = isBirHakeim ? 3.04 : 3.22;
            const hangerLenM = Math.max(0.45, roofH - (centerH + M.heightM / 2) + 0.12);
            siels.push({
              id: `paris-siel-${line.id}-${stop.id}-p${sideIdx}-${k}`, lineId: serviceId, stationId: stop.id, directionLabel: dirLabel,
              spec: { stationId: `paris-${stop.id}`, platformLabel: dirLabel, stopIds, services: [serviceId], formatService: () => ({ line: `M${meta.code}`, destination: dirLabel }) },
              at: [pt[0], platY + centerH * unit, pt[1]], heading, postPoints: posts, deckY: platY,
              mount: { mode: "ceiling", hangerLenM, roofH },
            });
          } else {
            const gSpot = resolveGroundPostSpot(map, ring, pt, across, 0.65);
            if (!gSpot) continue;
            const centerH = 2.95;
            siels.push({
              id: `paris-siel-${line.id}-${stop.id}-p${sideIdx}-${k}`, lineId: serviceId, stationId: stop.id, directionLabel: dirLabel,
              spec: { stationId: `paris-${stop.id}`, platformLabel: dirLabel, stopIds, services: [serviceId], formatService: () => ({ line: `M${meta.code}`, destination: dirLabel }) },
              at: [pt[0], platY + centerH * unit, pt[1]], heading: across, postPoints: gSpot.posts, deckY: platY,
              mount: { mode: "ground", centerHeightM: centerH, postHalfSpanM: gSpot.halfSpanM },
            });
          }
        }
        if (!isBirHakeim) {
          const namePt = ptAt(0.50), nameRoof = liveRoofHeightAbove(map, namePt, platY);
          if (nameRoof !== undefined) {
            const namePosts = safePlatformSpot(map, ring, namePt, along, 0.54);
            if (namePosts) signs.push({ id: `paris-name-${stop.id}-p${sideIdx}`, kind: "name", stationId: stop.id, at: [namePt[0], platY + 3.30 * unit, namePt[1]], heading: along, postPoints: namePosts, deckY: platY, mount: { mode: "ceiling", hangerLenM: Math.max(0.45, nameRoof - 3.57 + 0.12), roofH: nameRoof } });
          } else {
            const gName = resolveGroundPostSpot(map, ring, namePt, along, 0.84);
            if (gName) signs.push({ id: `paris-name-${stop.id}-p${sideIdx}`, kind: "name", stationId: stop.id, at: [namePt[0], platY + 2.95 * unit, namePt[1]], heading: along, postPoints: gName.posts, deckY: platY, mount: { mode: "ground", centerHeightM: 2.95, postHalfSpanM: gName.halfSpanM } });
          }
          const sortPt = ptAt(0.16), sortRoof = liveRoofHeightAbove(map, sortPt, platY);
          if (sortRoof !== undefined) {
            const sortPosts = safePlatformSpot(map, ring, sortPt, across, 0.30);
            if (sortPosts) signs.push({ id: `paris-sortie-${stop.id}-p${sideIdx}`, kind: "sortie", stationId: stop.id, at: [sortPt[0], platY + 3.26 * unit, sortPt[1]], heading: across, postPoints: sortPosts, deckY: platY, mount: { mode: "ceiling", hangerLenM: Math.max(0.45, sortRoof - 3.43 + 0.12), roofH: sortRoof } });
          } else {
            const gSort = resolveGroundPostSpot(map, ring, sortPt, across, 0.54);
            if (gSort) signs.push({ id: `paris-sortie-${stop.id}-p${sideIdx}`, kind: "sortie", stationId: stop.id, at: [sortPt[0], platY + 2.95 * unit, sortPt[1]], heading: across, postPoints: gSort.posts, deckY: platY, mount: { mode: "ground", centerHeightM: 2.95, postHalfSpanM: gSort.halfSpanM } });
          }
          for (const [k, f] of [0.22, 0.42, 0.60, 0.80].entries()) {
            const pt = ptAt(f);
            if (!safePlatformSpot(map, ring, pt, along, 0)) continue;
            if (liveRoofHeightAbove(map, pt, platY) !== undefined) {
              props.push({ id: `paris-lamp-${stop.id}-p${sideIdx}-${k}`, kind: "lamp", at: [pt[0], platY + 3.55 * unit, pt[1]], heading: along });
            }
            if (k % 2 === 0) props.push({ id: `paris-seat-${stop.id}-p${sideIdx}-${k}`, kind: "seat", at: [pt[0], platY, pt[1]], heading: along });
          }
        }
      });
    }
  }
  const result = { siels, signs, props };
  if (!byMode) { byMode = new Map(); parisLayoutCache.set(map, byMode); }
  byMode.set(mode, result);
  return result;
}

/** Returns inspectable placement metadata for Paris elevated Metro SIEL screens and signs. */
export function parisStationPlacements(map: CityMap): ScreenPlacementRecord[] {
  const layout = resolveParisLayout(map), M = sielMetrics();
  return [
    ...layout.siels.map((m): ScreenPlacementRecord => ({
      id: m.id, departures: m.spec, cityId: "paris", kind: "screen", at: m.at, heading: m.heading,
      widthMetres: M.widthM, heightMetres: M.heightM, textHeightMetres: M.digitHeightM,
      surface: "platform", postPoints: m.postPoints, mountMode: m.mount.mode, deckY: m.deckY,
      ...(m.mount.mode === "ceiling" ? { roofHeightAboveDeckM: m.mount.roofH } : {}),
    })),
    ...layout.signs.map((s): ScreenPlacementRecord => {
      const [title, sub] = STATION_SUBTITLES[s.stationId] ?? [s.stationId, ""];
      return {
        id: s.id, cityId: "paris", kind: "sign", at: s.at, heading: s.heading,
        widthMetres: s.kind === "name" ? 1.56 : 0.96, heightMetres: s.kind === "name" ? 0.54 : 0.34,
        surface: "platform", postPoints: s.postPoints, mountMode: s.mount.mode, deckY: s.deckY,
        ...(s.mount.mode === "ceiling" ? { roofHeightAboveDeckM: s.mount.roofH } : {}),
        signTexts: s.kind === "name"
          ? [{ text: title, maxWidthM: 1.40, heightM: sub ? 0.195 : 0.185 }, ...(sub ? [{ text: sub, maxWidthM: 1.26, heightM: 0.095 }] : [])]
          : [{ text: "Sortie", maxWidthM: 0.72, heightM: 0.135 }],
      };
    }),
  ];
}

/** Exposes resolved Paris platform mounts for live terminus countdown verification. */
export function parisPlatformMountsForTest(map: CityMap) {
  return resolveParisLayout(map).siels.map((m) => ({ id: m.id, spec: m.spec }));
}

/** Builds all live TrafficInstance meshes for Paris Metro elevated viaduct stations. */
export function parisStationScreenInstances(ctx: StationScreenContext): TrafficInstance[] {
  const layout = resolveParisLayout(ctx.map), out: TrafficInstance[] = [];
  for (const m of layout.siels) {
    const deps = computePlatformDepartures(m.spec, ctx.services, ctx.vehicles, ctx.renderTick, ctx.tickSeconds, 2);
    out.push(toBoardInstance(`station-screen/${m.id}`, m.at, m.heading, buildParisSielMesh(m.lineId, m.directionLabel, deps, ctx.simSecondsOfDay, m.mount)));
  }
  for (const s of layout.signs) {
    const mesh = s.kind === "name" ? buildParisNameSignMesh(s.stationId, s.mount) : buildParisSortieMesh(s.mount);
    out.push(toBoardInstance(`station-sign/${s.id}`, s.at, s.heading, mesh));
  }
  const lampMesh = buildParisBluePendantLampMesh(), seatMesh = buildParisShellSeatMesh();
  for (const p of layout.props) out.push(toBoardInstance(`station-prop/${p.id}`, p.at, p.heading, p.kind === "lamp" ? lampMesh : seatMesh, false));
  return out;
}
