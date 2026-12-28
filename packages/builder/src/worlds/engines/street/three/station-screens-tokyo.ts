// Tokyo Station JR East (Yamanote JY, Keihin-Tohoku JK, Chuo JC) ATOS 3-color LED
// departure boards, live JR analog clocks, backlit Tokyo [JY 01] station signs,
// solid line-color track number boxes and Marunouchi/Yaesu yellow exit signs.
import { drawSignLine, type CityMesh, type Material, type TrafficInstance } from "../../../shared/three/index.ts";
import { orientedBox, pointInRing } from "../../../shared/layout/index.ts";
import type { CityMap } from "../layout/city-map-data.ts";
import { CITY_UNIT } from "../layout/city-map-format.ts";
import { GROUND_Y } from "../layout/city-map-levels.ts";
import type { Point2 } from "../layout/street-path-types.ts";
import { TS_PLAT_TOP_Y } from "../layout/tokyo-landmark-station-frame.ts";
import {
  computePlatformDepartures, formatDepartureMinutes,
  type PlatformDepartureSpec, type StationDeparture,
} from "../layout/station-departures.ts";
import {
  addBirdSpikes, addGlassReflection, addPlatformPosts, addPowerCable, addRecessedBezel, addTwinHangers,
  bevelBox, calibrateBoardMesh, cityMesh, createScreenCache, drawAnalogClockFace,
  drawFaceRect, formatDepartureClockTime, liveRoofHeightAbove, resolveGroundPostSpot,
  roundPole, safePlatformSpot, selfLit, toBoardInstance,
  type ScreenPlacementRecord, type StationScreenContext,
} from "./station-screens-kit.ts";

export const TOKYO_ATOS_METRICS = {
  widthM: 1.50, heightM: 0.48, depthM: 0.16, ledFaceHeightM: 0.33, rowTextHeightM: 0.072,
} as const;

const ATOS_CASE = "#1d2024", ATOS_HEADER = "#252a30", ATOS_LED_BG = "#080a0c";
const LED_GREEN = "#54f574", LED_AMBER = "#ffba22", LED_RED = "#ff4434";
const JR_LABELS = { arriving: "Approaching", minutesSuffix: "min", delayed: "Delayed", cancelled: "Cancelled" } as const;

interface JrTrackConfig {
  readonly trackNum: string; readonly code: string; readonly lineName: string; readonly color: string;
  readonly serviceId: string; readonly stopIds: readonly string[]; readonly dirLabel: string;
  readonly destFwd: string; readonly destRev: string; readonly leftStation: string; readonly rightStation: string;
}

const YAMANOTE = { code: "JY", lineName: "Yamanote Line", color: "#6cb82e", serviceId: "line-jr-jy", destFwd: "Shinagawa", destRev: "Ueno", leftStation: "Yurakucho", rightStation: "Kanda" } as const;
const KEIHIN_TOHOKU = { code: "JK", lineName: "Keihin-Tohoku", color: "#00a7e3", serviceId: "line-jr-jk", destFwd: "Ofuna", destRev: "Omiya", leftStation: "Yurakucho", rightStation: "Kanda" } as const;
const CHUO = { code: "JC", lineName: "Chuo Line Rapid", color: "#f15a22", serviceId: "line-jr-jc", dirLabel: "for Takao", destFwd: "Takao", destRev: "Shinjuku", leftStation: "Tokyo", rightStation: "Kanda" } as const;

/** The island platforms of tracks 1 to 6: a point on each and the tracks at its west and its east edge. */
const JR_ISLANDS: readonly { readonly on: Point2; readonly tracks: readonly [JrTrackConfig, JrTrackConfig] }[] = [
  { on: [-30.5, -3], tracks: [{ ...CHUO, trackNum: "1", stopIds: ["tokyo"] }, { ...CHUO, trackNum: "2", stopIds: [] }] },
  { on: [-23.7, -1.6], tracks: [{ ...KEIHIN_TOHOKU, trackNum: "3", stopIds: ["tokyo-r"], dirLabel: "for Omiya" }, { ...YAMANOTE, trackNum: "4", stopIds: ["tokyo-r"], dirLabel: "for Ueno" }] },
  { on: [-16.2, 0.7], tracks: [{ ...YAMANOTE, trackNum: "5", stopIds: ["tokyo"], dirLabel: "for Shinagawa" }, { ...KEIHIN_TOHOKU, trackNum: "6", stopIds: ["tokyo"], dirLabel: "for Ofuna" }] },
];
// Each track has its own board, this far from the middle of the platform.
const TRACK_SIDE_M = 1.35;

const atosCache = createScreenCache(160);
const clockCache = createScreenCache(120);
const nameSignCache = new Map<string, CityMesh>();
const trackBoxCache = new Map<string, CityMesh>();
const exitSignCache = new Map<string, CityMesh>();
let benchCache: CityMesh | undefined;

type TokyoMountSpec =
  | { readonly mode: "ceiling"; readonly hangerLenM: number; readonly roofH: number }
  | { readonly mode: "ground"; readonly centerHeightM: number; readonly postHalfSpanM: number };

function drawAtosFace(
  mesh: CityMesh, cfg: JrTrackConfig, departures: readonly StationDeparture[], simSecondsOfDay: number, dir: 1 | -1,
): void {
  const M = TOKYO_ATOS_METRICS, hw = M.widthM / 2, hh = M.heightM / 2;
  const reverse = dir < 0, xPos = (lx: number) => dir * lx;
  const faceZ = dir * (M.depthM / 2 - 0.014), textZ = dir * (M.depthM / 2 - 0.008), hdrBot = hh - 0.115;

  drawFaceRect(mesh, -hw + 0.02, hw - 0.02, hdrBot, hh - 0.014, faceZ + dir * 0.004, ATOS_HEADER, dir);
  drawFaceRect(mesh, -hw + 0.02, hw - 0.17, hdrBot, hdrBot + 0.018, faceZ + dir * 0.006, selfLit(cfg.color), dir);
  drawFaceRect(mesh, -hw + 0.045, -hw + 0.125, hdrBot + 0.026, hh - 0.026, faceZ + dir * 0.006, selfLit("#eef2ec"), dir);
  drawSignLine(mesh, cfg.code, { x: xPos(-hw + 0.085), y: hdrBot + 0.036, z: textZ + dir * 0.004, height: 0.042, width: 0.064, depth: 0, face: "#161a1e", reverse });
  drawSignLine(mesh, `${cfg.lineName}  ${cfg.dirLabel}`, { x: xPos(-0.08), y: hdrBot + 0.034, z: textZ + dir * 0.004, height: 0.046, width: 0.96, depth: 0, face: selfLit("#f0f4f8"), reverse });
  drawSignLine(mesh, cfg.trackNum, { x: xPos(hw - 0.095), y: hdrBot + 0.014, z: textZ + dir * 0.004, height: 0.082, width: 0.11, depth: 0, face: selfLit("#ffffff"), reverse });

  const lx0 = -hw + 0.028, lx1 = hw - 0.028, ly0 = -hh + 0.022, ly1 = hdrBot - 0.010;
  drawFaceRect(mesh, lx0, lx1, ly0, ly1, faceZ, selfLit(ATOS_LED_BG), dir);
  addGlassReflection(mesh, lx0, lx1, ly0, ly1, faceZ + dir * 0.002, dir, "#161c22");
  drawFaceRect(mesh, lx0 + 0.02, lx1 - 0.02, (ly0 + ly1) / 2 - 0.002, (ly0 + ly1) / 2 + 0.002, faceZ + dir * 0.002, "#1c2026", dir);

  if (!departures.length) {
    drawSignLine(mesh, `${cfg.lineName}  Tokyo`, { x: 0, y: (ly0 + ly1) / 2 - 0.035, z: textZ, height: M.rowTextHeightM, width: 1.25, depth: 0, face: selfLit(LED_GREEN), reverse });
    return;
  }

  departures.slice(0, 2).forEach((entry, idx) => {
    const rowY = idx === 0 ? ly1 - 0.115 : ly0 + 0.045;
    const depClock = formatDepartureClockTime(simSecondsOfDay, entry.remainingSeconds);
    const minStr = formatDepartureMinutes(entry.remainingSeconds, entry.atPlatform, entry.status, JR_LABELS);
    const statusCol: Material = entry.status === "cancelled" || entry.atPlatform ? selfLit(LED_RED) : entry.status === "delayed" ? selfLit("#ff6b35") : selfLit(LED_AMBER);
    drawSignLine(mesh, entry.line, { x: xPos(-hw + 0.14), y: rowY, z: textZ, height: M.rowTextHeightM, width: 0.18, depth: 0, face: selfLit(LED_GREEN), reverse });
    drawSignLine(mesh, depClock, { x: xPos(-hw + 0.36), y: rowY, z: textZ, height: M.rowTextHeightM, width: 0.22, depth: 0, face: selfLit(LED_AMBER), reverse });
    drawSignLine(mesh, entry.destination, { x: xPos(0.06), y: rowY, z: textZ, height: M.rowTextHeightM, width: 0.50, depth: 0, face: entry.status === "cancelled" ? selfLit(LED_RED) : selfLit(LED_GREEN), reverse });
    drawSignLine(mesh, minStr, { x: xPos(hw - 0.20), y: rowY, z: textZ, height: M.rowTextHeightM * 0.90, width: 0.32, depth: 0, face: statusCol, reverse });
  });
}

/** Builds a cached Tokyo JR East ATOS 3-color LED departure board CityMesh. */
export function buildTokyoAtosMesh(
  cfg: JrTrackConfig, departures: readonly StationDeparture[], simSecondsOfDay: number,
  mount: TokyoMountSpec = { mode: "ceiling", hangerLenM: 1.55, roofH: 4.5 },
): CityMesh {
  const minBucket = Math.floor(simSecondsOfDay / 60);
  const mKey = mount.mode === "ceiling" ? `c:${mount.hangerLenM.toFixed(2)}` : `g:${mount.centerHeightM.toFixed(2)}:${mount.postHalfSpanM.toFixed(2)}`;
  const depKey = departures.map((d) => `${d.line}|${d.destination}|${d.status}|${formatDepartureMinutes(d.remainingSeconds, d.atPlatform, d.status, JR_LABELS)}`).join(";");
  return atosCache.getOrBuild(`tokyo-atos::${cfg.trackNum}::${cfg.code}::${mKey}::${minBucket}::${depKey}`, () => {
    const M = TOKYO_ATOS_METRICS, hw = M.widthM / 2, hh = M.heightM / 2, mesh = cityMesh();
    mesh.box(0, -hh, 0, M.widthM, M.heightM, M.depthM - 0.032, ATOS_CASE);
    addRecessedBezel(mesh, 0, M.widthM, M.heightM, M.depthM, 0.016, 0.020, 0.024, 0.024, ATOS_CASE);
    for (const dir of [1, -1] as const) drawAtosFace(mesh, cfg, departures, simSecondsOfDay, dir);
    if (mount.mode === "ceiling") {
      addTwinHangers(mesh, 0.48, hh, mount.hangerLenM, 0.020, "#687078", true);
    } else {
      addPlatformPosts(mesh, mount.postHalfSpanM, -mount.centerHeightM, -hh, hh, hw, 0.036, "#687078");
    }
    addBirdSpikes(mesh, -hw + 0.05, hw - 0.05, hh, 12);
    const rad = mount.mode === "ceiling" ? Math.max(2.35, hh + mount.hangerLenM + 0.3) : Math.max(3.35, mount.centerHeightM + 0.4);
    return calibrateBoardMesh(mesh, rad, 1.22, 1.26);
  });
}

/** Builds a live double-sided JR East Seiko/Citizen station clock tracking simulation time to the second. */
export function buildTokyoClockMesh(
  simSecondsOfDay: number,
  mount: TokyoMountSpec = { mode: "ceiling", hangerLenM: 1.55, roofH: 4.5 },
): CityMesh {
  const sec = Math.floor(((simSecondsOfDay % 86400) + 86400) % 86400);
  const mKey = mount.mode === "ceiling" ? `c:${mount.hangerLenM.toFixed(2)}` : `g:${mount.centerHeightM.toFixed(2)}`;
  return clockCache.getOrBuild(`tokyo-clock::${mKey}::${sec}`, () => {
    const mesh = cityMesh();
    bevelBox(mesh, 0, -0.23, 0, 0.46, 0.46, 0.14, 0.045, "#2d3238");
    if (mount.mode === "ceiling") {
      roundPole(mesh, 0, 0.23, 0.23 + mount.hangerLenM, 0.022, "#6a727a");
      addPowerCable(mesh, 0, 0.25, 0.23 + mount.hangerLenM - 0.05, -0.028);
    } else {
      roundPole(mesh, 0, -mount.centerHeightM, -0.23, 0.036, "#6a727a");
      mesh.box(0, -mount.centerHeightM, 0, 0.14, 0.04, 0.14, "#24282e");
    }
    for (const dir of [1, -1] as const) drawAnalogClockFace(mesh, 0, 0, dir * 0.073, 0.20, simSecondsOfDay, "jr", dir);
    const rad = mount.mode === "ceiling" ? Math.max(1.95, 0.23 + mount.hangerLenM + 0.3) : Math.max(3.25, mount.centerHeightM + 0.3);
    return calibrateBoardMesh(mesh, rad, 1.35, 1.05);
  });
}

/** Builds an authentic backlit opal-white Tokyo [JY 01] station name sign with green directional arrow band. */
export function buildTokyoStationNameSignMesh(cfg: JrTrackConfig, mount: TokyoMountSpec = { mode: "ceiling", hangerLenM: 1.55, roofH: 4.5 }): CityMesh {
  const mKey = mount.mode === "ceiling" ? `c:${mount.hangerLenM.toFixed(2)}` : `g:${mount.centerHeightM.toFixed(2)}:${mount.postHalfSpanM.toFixed(2)}`;
  const key = `${cfg.code}-${cfg.trackNum}::${mKey}`, cached = nameSignCache.get(key);
  if (cached) return cached;
  const mesh = cityMesh(), w = 1.72, h = 0.52, d = 0.14;
  bevelBox(mesh, 0, -h / 2, 0, w, h, d, 0.012, "#24282e");
  if (mount.mode === "ceiling") {
    addTwinHangers(mesh, 0.58, h / 2, mount.hangerLenM, 0.020, "#687078", false);
  } else {
    addPlatformPosts(mesh, mount.postHalfSpanM, -mount.centerHeightM, -h / 2, h / 2, w / 2, 0.036, "#687078");
  }
  for (const dir of [1, -1] as const) {
    const fz = dir * (d / 2 + 0.002), tz = dir * (d / 2 + 0.007), rev = dir < 0, xPos = (lx: number) => dir * lx;
    drawFaceRect(mesh, -w / 2 + 0.025, w / 2 - 0.025, -h / 2 + 0.025, h / 2 - 0.025, fz, selfLit("#e4e8e2"), dir);
    drawFaceRect(mesh, -w / 2 + 0.025, w / 2 - 0.14, -0.095, -0.005, fz + dir * 0.002, selfLit(cfg.color), dir);
    const ax0 = w / 2 - 0.14, ax1 = w / 2 - 0.035;
    mesh.face(dir > 0 ? [[xPos(ax0), -0.105, fz + dir * 0.002], [xPos(ax1), -0.050, fz + dir * 0.002], [xPos(ax0), 0.005, fz + dir * 0.002]]
      : [[xPos(ax0), 0.005, fz + dir * 0.002], [xPos(ax1), -0.050, fz + dir * 0.002], [xPos(ax0), -0.105, fz + dir * 0.002]], selfLit(cfg.color), 1);
    drawFaceRect(mesh, -0.46, -0.32, 0.02, 0.19, fz + dir * 0.002, cfg.color, dir);
    drawFaceRect(mesh, -0.445, -0.335, 0.035, 0.14, fz + dir * 0.003, selfLit("#f0f2ee"), dir);
    drawFaceRect(mesh, -0.46, -0.32, 0.14, 0.19, fz + dir * 0.003, "#14181c", dir);
    drawSignLine(mesh, "TYO", { x: xPos(-0.39), y: 0.148, z: tz, height: 0.032, width: 0.11, depth: 0, face: selfLit("#ffffff"), reverse: rev });
    drawSignLine(mesh, `${cfg.code}01`, { x: xPos(-0.39), y: 0.052, z: tz, height: 0.058, width: 0.10, depth: 0, face: "#14181c", reverse: rev });
    drawSignLine(mesh, "TOKYO", { x: xPos(0.08), y: 0.045, z: tz, height: 0.125, width: 0.66, depth: 0, face: "#14181c", reverse: rev });
    drawSignLine(mesh, cfg.leftStation, { x: xPos(-0.56), y: -0.205, z: tz, height: 0.068, width: 0.44, depth: 0, face: "#1c2026", reverse: rev });
    drawSignLine(mesh, "Tokyo", { x: 0, y: -0.215, z: tz, height: 0.085, width: 0.36, depth: 0, face: "#14181c", reverse: rev });
    drawSignLine(mesh, cfg.rightStation, { x: xPos(0.56), y: -0.205, z: tz, height: 0.068, width: 0.40, depth: 0, face: "#1c2026", reverse: rev });
  }
  const rad = mount.mode === "ceiling" ? Math.max(2.35, h / 2 + mount.hangerLenM + 0.3) : Math.max(3.35, mount.centerHeightM + 0.4);
  const built = calibrateBoardMesh(mesh, rad, 1.35, 1.04);
  nameSignCache.set(key, built);
  return built;
}

function buildTokyoTrackBoxMesh(cfg: JrTrackConfig, mount: TokyoMountSpec): CityMesh {
  const mKey = mount.mode === "ceiling" ? `c:${mount.hangerLenM.toFixed(2)}` : `g:${mount.centerHeightM.toFixed(2)}:${mount.postHalfSpanM.toFixed(2)}`;
  const key = `${cfg.code}-${cfg.trackNum}::${mKey}`, cached = trackBoxCache.get(key);
  if (cached) return cached;
  const mesh = cityMesh(), w = 1.42, h = 0.42, d = 0.14;
  bevelBox(mesh, 0, -h / 2, 0, w, h, d, 0.012, "#24282e");
  if (mount.mode === "ceiling") {
    addTwinHangers(mesh, 0.46, h / 2, mount.hangerLenM, 0.018, "#687078", false);
  } else {
    addPlatformPosts(mesh, mount.postHalfSpanM, -mount.centerHeightM, -h / 2, h / 2, w / 2, 0.034, "#687078");
  }
  for (const dir of [1, -1] as const) {
    const fz = dir * (d / 2 + 0.002), tz = dir * (d / 2 + 0.007), rev = dir < 0, xPos = (lx: number) => dir * lx;
    drawFaceRect(mesh, -w / 2 + 0.02, w / 2 - 0.02, -h / 2 + 0.02, h / 2 - 0.02, fz, selfLit(cfg.color), dir);
    drawFaceRect(mesh, 0.14, 0.34, -0.09, 0.11, fz + dir * 0.002, selfLit("#f4f6f2"), dir);
    drawSignLine(mesh, cfg.code, { x: xPos(0.24), y: -0.05, z: tz, height: 0.11, width: 0.16, depth: 0, face: "#161a1e", reverse: rev });
    drawSignLine(mesh, cfg.trackNum, { x: xPos(0.52), y: -0.14, z: tz, height: 0.27, width: 0.24, depth: 0, face: selfLit("#ffffff"), reverse: rev });
    drawSignLine(mesh, cfg.lineName, { x: xPos(-0.28), y: 0.02, z: tz, height: 0.092, width: 0.72, depth: 0, face: selfLit("#ffffff"), reverse: rev });
    drawSignLine(mesh, cfg.dirLabel, { x: xPos(-0.28), y: -0.11, z: tz, height: 0.072, width: 0.72, depth: 0, face: selfLit("#f2f6ee"), reverse: rev });
  }
  const rad = mount.mode === "ceiling" ? Math.max(2.25, h / 2 + mount.hangerLenM + 0.3) : Math.max(3.25, mount.centerHeightM + 0.4);
  const built = calibrateBoardMesh(mesh, rad, 1.45, 1.06);
  trackBoxCache.set(key, built);
  return built;
}

function buildTokyoExitSignMesh(mount: TokyoMountSpec): CityMesh {
  const mKey = mount.mode === "ceiling" ? `c:${mount.hangerLenM.toFixed(2)}` : `g:${mount.centerHeightM.toFixed(2)}:${mount.postHalfSpanM.toFixed(2)}`;
  const cached = exitSignCache.get(mKey);
  if (cached) return cached;
  const mesh = cityMesh(), w = 1.45, h = 0.42, d = 0.12;
  bevelBox(mesh, 0, -h / 2, 0, w, h, d, 0.010, "#24282e");
  if (mount.mode === "ceiling") {
    addTwinHangers(mesh, 0.46, h / 2, mount.hangerLenM, 0.018, "#687078", false);
  } else {
    addPlatformPosts(mesh, mount.postHalfSpanM, -mount.centerHeightM, -h / 2, h / 2, w / 2, 0.034, "#687078");
  }
  for (const dir of [1, -1] as const) {
    const fz = dir * (d / 2 + 0.002), tz = dir * (d / 2 + 0.007), rev = dir < 0;
    drawFaceRect(mesh, -w / 2 + 0.02, w / 2 - 0.02, -h / 2 + 0.02, h / 2 - 0.02, fz, selfLit("#e8c200"), dir);
    drawSignLine(mesh, "Marunouchi Exit", { x: 0, y: 0.02, z: tz, height: 0.105, width: 1.24, depth: 0, face: "#161a1e", reverse: rev });
    drawSignLine(mesh, "Yaesu Central", { x: 0, y: -0.11, z: tz, height: 0.082, width: 1.10, depth: 0, face: "#161a1e", reverse: rev });
  }
  const rad = mount.mode === "ceiling" ? Math.max(2.20, h / 2 + mount.hangerLenM + 0.3) : Math.max(3.25, mount.centerHeightM + 0.4);
  const built = calibrateBoardMesh(mesh, rad, 1.35, 1.04);
  exitSignCache.set(mKey, built);
  return built;
}

function buildTokyoBenchMesh(): CityMesh {
  if (benchCache) return benchCache;
  const mesh = cityMesh();
  for (const x of [-0.68, 0.68]) roundPole(mesh, x, 0, 0.42, 0.026, "#7c848c");
  bevelBox(mesh, 0, 0.40, 0, 1.85, 0.05, 0.44, 0.014, "#b8bec4");
  bevelBox(mesh, 0, 0.64, 0.18, 1.80, 0.22, 0.035, 0.010, "#c8ced4");
  return (benchCache = calibrateBoardMesh(mesh, 1.20, 1.15, 1.0));
}

interface TokyoAtosMount {
  readonly id: string; readonly cfg: JrTrackConfig; readonly spec: PlatformDepartureSpec;
  readonly at: readonly [number, number, number]; readonly heading: number; readonly postPoints: readonly (readonly [number, number])[];
  readonly deckY: number; readonly mount: TokyoMountSpec;
}

const tokyoLayoutCache = new WeakMap<CityMap, {
  readonly boards: readonly TokyoAtosMount[];
  readonly clocks: readonly { readonly id: string; readonly at: readonly [number, number, number]; readonly heading: number; readonly postPoints: readonly (readonly [number, number])[]; readonly deckY: number; readonly mount: TokyoMountSpec }[];
  readonly signs: readonly { readonly id: string; readonly kind: "name" | "track" | "exit"; readonly cfg: JrTrackConfig; readonly at: readonly [number, number, number]; readonly heading: number; readonly postPoints: readonly (readonly [number, number])[]; readonly deckY: number; readonly mount: TokyoMountSpec }[];
  readonly benches: readonly { readonly id: string; readonly at: readonly [number, number, number]; readonly heading: number }[];
}>();

/** Where a line across a platform at `s` along its axis enters and leaves the ring. */
function widthAt(ring: readonly Point2[], u: Point2, v: Point2, s: number): readonly [number, number] {
  let from = Infinity, to = -Infinity;
  ring.forEach((a, i) => {
    const b = ring[(i + 1) % ring.length]!, sa = a[0] * u[0] + a[1] * u[1] - s, sb = b[0] * u[0] + b[1] * u[1] - s;
    if (sa <= 0 === sb <= 0) return;
    const f = sa / (sa - sb), t = (a[0] + (b[0] - a[0]) * f) * v[0] + (a[1] + (b[1] - a[1]) * f) * v[1];
    from = Math.min(from, t); to = Math.max(to, t);
  });
  return [from, to];
}

function resolveTokyoLayout(map: CityMap) {
  const cached = tokyoLayoutCache.get(map);
  if (cached) return cached;
  const unit = 1 / CITY_UNIT, platY = GROUND_Y + TS_PLAT_TOP_Y;
  const boardH = 3.05, signH = 3.12;

  const boards: TokyoAtosMount[] = [];
  const clocks: { readonly id: string; readonly at: readonly [number, number, number]; readonly heading: number; readonly postPoints: readonly (readonly [number, number])[]; readonly deckY: number; readonly mount: TokyoMountSpec }[] = [];
  const signs: { readonly id: string; readonly kind: "name" | "track" | "exit"; readonly cfg: JrTrackConfig; readonly at: readonly [number, number, number]; readonly heading: number; readonly postPoints: readonly (readonly [number, number])[]; readonly deckY: number; readonly mount: TokyoMountSpec }[] = [];
  const benches: { readonly id: string; readonly at: readonly [number, number, number]; readonly heading: number }[] = [];

  JR_ISLANDS.forEach(({ on, tracks }, pIdx) => {
    const ring = map.cover.find((c) => c.kind === "platform" && pointInRing(on, c.rings[0]!))?.rings[0];
    if (!ring) return;
    const { u, v, lo, hi } = orientedBox(ring), span = hi[0] - lo[0], east = v[0] > 0 ? 1 : -1;
    const along = Math.atan2(u[1], u[0]), across = along + Math.PI / 2;
    // The platforms bend and narrow with their tracks, so the middle is taken where the thing hangs.
    const ptAt = (frac: number, side = 0): readonly [number, number] => {
      const s = lo[0] + span * frac, [from, to] = widthAt(ring, u, v, s), t = (from + to) / 2 + side * east * TRACK_SIDE_M * unit;
      return [u[0] * s + v[0] * t, u[1] * s + v[1] * t];
    };

    for (const [k, frac] of [0.28, 0.54, 0.78].entries()) for (const [t, cfg] of tracks.entries()) {
      if (!cfg.stopIds.length) continue; // No board hangs where no train of the map ever leaves.
      const pt = ptAt(frac, t ? 1 : -1), roofH = liveRoofHeightAbove(map, pt, platY);
      const board = {
        id: `tokyo-atos-${cfg.trackNum}-${k}`, cfg, heading: across, deckY: platY,
        spec: { stationId: "tokyo-station", platformLabel: `Track ${cfg.trackNum}`, stopIds: cfg.stopIds, services: [cfg.serviceId], formatService: (_s: string, sid: string) => ({ line: cfg.code, destination: sid.endsWith("-r") ? cfg.destRev : cfg.destFwd }) },
      };
      if (roofH !== undefined) {
        const posts = safePlatformSpot(map, ring, pt, across, 0.48);
        if (posts) boards.push({ ...board, at: [pt[0], platY + boardH * unit, pt[1]], postPoints: posts, mount: { mode: "ceiling", hangerLenM: Math.max(0.5, roofH - (boardH + TOKYO_ATOS_METRICS.heightM / 2) + 0.15), roofH } });
      } else {
        const gSpot = resolveGroundPostSpot(map, ring, pt, across, 0.82);
        if (gSpot) boards.push({ ...board, at: [pt[0], platY + 2.95 * unit, pt[1]], postPoints: gSpot.posts, mount: { mode: "ground", centerHeightM: 2.95, postHalfSpanM: gSpot.halfSpanM } });
      }
    }
    const addSign = (id: string, kind: "name" | "track" | "exit", cfg: JrTrackConfig, frac: number, side: number, hdg: number, ceilSpan: number, gSpan: number, hh: number) => {
      const pt = ptAt(frac, side), roofH = liveRoofHeightAbove(map, pt, platY);
      if (roofH !== undefined) {
        const posts = safePlatformSpot(map, ring, pt, hdg, ceilSpan);
        if (posts) signs.push({ id, kind, cfg, at: [pt[0], platY + signH * unit, pt[1]], heading: hdg, postPoints: posts, deckY: platY, mount: { mode: "ceiling", hangerLenM: Math.max(0.5, roofH - (signH + hh) + 0.15), roofH } });
      } else {
        const gSpot = resolveGroundPostSpot(map, ring, pt, hdg, gSpan);
        if (gSpot) signs.push({ id, kind, cfg, at: [pt[0], platY + 2.95 * unit, pt[1]], heading: hdg, postPoints: gSpot.posts, deckY: platY, mount: { mode: "ground", centerHeightM: 2.95, postHalfSpanM: gSpot.halfSpanM } });
      }
    };
    addSign(`tokyo-name-p${pIdx}`, "name", tracks[0], 0.42, 0, along, 0.58, 0.92, 0.26);
    for (const [t, cfg] of tracks.entries()) addSign(`tokyo-track-${cfg.trackNum}`, "track", cfg, 0.36, t ? 1 : -1, across, 0.46, 0.78, 0.21);
    addSign(`tokyo-exit-p${pIdx}`, "exit", tracks[0], 0.66, 0, across, 0.46, 0.78, 0.21);
    const cPt = ptAt(0.48), cPosts = safePlatformSpot(map, ring, cPt, across, 0);
    if (cPosts) {
      const cRoof = liveRoofHeightAbove(map, cPt, platY);
      const cMount: TokyoMountSpec = cRoof !== undefined
        ? { mode: "ceiling", hangerLenM: Math.max(0.5, cRoof - (signH + 0.23) + 0.15), roofH: cRoof }
        : { mode: "ground", centerHeightM: 2.95, postHalfSpanM: 0 };
      clocks.push({ id: `tokyo-clock-p${pIdx}`, at: [cPt[0], platY + (cMount.mode === "ceiling" ? signH : 2.95) * unit, cPt[1]], heading: across, postPoints: cPosts, deckY: platY, mount: cMount });
    }
    const bPt = ptAt(0.60);
    if (safePlatformSpot(map, ring, bPt, along, 0)) benches.push({ id: `tokyo-bench-p${pIdx}`, at: [bPt[0], platY, bPt[1]], heading: along });
  });

  const result = { boards, clocks, signs, benches };
  tokyoLayoutCache.set(map, result);
  return result;
}

/** Returns inspectable placement metadata for Tokyo Station ATOS screens, clocks and signs. */
export function tokyoStationPlacements(map: CityMap): ScreenPlacementRecord[] {
  const layout = resolveTokyoLayout(map), M = TOKYO_ATOS_METRICS;
  return [
    ...layout.boards.map((m): ScreenPlacementRecord => ({
      id: m.id, departures: m.spec, cityId: "tokyo", kind: "screen", at: m.at, heading: m.heading,
      widthMetres: M.widthM, heightMetres: M.heightM, textHeightMetres: M.rowTextHeightM,
      surface: "platform", postPoints: m.postPoints, mountMode: m.mount.mode, deckY: m.deckY,
      ...(m.mount.mode === "ceiling" ? { roofHeightAboveDeckM: m.mount.roofH } : {}),
    })),
    ...layout.clocks.map((c): ScreenPlacementRecord => ({
      id: c.id, cityId: "tokyo", kind: "clock", at: c.at, heading: c.heading, widthMetres: 0.46, heightMetres: 0.46,
      surface: "platform", postPoints: c.postPoints, mountMode: c.mount.mode, deckY: c.deckY,
      ...(c.mount.mode === "ceiling" ? { roofHeightAboveDeckM: c.mount.roofH } : {}),
    })),
    ...layout.signs.map((s): ScreenPlacementRecord => ({
      id: s.id, cityId: "tokyo", kind: "sign", at: s.at, heading: s.heading,
      widthMetres: s.kind === "name" ? 1.72 : 1.42, heightMetres: s.kind === "name" ? 0.52 : 0.42,
      surface: "platform", postPoints: s.postPoints, mountMode: s.mount.mode, deckY: s.deckY,
      ...(s.mount.mode === "ceiling" ? { roofHeightAboveDeckM: s.mount.roofH } : {}),
      signTexts: s.kind === "name"
        ? [{ text: "TOKYO", maxWidthM: 0.66, heightM: 0.125 }, { text: s.cfg.leftStation, maxWidthM: 0.44, heightM: 0.068 }, { text: s.cfg.rightStation, maxWidthM: 0.40, heightM: 0.068 }]
        : s.kind === "exit"
          ? [{ text: "Marunouchi Exit", maxWidthM: 1.24, heightM: 0.105 }, { text: "Yaesu Central", maxWidthM: 1.10, heightM: 0.082 }]
          : [{ text: s.cfg.lineName, maxWidthM: 0.72, heightM: 0.092 }, { text: s.cfg.dirLabel, maxWidthM: 0.72, heightM: 0.072 }],
    })),
  ];
}

/** Builds all live TrafficInstance meshes for Tokyo Station JR East platforms. */
export function tokyoStationScreenInstances(ctx: StationScreenContext): TrafficInstance[] {
  const layout = resolveTokyoLayout(ctx.map), out: TrafficInstance[] = [];
  for (const m of layout.boards) {
    const deps = computePlatformDepartures(m.spec, ctx.services, ctx.vehicles, ctx.renderTick, ctx.tickSeconds, 2);
    out.push(toBoardInstance(`station-screen/${m.id}`, m.at, m.heading, buildTokyoAtosMesh(m.cfg, deps, ctx.simSecondsOfDay, m.mount)));
  }
  for (const c of layout.clocks) out.push(toBoardInstance(`station-clock/${c.id}`, c.at, c.heading, buildTokyoClockMesh(ctx.simSecondsOfDay, c.mount)));
  for (const s of layout.signs) {
    const mesh = s.kind === "name" ? buildTokyoStationNameSignMesh(s.cfg, s.mount) : s.kind === "track" ? buildTokyoTrackBoxMesh(s.cfg, s.mount) : buildTokyoExitSignMesh(s.mount);
    out.push(toBoardInstance(`station-sign/${s.id}`, s.at, s.heading, mesh));
  }
  const benchMesh = buildTokyoBenchMesh();
  for (const b of layout.benches) out.push(toBoardInstance(`station-prop/${b.id}`, b.at, b.heading, benchMesh, false));
  return out;
}
