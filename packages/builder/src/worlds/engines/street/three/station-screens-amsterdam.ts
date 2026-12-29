// Amsterdam Centraal station screens, live NS Stationsklok clocks, overhead name/exit
// signs and platform furniture placed strictly along mapped Centraal island platforms.
import { drawSignLine, type CityMesh, type Material, type TrafficInstance } from "../../../shared/three/index.ts";
import { inFootprint, orientedBox } from "../../../shared/layout/index.ts";
import type { CityMap, MapCover } from "../layout/city-map-data.ts";
import { CITY_UNIT } from "../layout/city-map-format.ts";
import { RAILWAY_PLATFORM_Y } from "../layout/city-map-levels.ts";
import { ringCentre } from "../layout/city-map-plane.ts";
import { cityTransit } from "../layout/city-transit-data.ts";
import { platformBesideLine, platformStopIds } from "../layout/platform-stops.ts";
import type { Point2 } from "../layout/street-path-types.ts";
import { shedFrames } from "../layout/city-map-sheds.ts";
import {
  computePlatformDepartures, formatDepartureMinutes,
  type PlatformDepartureSpec, type StationDeparture,
} from "../layout/station-departures.ts";
import {
  addBirdSpikes, addGlassReflection, addPlatformPosts, addRecessedBezel, addTwinHangers, bevelBox,
  calibrateBoardMesh, cityMesh, createScreenCache, drawAnalogClockFace, drawFaceRect,
  formatDepartureClockTime, insideSolidBuilding, liveRoofHeightAbove, resolveGroundPostSpot, roundPole,
  safePlatformSpot, selfLit, toBoardInstance,
  type ScreenPlacementRecord, type StationScreenContext,
} from "./station-screens-kit.ts";

export const AMSTERDAM_CTA_METRICS = {
  totalWidthM: 2.15,
  totalHeightM: 0.68,
  depthM: 0.20,
  clockWingWidthM: 0.52,
  screenWingWidthM: 1.25,
  spoorWingWidthM: 0.38,
  screenFaceHeightM: 0.56,
  destinationTextHeightM: 0.112,
} as const;

const NS_BLUE = "#143782", NS_SIGN_BLUE = "#003082", NS_CLOCK_GREY = "#50565c";
const NS_TFT_DARK = "#0e1b3c", NS_TFT_BAND = "#172c5e", NS_TFT_BOTTOM = "#1d3f7a";
const NS_YELLOW = "#f5b800", NS_RED = "#ff6868", NS_WHITE = "#ffffff", NS_MUTED = "#b8cbe8", NS_STEEL = "#3b4249";
const NS_LABELS = { arriving: "0 min", minutesSuffix: "min", delayed: "vertraagd", cancelled: "vervallen" } as const;

const NS_SERVICE_INFO: Readonly<Record<string, {
  readonly category: string; readonly west: string; readonly via: string;
}>> = {
  "line-ic-direct": { category: "IC direct", west: "Rotterdam Centraal", via: "via Schiphol Airport" },
  "line-sprinter-zaandam": { category: "Sprinter", west: "Zaandam", via: "via Amsterdam Sloterdijk" },
  "line-ic-schiphol": { category: "Intercity", west: "Schiphol Airport", via: "via Sloterdijk, Lelylaan" },
};

function formatNsService(serviceId: string, stopId: string) {
  // The lines of the map run from west to east: only a train back leaves for its western terminus, the others end here.
  const west = stopId.endsWith("-r"), info = NS_SERVICE_INFO[serviceId];
  if (!info) return { line: "Intercity", destination: west ? "Utrecht C" : "Amsterdam C" };
  return { line: info.category, destination: west ? info.west : "Amsterdam Centraal", viaLines: [west ? info.via : "Eindpunt", ""] as readonly [string, string] };
}

const ctaCache = createScreenCache(160);
const nameSignCache = new Map<string, CityMesh>();
const exitSignCache = new Map<string, CityMesh>();
let benchCache: CityMesh | undefined;
let binCache: CityMesh | undefined;

/** The width of a board: without a screen, where no train of the map ever leaves, its clock and its platform number stand side by side. */
const ctaWidthM = (screen: boolean): number => screen ? AMSTERDAM_CTA_METRICS.totalWidthM : AMSTERDAM_CTA_METRICS.clockWingWidthM + AMSTERDAM_CTA_METRICS.spoorWingWidthM;

function buildNsCtaFace(
  mesh: CityMesh, spoorLabel: string, departures: readonly StationDeparture[] | undefined, simSecondsOfDay: number, dir: 1 | -1,
): void {
  const M = AMSTERDAM_CTA_METRICS, hw = ctaWidthM(departures !== undefined) / 2;
  const xClockEnd = -hw + M.clockWingWidthM, xSpoorStart = hw - M.spoorWingWidthM;
  const xClockMid = (-hw + xClockEnd) / 2, xScreenMid = (xClockEnd + xSpoorStart) / 2, xSpoorMid = (xSpoorStart + hw) / 2;
  const reverse = dir < 0;
  // Physical wings stay fixed in local X on both sides; reading order flips cleanly inside each wing.
  const rect = (x0: number, x1: number, y0: number, y1: number, z: number, col: Material) =>
    drawFaceRect(mesh, dir > 0 ? x0 : -x1, dir > 0 ? x1 : -x0, y0, y1, z, col, dir);
  const bezelZ = dir * (M.depthM / 2), recessZ = dir * (M.depthM / 2 - 0.022);

  // Left grey wing: recessed NS Stationsklok tracking simulation time to the second.
  drawAnalogClockFace(mesh, dir * xClockMid, 0, recessZ + dir * 0.004, 0.215, simSecondsOfDay, "ns", dir);
  if (departures) drawNsScreen(mesh, departures, simSecondsOfDay, dir, xScreenMid);

  // Right NS blue wing: white square "spoor" badge with top-left blue dog-ear corner.
  const bx0 = xSpoorMid - 0.135, bx1 = xSpoorMid + 0.135, by0 = -0.115, by1 = 0.155, badgeZ = bezelZ + dir * 0.004;
  rect(bx0, bx1, by0, by1, badgeZ, selfLit("#eaeef4"));
  const notchX0 = dir > 0 ? bx0 : bx1 - 0.052;
  rect(notchX0, notchX0 + 0.052, by1 - 0.052, by1, badgeZ + dir * 0.002, NS_BLUE);
  drawSignLine(mesh, "spoor", { x: xSpoorMid + dir * 0.02, y: by1 - 0.046, z: badgeZ + dir * 0.004, height: 0.032, width: 0.14, depth: 0, face: NS_BLUE, reverse });
  drawSignLine(mesh, spoorLabel, { x: xSpoorMid, y: by0 + 0.032, z: badgeZ + dir * 0.004, height: 0.145, width: 0.22, depth: 0, face: NS_BLUE, reverse });
}

function drawNsScreen(mesh: CityMesh, departures: readonly StationDeparture[], simSecondsOfDay: number, dir: 1 | -1, xScreenMid: number): void {
  const M = AMSTERDAM_CTA_METRICS, reverse = dir < 0, recessZ = dir * (M.depthM / 2 - 0.022), textZ = dir * (M.depthM / 2 - 0.014);
  const rect = (x0: number, x1: number, y0: number, y1: number, z: number, col: Material) =>
    drawFaceRect(mesh, dir > 0 ? x0 : -x1, dir > 0 ? x1 : -x0, y0, y1, z, col, dir);
  // Center recessed NS Dark Mode TFT screen inside royal-blue bezel.
  const sw = M.screenWingWidthM - 0.12, sh = M.screenFaceHeightM, sx0 = xScreenMid - sw / 2, sx1 = xScreenMid + sw / 2, sy0 = -sh / 2, sy1 = sh / 2;
  rect(sx0, sx1, sy0, sy1, recessZ, selfLit(NS_TFT_DARK));
  rect(sx0, sx1, sy1 - 0.115, sy1, recessZ + dir * 0.001, selfLit(NS_TFT_BAND));
  rect(sx0, sx1, sy0, sy0 + 0.095, recessZ + dir * 0.001, selfLit(NS_TFT_BOTTOM));
  addGlassReflection(mesh, dir > 0 ? sx0 : -sx1, dir > 0 ? sx1 : -sx0, sy0, sy1, recessZ + dir * 0.002, dir, "#233c72");

  const primary = departures[0], nextUp = departures[1];
  const sx = (localFromScreenCenter: number) => xScreenMid + dir * localFromScreenCenter;
  if (primary) {
    const depTime = formatDepartureClockTime(simSecondsOfDay, primary.remainingSeconds);
    const minStr = formatDepartureMinutes(primary.remainingSeconds, primary.atPlatform, primary.status, NS_LABELS);
    const timeCol: Material = primary.status === "cancelled" ? selfLit(NS_RED) : primary.status === "delayed" ? selfLit(NS_YELLOW) : selfLit(NS_WHITE);
    const topLeft = primary.status === "delayed" ? `${depTime} +${Math.max(1, primary.delayMinutes)}`
      : primary.status === "cancelled" ? `${depTime} vervallen` : `${depTime}  ${minStr}`;
    drawSignLine(mesh, topLeft, { x: sx(-0.26), y: sy1 - 0.088, z: textZ, height: 0.064, width: 0.54, depth: 0, face: timeCol, reverse });
    drawSignLine(mesh, primary.line, { x: sx(0.28), y: sy1 - 0.086, z: textZ, height: 0.058, width: 0.44, depth: 0, face: selfLit(NS_WHITE), reverse });
    drawSignLine(mesh, primary.destination, {
      x: sx(-0.02), y: 0.018, z: textZ, height: M.destinationTextHeightM, width: sw - 0.10,
      depth: 0, face: primary.status === "cancelled" ? selfLit(NS_MUTED) : selfLit(NS_WHITE), reverse,
    });
    const midLine = primary.status === "cancelled" ? "Trein rijdt niet"
      : primary.status === "delayed" ? `Vertraging +${Math.max(1, primary.delayMinutes)} min` : (primary.viaLines?.[0] || "via Sloterdijk");
    drawSignLine(mesh, midLine, {
      x: sx(-0.02), y: -0.095, z: textZ, height: 0.050, width: sw - 0.10,
      depth: 0, face: primary.status === "on_time" ? selfLit(NS_MUTED) : selfLit(NS_YELLOW), reverse,
    });
    for (let c = 0; c < 6; c++) {
      const cx0 = sx0 + 0.05 + c * 0.145;
      rect(cx0, cx0 + 0.115, sy0 + 0.118, sy0 + 0.142, textZ, selfLit("#b6c8e8"));
    }
  } else {
    drawSignLine(mesh, "Amsterdam Centraal", { x: xScreenMid, y: 0.01, z: textZ, height: 0.095, width: sw - 0.10, depth: 0, face: selfLit(NS_WHITE), reverse });
  }

  const hierna = nextUp ? `Hierna: ${formatDepartureClockTime(simSecondsOfDay, nextUp.remainingSeconds)} ${nextUp.line} ${nextUp.destination}` : "Hierna: zie vertrekstaat";
  drawSignLine(mesh, hierna, { x: sx(-0.01), y: sy0 + 0.024, z: textZ, height: 0.046, width: sw - 0.10, depth: 0, face: selfLit(NS_WHITE), reverse });
}

/** Builds the 3-part Amsterdam Centraal NS CTA + live clock CityMesh (ceiling-hung under a live roof or ground-mounted). */
export function buildAmsterdamNsCtaMesh(
  spoorLabel: string,
  departures: readonly StationDeparture[] | undefined,
  simSecondsOfDay: number,
  mount: { readonly mode: "ceiling"; readonly hangerLenM: number } | { readonly mode: "ground"; readonly centerHeightM: number; readonly postHalfSpanM: number } = { mode: "ground", centerHeightM: 3.15, postHalfSpanM: 1.14 },
): CityMesh {
  const sec = Math.floor(((simSecondsOfDay % 86400) + 86400) % 86400);
  const mountKey = mount.mode === "ceiling" ? `c:${mount.hangerLenM.toFixed(2)}` : `g:${mount.centerHeightM.toFixed(2)}:${mount.postHalfSpanM.toFixed(2)}`;
  const depKey = departures?.map((d) => `${d.line}|${d.destination}|${d.status}|${d.delayMinutes}|${formatDepartureMinutes(d.remainingSeconds, d.atPlatform, d.status, NS_LABELS)}`).join(";") ?? "no trains";
  return ctaCache.getOrBuild(`ams-cta::${spoorLabel}::${mountKey}::${sec}::${depKey}`, () => {
    const M = AMSTERDAM_CTA_METRICS, hw = ctaWidthM(departures !== undefined) / 2, hh = M.totalHeightM / 2;
    const xClockEnd = -hw + M.clockWingWidthM, xSpoorStart = hw - M.spoorWingWidthM;
    const xClockMid = (-hw + xClockEnd) / 2, xScreenMid = (xClockEnd + xSpoorStart) / 2, xSpoorMid = (xSpoorStart + hw) / 2;
    const mesh = cityMesh(), coreD = M.depthM - 0.048;
    mesh.box(xClockMid, -hh, 0, M.clockWingWidthM, M.totalHeightM, coreD, NS_CLOCK_GREY);
    mesh.box(xSpoorMid, -hh, 0, M.spoorWingWidthM, M.totalHeightM, M.depthM, NS_BLUE);
    addRecessedBezel(mesh, xClockMid, M.clockWingWidthM, M.totalHeightM, M.depthM, 0.045, 0.045, 0.045, 0.028, NS_CLOCK_GREY);
    if (departures) {
      mesh.box(xScreenMid, -hh, 0, M.screenWingWidthM, M.totalHeightM, coreD, NS_BLUE);
      addRecessedBezel(mesh, xScreenMid, M.screenWingWidthM, M.totalHeightM, M.depthM, 0.060, 0.060, 0.060, 0.028, NS_BLUE);
    }
    for (const dir of [1, -1] as const) buildNsCtaFace(mesh, spoorLabel, departures, simSecondsOfDay, dir);
    if (mount.mode === "ceiling") {
      addTwinHangers(mesh, departures ? 0.56 : 0.28, hh, mount.hangerLenM, 0.030, NS_STEEL, true);
    } else {
      addPlatformPosts(mesh, mount.postHalfSpanM, -mount.centerHeightM, -hh, hh, hw, 0.042, NS_STEEL);
    }
    addBirdSpikes(mesh, -hw + 0.05, hw - 0.05, hh, 16);
    const rad = mount.mode === "ceiling" ? Math.max(2.95, hh + mount.hangerLenM + 0.4) : Math.max(3.55, mount.centerHeightM + 0.5);
    return calibrateBoardMesh(mesh, rad, 1.20, 1.22);
  });
}

/** Builds an authentic deep NS Royal Blue "Amsterdam Centraal" station name sign. */
export function buildAmsterdamNameSignMesh(
  mount: { readonly mode: "ceiling"; readonly hangerLenM: number } | { readonly mode: "ground"; readonly centerHeightM: number; readonly postHalfSpanM: number } = { mode: "ground", centerHeightM: 3.15, postHalfSpanM: 1.26 },
): CityMesh {
  const key = mount.mode === "ceiling" ? `c:${mount.hangerLenM.toFixed(2)}` : `g:${mount.centerHeightM.toFixed(2)}:${mount.postHalfSpanM.toFixed(2)}`;
  const cached = nameSignCache.get(key);
  if (cached) return cached;
  const mesh = cityMesh(), w = 2.40, h = 0.44, d = 0.12;
  bevelBox(mesh, 0, -h / 2, 0, w, h, d, 0.014, NS_SIGN_BLUE);
  if (mount.mode === "ceiling") {
    addTwinHangers(mesh, 0.82, h / 2, mount.hangerLenM, 0.026, NS_STEEL, false);
  } else {
    addPlatformPosts(mesh, mount.postHalfSpanM, -mount.centerHeightM, -h / 2, h / 2, w / 2, 0.040, NS_STEEL);
  }
  addBirdSpikes(mesh, -w / 2 + 0.06, w / 2 - 0.06, h / 2, 14);
  for (const dir of [1, -1] as const) {
    drawSignLine(mesh, "Amsterdam Centraal", { x: 0, y: -0.088, z: dir * (d / 2 + 0.006), height: 0.175, width: w - 0.22, depth: 0, face: selfLit(NS_WHITE), reverse: dir < 0 });
  }
  const rad = mount.mode === "ceiling" ? Math.max(2.85, h / 2 + mount.hangerLenM + 0.4) : Math.max(3.55, mount.centerHeightM + 0.5);
  const built = calibrateBoardMesh(mesh, rad, 1.45, 1.08);
  nameSignCache.set(key, built);
  return built;
}

function buildAmsterdamExitSignMesh(
  mount: { readonly mode: "ceiling"; readonly hangerLenM: number } | { readonly mode: "ground"; readonly centerHeightM: number; readonly postHalfSpanM: number },
): CityMesh {
  const key = mount.mode === "ceiling" ? `c:${mount.hangerLenM.toFixed(2)}` : `g:${mount.centerHeightM.toFixed(2)}:${mount.postHalfSpanM.toFixed(2)}`;
  const cached = exitSignCache.get(key);
  if (cached) return cached;
  const mesh = cityMesh(), w = 0.92, h = 0.42, d = 0.10;
  bevelBox(mesh, 0, -h / 2, 0, w, h, d, 0.012, "#e8bd18");
  if (mount.mode === "ceiling") {
    addTwinHangers(mesh, 0.28, h / 2, mount.hangerLenM, 0.022, NS_STEEL, false);
  } else {
    addPlatformPosts(mesh, mount.postHalfSpanM, -mount.centerHeightM, -h / 2, h / 2, w / 2, 0.036, NS_STEEL);
  }
  for (const dir of [1, -1] as const) {
    drawSignLine(mesh, "Uitgang", { x: 0, y: 0.02, z: dir * (d / 2 + 0.006), height: 0.115, width: 0.72, depth: 0, face: "#142654", reverse: dir < 0 });
    drawSignLine(mesh, "Centrum", { x: 0, y: -0.125, z: dir * (d / 2 + 0.006), height: 0.082, width: 0.68, depth: 0, face: "#142654", reverse: dir < 0 });
  }
  const rad = mount.mode === "ceiling" ? Math.max(2.70, h / 2 + mount.hangerLenM + 0.4) : Math.max(3.45, mount.centerHeightM + 0.5);
  const built = calibrateBoardMesh(mesh, rad, 1.35, 1.05);
  exitSignCache.set(key, built);
  return built;
}

function buildNsBenchMesh(): CityMesh {
  if (benchCache) return benchCache;
  const mesh = cityMesh(), len = 2.05;
  for (const x of [-0.72, 0.72]) { roundPole(mesh, x, 0, 0.42, 0.032, "#353b42"); mesh.box(x, 0, 0, 0.14, 0.03, 0.46, "#25292e"); }
  bevelBox(mesh, 0, 0.41, 0, len, 0.045, 0.48, 0.010, "#464d55");
  for (let s = 0; s < 4; s++) mesh.box(0, 0.455, -0.17 + s * 0.11, len - 0.04, 0.022, 0.082, "#8c6642");
  bevelBox(mesh, 0, 0.62, 0.20, len - 0.04, 0.24, 0.032, 0.008, "#8c6642");
  return (benchCache = calibrateBoardMesh(mesh, 1.30, 1.2, 1.0));
}

function buildNsBinMesh(): CityMesh {
  if (binCache) return binCache;
  const mesh = cityMesh();
  bevelBox(mesh, 0, 0, 0, 0.72, 0.88, 0.38, 0.024, "#243d75");
  bevelBox(mesh, 0, 0.88, 0, 0.74, 0.14, 0.40, 0.020, "#a8b0b8");
  for (const dir of [-1, 1] as const) {
    mesh.box(-0.16, 0.68, dir * 0.195, 0.24, 0.12, 0.012, "#15181c");
    mesh.box(0.16, 0.68, dir * 0.195, 0.24, 0.12, 0.012, "#15181c");
    mesh.box(-0.16, 0.56, dir * 0.195, 0.22, 0.04, 0.008, "#e6b800");
    mesh.box(0.16, 0.56, dir * 0.195, 0.22, 0.04, 0.008, "#3e8ed0");
  }
  return (binCache = calibrateBoardMesh(mesh, 0.85, 1.2, 1.0));
}

// How far the middle of a line may lie from the edge of the platform its trains call at, in metres.
const TRACK_REACH_M = 3;

const SPOORS = ["4b", "7a", "10b", "15b"] as const;

type AmsMountSpec =
  | { readonly mode: "ceiling"; readonly hangerLenM: number; readonly roofH: number }
  | { readonly mode: "ground"; readonly centerHeightM: number; readonly postHalfSpanM: number };

/** The one line and direction whose trains stop at the platform, or none where no train of the map does. */
function trainsBeside(ring: readonly Point2[]): { readonly services: readonly string[]; readonly stopIds: readonly string[] } {
  const { u, lo, hi } = orientedBox(ring);
  for (const line of cityTransit("amsterdam")?.lines ?? []) {
    const stop = line.stops.find(({ id }) => id === "centraal-station");
    if (line.mode !== "train" || line.underground || !stop) continue;
    // The platforms lie one behind the other along a track: a train stops at the one its stop lies on.
    const along = stop.at[0] * u[0] + stop.at[1] * u[1];
    if (along < lo[0] || along > hi[0]) continue;
    const { distance, forward } = platformBesideLine(line, ringCentre(ring));
    if ((distance - (hi[1] - lo[1]) / 2) * CITY_UNIT < TRACK_REACH_M) return { services: [`line-${line.id}`], stopIds: platformStopIds(line, stop.id, forward) };
  }
  return { services: [], stopIds: [] };
}

interface AmsterdamCtaMount {
  readonly id: string; readonly spoorLabel: string; readonly spec: PlatformDepartureSpec;
  readonly at: readonly [number, number, number]; readonly heading: number; readonly postPoints: readonly (readonly [number, number])[];
  readonly mount: AmsMountSpec;
}

const layoutCache = new WeakMap<CityMap, {
  readonly ctas: readonly AmsterdamCtaMount[];
  readonly signs: readonly { readonly id: string; readonly kind: "name" | "exit"; readonly at: readonly [number, number, number]; readonly heading: number; readonly postPoints: readonly (readonly [number, number])[]; readonly mount: AmsMountSpec }[];
  readonly props: readonly { readonly id: string; readonly kind: "bench" | "bin"; readonly at: readonly [number, number, number]; readonly heading: number }[];
}>();

function resolveAmsterdamLayout(map: CityMap) {
  const cached = layoutCache.get(map);
  if (cached) return cached;
  const sheds = shedFrames(map), unit = 1 / CITY_UNIT, platY = RAILWAY_PLATFORM_Y;
  const islandCovers: MapCover[] = map.cover.filter((c) => {
    const ring = c.rings[0];
    if (c.kind !== "platform" || !ring || ring.length < 3) return false;
    if (!sheds.some((s) => inFootprint(ringCentre(ring), s.building.rings))) return false;
    const b = orientedBox(ring);
    return (b.hi[0] - b.lo[0]) * CITY_UNIT >= 80 && (b.hi[1] - b.lo[1]) * CITY_UNIT >= 3.4 && (b.hi[1] - b.lo[1]) * CITY_UNIT <= 11.5;
  });

  const ctas: AmsterdamCtaMount[] = [];
  const signs: { readonly id: string; readonly kind: "name" | "exit"; readonly at: readonly [number, number, number]; readonly heading: number; readonly postPoints: readonly (readonly [number, number])[]; readonly mount: AmsMountSpec }[] = [];
  const props: { readonly id: string; readonly kind: "bench" | "bin"; readonly at: readonly [number, number, number]; readonly heading: number }[] = [];

  islandCovers.forEach((cover, pIdx) => {
    const ring = cover.rings[0]!, { u, v, lo, hi } = orientedBox(ring);
    const midT = (lo[1] + hi[1]) / 2, span = hi[0] - lo[0];
    const along = Math.atan2(u[1], u[0]), across = along + Math.PI / 2;
    const spoor = SPOORS[pIdx % SPOORS.length]!, calls = trainsBeside(ring);
    const ptAt = (f: number): readonly [number, number] => [u[0] * (lo[0] + span * f) + v[0] * midT, u[1] * (lo[0] + span * f) + v[1] * midT];
    const clearOfWall = (pt: readonly [number, number], hdg: number, halfW: number): boolean => {
      const ax = Math.cos(hdg), az = Math.sin(hdg), off = (halfW + 0.35) * unit;
      return !insideSolidBuilding(map, pt)
        && !insideSolidBuilding(map, [pt[0] + ax * off, pt[1] + az * off])
        && !insideSolidBuilding(map, [pt[0] - ax * off, pt[1] - az * off]);
    };

    const trains = calls.stopIds.length > 0;
    for (const [k, f] of [0.22, 0.50, 0.78].entries()) {
      const pt = ptAt(f), roofH = liveRoofHeightAbove(map, pt, platY);
      if (!clearOfWall(pt, across, AMSTERDAM_CTA_METRICS.totalWidthM / 2)) continue;
      if (roofH !== undefined && roofH <= 14.5) {
        const posts = safePlatformSpot(map, ring, pt, across, trains ? 0.56 : 0.28);
        if (!posts) continue;
        const centerH = 3.85, hangerLenM = Math.max(0.5, roofH - (centerH + AMSTERDAM_CTA_METRICS.totalHeightM / 2) + 0.15);
        ctas.push({
          id: `ams-cta-p${pIdx}-${k}`, spoorLabel: spoor,
          spec: { stationId: "amsterdam-centraal", platformLabel: `Spoor ${spoor}`, ...calls, formatService: formatNsService },
          at: [pt[0], platY + centerH * unit, pt[1]], heading: across, postPoints: posts,
          mount: { mode: "ceiling", hangerLenM, roofH },
        });
      } else {
        const wide = resolveGroundPostSpot(map, ring, pt, across, 1.14), gSpot = trains || !wide ? wide : resolveGroundPostSpot(map, ring, pt, across, ctaWidthM(false) / 2 + 0.065);
        if (!gSpot) continue;
        const centerH = 3.15;
        ctas.push({
          id: `ams-cta-p${pIdx}-${k}`, spoorLabel: spoor,
          spec: { stationId: "amsterdam-centraal", platformLabel: `Spoor ${spoor}`, ...calls, formatService: formatNsService },
          at: [pt[0], platY + centerH * unit, pt[1]], heading: across, postPoints: gSpot.posts,
          mount: { mode: "ground", centerHeightM: centerH, postHalfSpanM: gSpot.halfSpanM },
        });
      }
    }
    for (const [k, f, kind] of [[0, 0.36, "name"], [1, 0.64, "exit"]] as const) {
      const pt = ptAt(f), hdg = kind === "name" ? along : across, roofH = liveRoofHeightAbove(map, pt, platY);
      const hh = kind === "name" ? 0.22 : 0.21;
      if (!clearOfWall(pt, hdg, kind === "name" ? 1.20 : 0.46)) continue;
      if (roofH !== undefined && roofH <= 14.5) {
        const posts = safePlatformSpot(map, ring, pt, hdg, kind === "name" ? 0.82 : 0.28);
        if (posts) {
          const centerH = 3.95, hangerLenM = Math.max(0.5, roofH - (centerH + hh) + 0.15);
          signs.push({ id: `ams-${kind}-p${pIdx}-${k}`, kind, at: [pt[0], platY + centerH * unit, pt[1]], heading: hdg, postPoints: posts, mount: { mode: "ceiling", hangerLenM, roofH } });
        }
      } else {
        const gSpot = resolveGroundPostSpot(map, ring, pt, hdg, kind === "name" ? 1.26 : 0.54);
        if (gSpot) {
          const centerH = 3.15;
          signs.push({ id: `ams-${kind}-p${pIdx}-${k}`, kind, at: [pt[0], platY + centerH * unit, pt[1]], heading: hdg, postPoints: gSpot.posts, mount: { mode: "ground", centerHeightM: centerH, postHalfSpanM: gSpot.halfSpanM } });
        }
      }
    }
    for (const [k, f, kind] of [[0, 0.30, "bench"], [1, 0.44, "bin"], [2, 0.58, "bench"], [3, 0.72, "bin"]] as const) {
      const pt = ptAt(f);
      if (clearOfWall(pt, along, 0.6) && safePlatformSpot(map, ring, pt, along, 0)) props.push({ id: `ams-${kind}-p${pIdx}-${k}`, kind, at: [pt[0], platY, pt[1]], heading: along });
    }
  });

  const result = { ctas, signs, props };
  layoutCache.set(map, result);
  return result;
}

/** Returns inspectable placement metadata for Amsterdam Centraal screens, clocks and signs. */
export function amsterdamStationPlacements(map: CityMap): ScreenPlacementRecord[] {
  const layout = resolveAmsterdamLayout(map), M = AMSTERDAM_CTA_METRICS;
  return [
    ...layout.ctas.map((m): ScreenPlacementRecord => ({
      ...(m.spec.stopIds.length ? { departures: m.spec, kind: "screen", textHeightMetres: M.destinationTextHeightM } : { kind: "clock" }),
      id: m.id, cityId: "amsterdam", at: m.at, heading: m.heading, widthMetres: ctaWidthM(m.spec.stopIds.length > 0), heightMetres: M.totalHeightM,
      surface: "platform", postPoints: m.postPoints, mountMode: m.mount.mode, deckY: RAILWAY_PLATFORM_Y,
      ...(m.mount.mode === "ceiling" ? { roofHeightAboveDeckM: m.mount.roofH } : {}),
    })),
    ...layout.signs.map((s): ScreenPlacementRecord => ({
      id: s.id, cityId: "amsterdam", kind: "sign", at: s.at, heading: s.heading,
      widthMetres: s.kind === "name" ? 2.40 : 0.92, heightMetres: s.kind === "name" ? 0.44 : 0.42,
      surface: "platform", postPoints: s.postPoints, mountMode: s.mount.mode, deckY: RAILWAY_PLATFORM_Y,
      ...(s.mount.mode === "ceiling" ? { roofHeightAboveDeckM: s.mount.roofH } : {}),
      signTexts: s.kind === "name"
        ? [{ text: "Amsterdam Centraal", maxWidthM: 2.18, heightM: 0.175 }]
        : [{ text: "Uitgang", maxWidthM: 0.72, heightM: 0.115 }, { text: "Centrum", maxWidthM: 0.68, heightM: 0.082 }],
    })),
  ];
}

/** Builds all live TrafficInstance meshes for Amsterdam Centraal screens, clocks, signs and props. */
export function amsterdamStationScreenInstances(ctx: StationScreenContext): TrafficInstance[] {
  const layout = resolveAmsterdamLayout(ctx.map), out: TrafficInstance[] = [];
  for (const m of layout.ctas) {
    const deps = m.spec.stopIds.length ? computePlatformDepartures(m.spec, ctx.services, ctx.vehicles, ctx.renderTick, ctx.tickSeconds, 2) : undefined;
    out.push(toBoardInstance(`station-screen/${m.id}`, m.at, m.heading, buildAmsterdamNsCtaMesh(m.spoorLabel, deps, ctx.simSecondsOfDay, m.mount)));
  }
  for (const s of layout.signs) {
    const mesh = s.kind === "name" ? buildAmsterdamNameSignMesh(s.mount) : buildAmsterdamExitSignMesh(s.mount);
    out.push(toBoardInstance(`station-sign/${s.id}`, s.at, s.heading, mesh));
  }
  const benchMesh = buildNsBenchMesh(), binMesh = buildNsBinMesh();
  for (const p of layout.props) out.push(toBoardInstance(`station-prop/${p.id}`, p.at, p.heading, p.kind === "bench" ? benchMesh : binMesh, false));
  return out;
}

export function amsterdamScreenCacheStats() {
  return { size: ctaCache.size(), builds: ctaCache.builds() };
}
