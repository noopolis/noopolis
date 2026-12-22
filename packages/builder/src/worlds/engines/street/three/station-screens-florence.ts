// Firenze Santa Maria Novella (RFI Solari di Udine platform boards with built-in
// live analog clocks, Vietato Fumare strips, white track boxes and green bins) plus
// live GEST Tramvia T1/T2 amber LED arrival boards at Valfonda & Alamanni SMN stops.
import { drawSignLine, type CityMesh, type Material, type TrafficInstance } from "../../../shared/three/index.ts";
import { orientedBox } from "../../../shared/layout/index.ts";
import type { CityMap, MapCover } from "../layout/city-map-data.ts";
import { CITY_UNIT } from "../layout/city-map-format.ts";
import { GROUND_Y, RAILWAY_PLATFORM_Y } from "../layout/city-map-levels.ts";
import { departureAt } from "../layout/city-map-trains.ts";
import { cityTransit } from "../layout/city-transit-data.ts";
import {
  computePlatformDepartures, type PlatformDepartureSpec, type StationDeparture,
} from "../layout/station-departures.ts";
import type { SceneryTrain } from "../layout/street-router-types.ts";
import {
  addBirdSpikes, addGlassReflection, addPlatformPosts, addRecessedBezel, addTwinHangers, bevelBox,
  calibrateBoardMesh, cityMesh, createScreenCache, drawAnalogClockFace, drawFaceRect,
  drawFaceRing, formatDepartureClockTime, insideSolidBuilding, liveRoofHeightAbove, nearestRailGapMetres,
  resolveGroundPostSpot, roundPole, safePlatformSpot, selfLit, simClockParts, toBoardInstance,
  type ScreenPlacementRecord, type StationScreenContext,
} from "./station-screens-kit.ts";

export const FLORENCE_SOLARI_METRICS = {
  widthM: 1.75, heightM: 0.72, depthM: 0.22, ledFaceHeightM: 0.52, rowTextHeightM: 0.105,
} as const;

const SOLARI_CASE = "#1f2328", SOLARI_LED_BG = "#0b0d10", SOLARI_AMBER = "#ffb820";
const SOLARI_AMBER_DIM = "#e89c1c", SOLARI_RED = "#d92b2b";
const TRAM_T1_TEAL = "#008a78", TRAM_T2_CRIMSON = "#c82358";

const SMN_DESTINATIONS: readonly { readonly cat: string; readonly dest: string }[] = [
  { cat: "FR", dest: "ROMA TERMINI" }, { cat: "FR", dest: "MILANO C.LE" },
  { cat: "FR", dest: "NAPOLI C.LE" }, { cat: "IC", dest: "TORINO P.N." },
  { cat: "REG", dest: "PISA C.LE" }, { cat: "REG", dest: "BOLOGNA C.LE" },
];

const solariCache = createScreenCache(160);
const tramCache = createScreenCache(120);
const trackSignCache = new Map<string, CityMesh>();
const exitSignCache = new Map<string, CityMesh>();
let smnBinCache: CityMesh | undefined;

type FlorenceMountSpec =
  | { readonly mode: "ceiling"; readonly hangerLenM: number; readonly roofH: number }
  | { readonly mode: "ground"; readonly centerHeightM: number; readonly postHalfSpanM: number };

const MAX_SMN_TRACK_DIST_M = 11.0;

/** Minimum horizontal distance in metres from a board [x, z] to a scenery train path. */
export function sceneryTrainDistanceMetres(train: SceneryTrain, at: readonly [number, number]): number {
  let best = Infinity;
  for (const leg of train.path.legs) {
    const a = leg.from, b = leg.to;
    const dx = b[0] - a[0], dz = b[2] - a[2], l2 = dx * dx + dz * dz;
    const u = l2 > 1e-8 ? Math.max(0, Math.min(1, ((at[0] - a[0]) * dx + (at[1] - a[2]) * dz) / l2)) : 0;
    const d = Math.hypot(at[0] - (a[0] + u * dx), at[1] - (a[2] + u * dz)) * CITY_UNIT;
    if (d < best) best = d;
  }
  return best;
}

/** Computes the real next arrival/departure on one Firenze SMN terminus track from its own flanking tracks (<= 11 m). */
export function computeSmnSceneryDeparture(
  scenery: readonly SceneryTrain[], trackIdx: number, renderTick: number, tickSeconds: number,
  boardAt?: readonly [number, number],
): StationDeparture | undefined {
  const candidates = boardAt
    ? scenery.map((train, idx) => ({ train, idx })).filter(({ train }) => sceneryTrainDistanceMetres(train, boardAt) <= MAX_SMN_TRACK_DIST_M)
    : scenery.length ? [{ train: scenery[trackIdx % scenery.length]!, idx: trackIdx % scenery.length }] : [];
  if (!candidates.length) return undefined;
  const stepSec = Math.max(1, tickSeconds);
  let best: StationDeparture | undefined;
  for (const { train, idx } of candidates) {
    const { number, time } = departureAt(train, renderTick);
    const stopAt = Math.min(train.path.length - 1.5, train.stop);
    const brakeDist = Math.min(60, Math.max(10, stopAt)), slow = (2 * brakeDist) / 20, arrive = (stopAt - brakeDist) / 20;
    const dwellStart = arrive + slow, dwellEnd = dwellStart + 20;
    const atPlatform = time >= dwellStart && time <= dwellEnd;
    const remainingTicks = time < dwellStart ? dwellStart - time : atPlatform ? 0 : Math.max(0, train.headway - time + dwellStart);
    const remainingSeconds = remainingTicks * stepSec;
    const route = SMN_DESTINATIONS[(idx + number) % SMN_DESTINATIONS.length]!;
    const dep: StationDeparture = {
      vehicleId: `${train.id}/${number}`, serviceId: "smn-rail", stopId: `smn-${trackIdx}`,
      line: route.cat, destination: route.dest, remainingTicks, remainingSeconds,
      minutes: atPlatform || remainingSeconds < 20 ? 0 : Math.max(1, Math.ceil(remainingSeconds / 60)),
      atPlatform, status: "on_time", delayMinutes: 0,
    };
    if (!best || dep.remainingSeconds < best.remainingSeconds) best = dep;
  }
  return best;
}

function drawSolariFace(mesh: CityMesh, trackNum: string, entry: StationDeparture | undefined, simSecondsOfDay: number, dir: 1 | -1): void {
  const M = FLORENCE_SOLARI_METRICS, hw = M.widthM / 2, hh = M.heightM / 2;
  const reverse = dir < 0;
  const rect = (x0: number, x1: number, y0: number, y1: number, z: number, col: Material) =>
    drawFaceRect(mesh, dir > 0 ? x0 : -x1, dir > 0 ? x1 : -x0, y0, y1, z, col, dir);
  const faceZ = dir * (M.depthM / 2 - 0.014), textZ = dir * (M.depthM / 2 - 0.008);
  const wingW = M.widthM * 0.22, wingEnd = -hw + wingW, wingCx = (-hw + wingEnd) / 2;

  drawSignLine(mesh, trackNum, { x: wingCx, y: 0.135, z: textZ + dir * 0.004, height: 0.165, width: wingW - 0.08, depth: 0, face: selfLit("#ffffff"), reverse });
  drawAnalogClockFace(mesh, dir * wingCx, -0.145, faceZ + dir * 0.006, 0.168, simSecondsOfDay, "solari", dir);

  const sx0 = wingEnd + 0.025, sx1 = hw - 0.04, sy0 = -hh + 0.095, sy1 = hh - 0.095;
  const sMid = (sx0 + sx1) / 2, sHalf = (sx1 - sx0) / 2;
  const sx = (localFromCenter: number) => sMid + dir * localFromCenter;
  rect(sx0, sx1, sy0, sy1, faceZ, selfLit(SOLARI_LED_BG));
  addGlassReflection(mesh, dir > 0 ? sx0 : -sx1, dir > 0 ? sx1 : -sx0, sy0, sy1, faceZ + dir * 0.002, dir, "#1a1d22");

  if (entry) {
    const depTime = formatDepartureClockTime(simSecondsOfDay, entry.remainingSeconds);
    const statusStr = entry.status === "cancelled" ? "CANCELLATO" : entry.status === "delayed" ? `RIT. +${Math.max(1, entry.delayMinutes)}'` : entry.atPlatform ? "IN PARTENZA" : `${entry.minutes} MIN`;
    const statusCol: Material = entry.status === "cancelled" ? selfLit("#ff5242") : entry.atPlatform ? selfLit("#ffd242") : selfLit(SOLARI_AMBER);
    drawSignLine(mesh, entry.line, { x: sx(-sHalf + 0.14), y: 0.085, z: textZ, height: M.rowTextHeightM, width: 0.22, depth: 0, face: selfLit(SOLARI_AMBER), reverse });
    drawSignLine(mesh, entry.destination, { x: sx(0.11), y: 0.085, z: textZ, height: M.rowTextHeightM, width: 0.94, depth: 0, face: selfLit(SOLARI_AMBER), reverse });
    drawSignLine(mesh, depTime, { x: sx(-sHalf + 0.22), y: -0.075, z: textZ, height: 0.092, width: 0.36, depth: 0, face: selfLit(SOLARI_AMBER), reverse });
    drawSignLine(mesh, statusStr, { x: sx(sHalf - 0.34), y: -0.075, z: textZ, height: 0.088, width: 0.62, depth: 0, face: statusCol, reverse });
  } else {
    drawSignLine(mesh, "FIRENZE S.M.N.", { x: sMid, y: 0.02, z: textZ, height: 0.092, width: sx1 - sx0 - 0.12, depth: 0, face: selfLit(SOLARI_AMBER), reverse });
  }
  drawSignLine(mesh, "ALLONTANARSI DALLA LINEA GIALLA", { x: sMid, y: sy0 + 0.025, z: textZ, height: 0.044, width: sx1 - sx0 - 0.08, depth: 0, face: selfLit(SOLARI_AMBER_DIM), reverse });
}

/** Builds a cached Firenze SMN RFI Solari platform board with built-in live clock and Vietato Fumare strip. */
export function buildFlorenceSolariMesh(
  trackNum: string, entry: StationDeparture | undefined, simSecondsOfDay: number,
  mount: FlorenceMountSpec = { mode: "ground", centerHeightM: 3.15, postHalfSpanM: 0.94 },
): CityMesh {
  const sec = Math.floor(((simSecondsOfDay % 86400) + 86400) % 86400);
  const mKey = mount.mode === "ceiling" ? `c:${mount.hangerLenM.toFixed(2)}` : `g:${mount.centerHeightM.toFixed(2)}:${mount.postHalfSpanM.toFixed(2)}`;
  const depTag = entry ? `${entry.line}|${entry.destination}|${entry.status}|${entry.atPlatform ? 0 : entry.minutes}|${entry.delayMinutes}` : "standby";
  const key = `fl-solari::${trackNum}::${mKey}::${sec}::${depTag}`;
  return solariCache.getOrBuild(key, () => {
    const M = FLORENCE_SOLARI_METRICS, hh = M.heightM / 2, mesh = cityMesh();
    mesh.box(0, -hh, 0, M.widthM, M.heightM, M.depthM - 0.032, SOLARI_CASE);
    addRecessedBezel(mesh, 0, M.widthM, M.heightM, M.depthM, 0.036, 0.036, 0.036, 0.024, SOLARI_CASE);
    for (const dir of [1, -1] as const) drawSolariFace(mesh, trackNum, entry, simSecondsOfDay, dir);

    const stripW = M.widthM - 0.14, stripH = 0.135;
    bevelBox(mesh, 0, hh + 0.01, 0, stripW, stripH, 0.06, 0.008, "#2c3036");
    for (const dir of [1, -1] as const) {
      const sz = dir * 0.032, tz = dir * 0.037, rev = dir < 0, xPos = (lx: number) => dir * lx;
      drawFaceRect(mesh, -stripW / 2 + 0.01, stripW / 2 - 0.01, hh + 0.016, hh + stripH - 0.006, sz, selfLit("#dcded8"), dir);
      drawFaceRing(mesh, 0, hh + 0.078, sz + dir * 0.002, 0.032, 0.044, 16, SOLARI_RED, dir);
      drawSignLine(mesh, "Vietato Fumare", { x: xPos(-0.40), y: hh + 0.045, z: tz, height: 0.058, width: 0.62, depth: 0, face: "#1a1e24", reverse: rev });
      drawSignLine(mesh, "No Smoking", { x: xPos(0.38), y: hh + 0.045, z: tz, height: 0.058, width: 0.56, depth: 0, face: "#1a1e24", reverse: rev });
    }
    if (mount.mode === "ceiling") {
      addTwinHangers(mesh, 0.52, hh + stripH, mount.hangerLenM, 0.024, "#4b5158", true);
    } else {
      addPlatformPosts(mesh, mount.postHalfSpanM, -mount.centerHeightM, -hh, hh + stripH, M.widthM / 2, 0.040, "#4b5158");
    }
    addBirdSpikes(mesh, -stripW / 2 + 0.04, stripW / 2 - 0.04, hh + stripH + 0.01, 14);
    const rad = mount.mode === "ceiling" ? Math.max(3.05, hh + stripH + mount.hangerLenM + 0.4) : Math.max(3.55, mount.centerHeightM + 0.5);
    return calibrateBoardMesh(mesh, rad, 1.20, 1.26);
  });
}

/** Builds a sleek GEST Tramvia T1/T2 amber LED arrival board for Valfonda & Alamanni SMN stops. */
export function buildFlorenceTramBoardMesh(stopLabel: string, departures: readonly StationDeparture[], simSecondsOfDay: number): CityMesh {
  const sec = Math.floor(((simSecondsOfDay % 86400) + 86400) % 86400);
  const depKey = departures.map((d) => `${d.line}|${d.destination}|${d.status}|${d.atPlatform ? 0 : d.minutes}`).join(";");
  return tramCache.getOrBuild(`fl-tram::${stopLabel}::${sec}::${depKey}`, () => {
    const w = 1.04, h = 0.34, d = 0.12, hw = w / 2, hh = h / 2, mesh = cityMesh();
    bevelBox(mesh, 0, -hh, 0, w, h, d, 0.012, "#24282e");
    roundPole(mesh, 0, -2.45, -hh, 0.044, "#3a4046");
    bevelBox(mesh, 0, -2.45, 0, 0.16, 0.08, 0.16, 0.015, "#23272c");
    addBirdSpikes(mesh, -hw + 0.04, hw - 0.04, hh, 8);
    const clock = simClockParts(simSecondsOfDay);
    for (const dir of [1, -1] as const) {
      const fz = dir * (d / 2 + 0.002), tz = dir * (d / 2 + 0.007), rev = dir < 0, xPos = (lx: number) => dir * lx;
      drawFaceRect(mesh, -hw + 0.02, hw - 0.02, -hh + 0.02, hh - 0.02, fz, selfLit(SOLARI_LED_BG), dir);
      drawFaceRect(mesh, -hw + 0.02, hw - 0.02, hh - 0.085, hh - 0.02, fz + dir * 0.001, "#2a3038", dir);
      drawSignLine(mesh, stopLabel, { x: xPos(-0.14), y: hh - 0.072, z: tz, height: 0.040, width: 0.62, depth: 0, face: selfLit("#f0f4f8"), reverse: rev });
      drawSignLine(mesh, clock.hhmmss, { x: xPos(hw - 0.16), y: hh - 0.072, z: tz, height: 0.036, width: 0.24, depth: 0, face: selfLit(SOLARI_AMBER), reverse: rev });
      departures.slice(0, 2).forEach((entry, rowIdx) => {
        const ry = rowIdx === 0 ? -0.015 : -0.125;
        drawFaceRect(mesh, -hw + 0.04, -hw + 0.16, ry - 0.006, ry + 0.068, fz + dir * 0.002, selfLit(entry.line === "T1" ? TRAM_T1_TEAL : TRAM_T2_CRIMSON), dir);
        drawSignLine(mesh, entry.line, { x: xPos(-hw + 0.10), y: ry + 0.006, z: tz, height: 0.052, width: 0.095, depth: 0, face: selfLit("#ffffff"), reverse: rev });
        drawSignLine(mesh, entry.destination, { x: xPos(-0.04), y: ry + 0.006, z: tz, height: 0.052, width: 0.50, depth: 0, face: selfLit(SOLARI_AMBER), reverse: rev });
        const minTxt = entry.status === "cancelled" ? "CANC" : entry.atPlatform ? "ARRIVO" : `${entry.minutes} min`;
        drawSignLine(mesh, minTxt, { x: xPos(hw - 0.15), y: ry + 0.006, z: tz, height: 0.050, width: 0.22, depth: 0, face: selfLit("#ffd242"), reverse: rev });
      });
    }
    return calibrateBoardMesh(mesh, 2.75, 1.20, 1.24);
  });
}

/** Builds a crisp white backlit Firenze SMN platform track number sign ("11"). */
export function buildFlorenceTrackBoxMesh(trackNum: string, mount: FlorenceMountSpec = { mode: "ground", centerHeightM: 3.10, postHalfSpanM: 0 }): CityMesh {
  const mKey = mount.mode === "ceiling" ? `c:${mount.hangerLenM.toFixed(2)}` : `g:${mount.centerHeightM.toFixed(2)}`;
  const key = `${trackNum}::${mKey}`, cached = trackSignCache.get(key);
  if (cached) return cached;
  const mesh = cityMesh(), s = 0.54, d = 0.12;
  bevelBox(mesh, 0, -s / 2, 0, s, s, d, 0.012, "#24282e");
  if (mount.mode === "ceiling") {
    roundPole(mesh, 0, s / 2, s / 2 + mount.hangerLenM, 0.022, "#4b5158");
  } else {
    roundPole(mesh, 0, -mount.centerHeightM, -s / 2, 0.036, "#4b5158");
    mesh.box(0, -mount.centerHeightM, 0, 0.14, 0.04, 0.14, "#24282e");
  }
  for (const dir of [1, -1] as const) {
    drawFaceRect(mesh, -s / 2 + 0.025, s / 2 - 0.025, -s / 2 + 0.025, s / 2 - 0.025, dir * (d / 2 + 0.002), selfLit("#e4e6e2"), dir);
    drawSignLine(mesh, trackNum, { x: 0, y: -0.145, z: dir * (d / 2 + 0.007), height: 0.29, width: 0.42, depth: 0, face: "#181c22", reverse: dir < 0 });
  }
  const rad = mount.mode === "ceiling" ? Math.max(2.65, s / 2 + mount.hangerLenM + 0.3) : Math.max(3.35, mount.centerHeightM + 0.3);
  const built = calibrateBoardMesh(mesh, rad, 1.35, 1.04);
  trackSignCache.set(key, built);
  return built;
}

function buildFlorenceExitSignMesh(mount: FlorenceMountSpec): CityMesh {
  const mKey = mount.mode === "ceiling" ? `c:${mount.hangerLenM.toFixed(2)}` : `g:${mount.centerHeightM.toFixed(2)}:${mount.postHalfSpanM.toFixed(2)}`;
  const cached = exitSignCache.get(mKey);
  if (cached) return cached;
  const mesh = cityMesh(), w = 1.24, h = 0.38, d = 0.10;
  bevelBox(mesh, 0, -h / 2, 0, w, h, d, 0.010, "#24282e");
  if (mount.mode === "ceiling") {
    addTwinHangers(mesh, 0.38, h / 2, mount.hangerLenM, 0.020, "#4b5158", false);
  } else {
    addPlatformPosts(mesh, mount.postHalfSpanM, -mount.centerHeightM, -h / 2, h / 2, w / 2, 0.036, "#4b5158");
  }
  for (const dir of [1, -1] as const) {
    const fz = dir * (d / 2 + 0.002), tz = dir * (d / 2 + 0.007), rev = dir < 0;
    drawFaceRect(mesh, -w / 2 + 0.02, w / 2 - 0.02, -h / 2 + 0.02, h / 2 - 0.02, fz, selfLit("#e8c200"), dir);
    drawSignLine(mesh, "Uscita / Exit", { x: 0, y: -0.065, z: tz, height: 0.135, width: 1.04, depth: 0, face: "#161a1e", reverse: rev });
  }
  const rad = mount.mode === "ceiling" ? Math.max(2.55, h / 2 + mount.hangerLenM + 0.3) : Math.max(3.35, mount.centerHeightM + 0.4);
  const built = calibrateBoardMesh(mesh, rad, 1.35, 1.04);
  exitSignCache.set(mKey, built);
  return built;
}

function buildSmnGreenBinMesh(): CityMesh {
  if (smnBinCache) return smnBinCache;
  const mesh = cityMesh();
  bevelBox(mesh, 0, 0, 0, 0.78, 0.92, 0.42, 0.022, "#1f8a42");
  bevelBox(mesh, 0, 0.92, 0, 0.80, 0.12, 0.44, 0.018, "#282c32");
  for (const dir of [-1, 1] as const) mesh.box(0, 0.72, dir * 0.215, 0.54, 0.13, 0.012, "#14181c");
  return (smnBinCache = calibrateBoardMesh(mesh, 0.90, 1.15, 1.0));
}

const florenceLayoutCache = new WeakMap<CityMap, {
  readonly smnBoards: readonly { readonly id: string; readonly trackNum: string; readonly trackIdx: number; readonly at: readonly [number, number, number]; readonly heading: number; readonly postPoints: readonly (readonly [number, number])[]; readonly mount: FlorenceMountSpec }[];
  readonly trackBoxes: readonly { readonly id: string; readonly kind: "track" | "exit"; readonly trackNum: string; readonly at: readonly [number, number, number]; readonly heading: number; readonly postPoints: readonly (readonly [number, number])[]; readonly mount: FlorenceMountSpec }[];
  readonly bins: readonly { readonly id: string; readonly at: readonly [number, number, number]; readonly heading: number }[];
  readonly tramBoards: readonly { readonly id: string; readonly stopLabel: string; readonly spec: PlatformDepartureSpec; readonly at: readonly [number, number, number]; readonly heading: number; readonly postPoints: readonly (readonly [number, number])[] }[];
}>();

function resolveFlorenceLayout(map: CityMap) {
  const cached = florenceLayoutCache.get(map);
  if (cached) return cached;
  const unit = 1 / CITY_UNIT;
  const smnBoards: { readonly id: string; readonly trackNum: string; readonly trackIdx: number; readonly at: readonly [number, number, number]; readonly heading: number; readonly postPoints: readonly (readonly [number, number])[]; readonly mount: FlorenceMountSpec }[] = [];
  const trackBoxes: { readonly id: string; readonly kind: "track" | "exit"; readonly trackNum: string; readonly at: readonly [number, number, number]; readonly heading: number; readonly postPoints: readonly (readonly [number, number])[]; readonly mount: FlorenceMountSpec }[] = [];
  const bins: { readonly id: string; readonly at: readonly [number, number, number]; readonly heading: number }[] = [];

  const platforms: MapCover[] = map.cover.filter((c) => {
    const ring = c.rings[0];
    if (c.kind !== "platform" || !ring || ring.length < 3) return false;
    const b = orientedBox(ring);
    return (b.hi[0] - b.lo[0]) * CITY_UNIT >= 80 && (b.hi[1] - b.lo[1]) * CITY_UNIT >= 4.2 && (b.hi[1] - b.lo[1]) * CITY_UNIT <= 14.0;
  });

  platforms.slice(0, 8).forEach((cover, idx) => {
    const ring = cover.rings[0]!, { u, v, lo, hi } = orientedBox(ring);
    const midT = (lo[1] + hi[1]) / 2, span = hi[0] - lo[0];
    const along = Math.atan2(u[1], u[0]), across = along + Math.PI / 2, trackNum = String(7 + idx);
    const ptAt = (f: number): readonly [number, number] => [u[0] * (lo[0] + span * f) + v[0] * midT, u[1] * (lo[0] + span * f) + v[1] * midT];

    for (const [k, f] of [0.22, 0.52].entries()) {
      const pt = ptAt(f), roofH = liveRoofHeightAbove(map, pt, RAILWAY_PLATFORM_Y);
      if (roofH !== undefined) {
        const posts = safePlatformSpot(map, ring, pt, across, 0.52);
        if (posts) {
          const centerH = 3.65, hangerLenM = Math.max(0.5, roofH - (centerH + FLORENCE_SOLARI_METRICS.heightM / 2 + 0.135) + 0.15);
          smnBoards.push({ id: `fl-smn-bin${trackNum}-${k}`, trackNum, trackIdx: idx, at: [pt[0], RAILWAY_PLATFORM_Y + centerH * unit, pt[1]], heading: across, postPoints: posts, mount: { mode: "ceiling", hangerLenM, roofH } });
        }
      } else {
        const gSpot = resolveGroundPostSpot(map, ring, pt, across, 0.94);
        if (gSpot) {
          const centerH = 3.15;
          smnBoards.push({ id: `fl-smn-bin${trackNum}-${k}`, trackNum, trackIdx: idx, at: [pt[0], RAILWAY_PLATFORM_Y + centerH * unit, pt[1]], heading: across, postPoints: gSpot.posts, mount: { mode: "ground", centerHeightM: centerH, postHalfSpanM: gSpot.halfSpanM } });
        }
      }
    }
    const tbPt = ptAt(0.34), tbPosts = safePlatformSpot(map, ring, tbPt, across, 0);
    if (tbPosts) {
      const tbRoof = liveRoofHeightAbove(map, tbPt, RAILWAY_PLATFORM_Y);
      const tbMount: FlorenceMountSpec = tbRoof !== undefined
        ? { mode: "ceiling", hangerLenM: Math.max(0.5, tbRoof - (3.85 + 0.27) + 0.15), roofH: tbRoof }
        : { mode: "ground", centerHeightM: 3.10, postHalfSpanM: 0 };
      trackBoxes.push({ id: `fl-smn-box-${trackNum}`, kind: "track", trackNum, at: [tbPt[0], RAILWAY_PLATFORM_Y + (tbMount.mode === "ceiling" ? 3.85 : 3.10) * unit, tbPt[1]], heading: across, postPoints: tbPosts, mount: tbMount });
      bins.push({ id: `fl-smn-bin-${trackNum}`, at: [tbPt[0], RAILWAY_PLATFORM_Y, tbPt[1]], heading: along });
    }
    const exPt = ptAt(0.66), exRoof = liveRoofHeightAbove(map, exPt, RAILWAY_PLATFORM_Y);
    if (exRoof !== undefined) {
      const exPosts = safePlatformSpot(map, ring, exPt, across, 0.38);
      if (exPosts) trackBoxes.push({ id: `fl-smn-exit-${trackNum}`, kind: "exit", trackNum, at: [exPt[0], RAILWAY_PLATFORM_Y + 3.78 * unit, exPt[1]], heading: across, postPoints: exPosts, mount: { mode: "ceiling", hangerLenM: Math.max(0.5, exRoof - 3.97 + 0.15), roofH: exRoof } });
    } else {
      const gEx = resolveGroundPostSpot(map, ring, exPt, across, 0.68);
      if (gEx) trackBoxes.push({ id: `fl-smn-exit-${trackNum}`, kind: "exit", trackNum, at: [exPt[0], RAILWAY_PLATFORM_Y + 3.10 * unit, exPt[1]], heading: across, postPoints: gEx.posts, mount: { mode: "ground", centerHeightM: 3.10, postHalfSpanM: gEx.halfSpanM } });
    }
  });

  const transit = cityTransit("florence");
  const tramBoards: { readonly id: string; readonly stopLabel: string; readonly spec: PlatformDepartureSpec; readonly at: readonly [number, number, number]; readonly heading: number; readonly postPoints: readonly (readonly [number, number])[] }[] = [];
  for (const st of [{ id: "valfonda-stazione-santa-maria-novella", label: "Valfonda SMN", avoid: [-217.2, -320.6] as const }, { id: "alamanni-stazione-santa-maria-novella", label: "Alamanni SMN", avoid: [-293.9, -300.9] as const }] as const) {
    const stopObj = transit?.lines.find((l) => l.id === "t1")?.stops.find((s) => s.id === st.id);
    if (!stopObj) continue;
    let bestPt: readonly [number, number] | undefined;
    outer: for (const radiusM of [5.0, 5.8, 6.6, 4.2]) {
      for (let k = 0; k < 16; k++) {
        const ang = (k / 16) * Math.PI * 2;
        const pt: readonly [number, number] = [stopObj.at[0] + Math.cos(ang) * radiusM * unit, stopObj.at[1] + Math.sin(ang) * radiusM * unit];
        if (nearestRailGapMetres(map, pt, true) < 2.4 || insideSolidBuilding(map, pt)) continue;
        if (Math.hypot(pt[0] - st.avoid[0], pt[1] - st.avoid[1]) < 2.6) continue;
        if (map.stops.some((s) => s.kind === "tram" && Math.hypot(s.at[0] - pt[0], s.at[1] - pt[1]) * CITY_UNIT < 4.5)) continue;
        if (map.furniture.some((f) => Math.hypot(f.at[0] - pt[0], f.at[1] - pt[1]) * CITY_UNIT < 2.4)) continue;
        bestPt = pt;
        break outer;
      }
    }
    if (!bestPt) continue;
    tramBoards.push({
      id: `fl-tram-${st.id}`, stopLabel: st.label,
      spec: {
        stationId: st.id, platformLabel: st.label, stopIds: [st.id, `${st.id}-r`], services: ["line-t1", "line-t2"],
        formatService: (svc, sid) => ({ line: svc === "line-t1" ? "T1" : "T2", destination: svc === "line-t1" ? (sid.endsWith("-r") ? "Villa Costanza" : "Careggi") : (sid.endsWith("-r") ? "San Marco" : "Aeroporto") }),
      },
      at: [bestPt[0], GROUND_Y + 2.45 * unit, bestPt[1]], heading: 0.35, postPoints: [bestPt],
    });
  }
  const result = { smnBoards, trackBoxes, bins, tramBoards };
  florenceLayoutCache.set(map, result);
  return result;
}

/** Returns inspectable placement metadata for Firenze SMN Solari boards, signs and Tramvia T1/T2 stops. */
export function florenceStationPlacements(map: CityMap): ScreenPlacementRecord[] {
  const layout = resolveFlorenceLayout(map), M = FLORENCE_SOLARI_METRICS;
  return [
    ...layout.smnBoards.map((m): ScreenPlacementRecord => ({
      id: m.id, cityId: "florence", kind: "screen", at: m.at, heading: m.heading,
      widthMetres: M.widthM, heightMetres: M.heightM, textHeightMetres: M.rowTextHeightM,
      surface: "platform", postPoints: m.postPoints, mountMode: m.mount.mode, deckY: RAILWAY_PLATFORM_Y,
      ...(m.mount.mode === "ceiling" ? { roofHeightAboveDeckM: m.mount.roofH } : {}),
    })),
    ...layout.trackBoxes.map((tb): ScreenPlacementRecord => ({
      id: tb.id, cityId: "florence", kind: "sign", at: tb.at, heading: tb.heading,
      widthMetres: tb.kind === "exit" ? 1.24 : 0.54, heightMetres: tb.kind === "exit" ? 0.38 : 0.54,
      surface: "platform", postPoints: tb.postPoints, mountMode: tb.mount.mode, deckY: RAILWAY_PLATFORM_Y,
      ...(tb.mount.mode === "ceiling" ? { roofHeightAboveDeckM: tb.mount.roofH } : {}),
      signTexts: tb.kind === "exit"
        ? [{ text: "Uscita / Exit", maxWidthM: 1.04, heightM: 0.135 }]
        : [{ text: tb.trackNum, maxWidthM: 0.42, heightM: 0.29 }],
    })),
    ...layout.tramBoards.map((t): ScreenPlacementRecord => ({
      id: t.id, cityId: "florence", kind: "screen", at: t.at, heading: t.heading,
      widthMetres: 1.04, heightMetres: 0.34, textHeightMetres: 0.052,
      surface: "tram-stop", postPoints: t.postPoints, mountMode: "pole", deckY: GROUND_Y,
      signTexts: [{ text: t.stopLabel, maxWidthM: 0.62, heightM: 0.040 }],
    })),
  ];
}

/** Builds all live TrafficInstance meshes for Firenze SMN platforms and Tramvia T1/T2 stops. */
export function florenceStationScreenInstances(ctx: StationScreenContext): TrafficInstance[] {
  const layout = resolveFlorenceLayout(ctx.map), out: TrafficInstance[] = [];
  for (const m of layout.smnBoards) {
    const entry = computeSmnSceneryDeparture(ctx.scenery, m.trackIdx, ctx.renderTick, ctx.tickSeconds, [m.at[0], m.at[2]]);
    out.push(toBoardInstance(`station-screen/${m.id}`, m.at, m.heading, buildFlorenceSolariMesh(m.trackNum, entry, ctx.simSecondsOfDay, m.mount)));
  }
  for (const tb of layout.trackBoxes) {
    const mesh = tb.kind === "exit" ? buildFlorenceExitSignMesh(tb.mount) : buildFlorenceTrackBoxMesh(tb.trackNum, tb.mount);
    out.push(toBoardInstance(`station-sign/${tb.id}`, tb.at, tb.heading, mesh));
  }
  const binMesh = buildSmnGreenBinMesh();
  for (const b of layout.bins) out.push(toBoardInstance(`station-prop/${b.id}`, b.at, b.heading, binMesh, false));
  for (const t of layout.tramBoards) {
    const deps = computePlatformDepartures(t.spec, ctx.services, ctx.vehicles, ctx.renderTick, ctx.tickSeconds, 2);
    out.push(toBoardInstance(`station-screen/${t.id}`, t.at, t.heading, buildFlorenceTramBoardMesh(t.stopLabel, deps, ctx.simSecondsOfDay)));
  }
  return out;
}
