// New York MTA Subway 2026 B-Division LCD PA/CIS countdown clocks (with authentic
// inverted-white 0 MIN arriving row and colored circular route bullets), black Helvetica
// street-portal lintels and green globe lamps placed strictly at mapped stair portals.
import { drawSignLine, type CityMesh, type Material, type TrafficInstance } from "../../../shared/three/index.ts";
import type { CityMap } from "../layout/city-map-data.ts";
import { CITY_UNIT } from "../layout/city-map-format.ts";
import { GROUND_Y } from "../layout/city-map-levels.ts";
import { cityTransit } from "../layout/city-transit-data.ts";
import {
  computePlatformDepartures, type PlatformDepartureSpec, type StationDeparture,
} from "../layout/station-departures.ts";
import {
  addBirdSpikes, addGlassReflection, addRecessedBezel, addTwinHangers, bevelBox,
  calibrateBoardMesh, cityMesh, createScreenCache, drawFaceDisc, drawFaceRect,
  insideSolidBuilding, nearestRailGapMetres, roundPole, selfLit, simClockParts,
  toBoardInstance, type ScreenPlacementRecord, type StationScreenContext,
} from "./station-screens-kit.ts";

export const NEW_YORK_PACIS_METRICS = {
  widthM: 1.22, heightM: 0.36, depthM: 0.16, lcdFaceHeightM: 0.28, minuteDigitHeightM: 0.068,
} as const;

const MTA_CASE = "#171a1e", MTA_BLUE = "#2668cc", MTA_INVERT_BG = "#e6eef8", MTA_INVERT_INK = "#102654";
const MTA_DELAY_BG = "#c97e12", MTA_CANCEL_BG = "#b52828", MTA_WHITE = "#f5f8fc";
const MTA_IRON_GREEN = "#1c4230", MTA_GLOBE_GREEN = "#2eb85c";

interface MtaRouteStyle {
  readonly code: string; readonly bg: string; readonly ink: string;
  readonly fwd: readonly [string, string]; readonly rev: readonly [string, string];
}

const MTA_ROUTES: Readonly<Record<string, MtaRouteStyle>> = {
  "line-mta-1": { code: "1", bg: "#ee352e", ink: "#ffffff", fwd: ["Downtown & Ferry", "South Ferry"], rev: ["Uptown & Bronx", "Van Cortlandt 242 St"] },
  "line-mta-a": { code: "A", bg: "#2850ad", ink: "#ffffff", fwd: ["Downtown & Bklyn", "Far Rockaway"], rev: ["Uptown & Wash Hts", "Inwood 207 St"] },
  "line-mta-e": { code: "E", bg: "#2850ad", ink: "#ffffff", fwd: ["Downtown", "World Trade Ctr"], rev: ["Uptown & Queens", "Jamaica Center"] },
  "line-mta-f": { code: "F", bg: "#ff6319", ink: "#ffffff", fwd: ["Downtown & Bklyn", "Coney Island"], rev: ["Uptown & Queens", "Jamaica 179 St"] },
  "line-mta-q": { code: "Q", bg: "#fccc0a", ink: "#12151a", fwd: ["Downtown & Bklyn", "Coney Island"], rev: ["Uptown & 2 Ave", "96 Street"] },
  "line-mta-6": { code: "6", bg: "#00933c", ink: "#ffffff", fwd: ["Downtown", "Brooklyn Bridge"], rev: ["Uptown & Bronx", "Pelham Bay Park"] },
  "line-mta-7": { code: "7", bg: "#b933ad", ink: "#ffffff", fwd: ["Manhattan", "34 St Hudson Yds"], rev: ["Queens Express", "Flushing Main St"] },
};

const pacisCache = createScreenCache(160);
const lintelCache = new Map<string, CityMesh>();
let columnPlateCache: CityMesh | undefined;

function routeStyleForLine(lineCode: string): MtaRouteStyle {
  for (const style of Object.values(MTA_ROUTES)) if (style.code === lineCode) return style;
  return MTA_ROUTES["line-mta-q"]!;
}

function drawPacisFace(mesh: CityMesh, departures: readonly StationDeparture[], simSecondsOfDay: number, dir: 1 | -1): void {
  const M = NEW_YORK_PACIS_METRICS, hw = M.widthM / 2, hh = M.heightM / 2;
  const reverse = dir < 0, xPos = (lx: number) => dir * lx;
  const faceZ = dir * (M.depthM / 2 - 0.012), textZ = dir * (M.depthM / 2 - 0.006), bezelZ = dir * (M.depthM / 2 + 0.002);

  drawSignLine(mesh, "224-12-2", { x: xPos(-hw + 0.11), y: hh - 0.032, z: bezelZ, height: 0.018, width: 0.16, depth: 0, face: "#a8b0b8", reverse });
  drawFaceDisc(mesh, 0, hh - 0.020, bezelZ, 0.006, 8, selfLit("#3cf06a"), dir);
  drawSignLine(mesh, simClockParts(simSecondsOfDay).hhmmss, { x: xPos(hw - 0.12), y: hh - 0.032, z: bezelZ, height: 0.018, width: 0.18, depth: 0, face: selfLit("#dce6f2"), reverse });

  const sx0 = -hw + 0.034, sx1 = hw - 0.034, sy0 = -hh + 0.036, sy1 = hh - 0.044;
  const midY = (sy0 + sy1) / 2, rowH = (sy1 - sy0) / 2;

  for (let rowIdx = 0; rowIdx < 2; rowIdx++) {
    const entry = departures[rowIdx];
    const ry0 = rowIdx === 0 ? midY + 0.003 : sy0, ry1 = rowIdx === 0 ? sy1 : midY - 0.003;
    const isArriving = Boolean(entry && (entry.atPlatform || entry.remainingSeconds < 20) && entry.status === "on_time");
    const bgHex = !entry ? MTA_BLUE : entry.status === "cancelled" ? MTA_CANCEL_BG : entry.status === "delayed" ? MTA_DELAY_BG : isArriving ? MTA_INVERT_BG : MTA_BLUE;
    const inkCol: Material = isArriving ? MTA_INVERT_INK : selfLit(MTA_WHITE);
    const subCol: Material = isArriving ? "#2b467a" : selfLit("#d6e4fa");
    drawFaceRect(mesh, sx0, sx1, ry0, ry1, faceZ, selfLit(bgHex), dir);

    if (!entry) {
      drawSignLine(mesh, rowIdx === 0 ? "Subway Service" : "Next Train", { x: 0, y: ry0 + rowH * 0.30, z: textZ, height: 0.048, width: sx1 - sx0 - 0.10, depth: 0, face: selfLit(MTA_WHITE), reverse });
      continue;
    }

    const rStyle = routeStyleForLine(entry.line);
    drawSignLine(mesh, String(rowIdx + 1), { x: xPos(sx0 + 0.036), y: ry0 + rowH * 0.28, z: textZ, height: 0.056, width: 0.045, depth: 0, face: inkCol, reverse });
    const bx = sx0 + 0.115, by = (ry0 + ry1) / 2;
    drawFaceDisc(mesh, bx, by, faceZ + dir * 0.003, 0.044, 16, selfLit(rStyle.bg), dir);
    drawSignLine(mesh, rStyle.code, { x: xPos(bx), y: by - 0.026, z: textZ + dir * 0.002, height: 0.054, width: 0.052, depth: 0, face: rStyle.ink === "#ffffff" ? selfLit("#ffffff") : rStyle.ink, reverse });
    drawSignLine(mesh, entry.viaLines?.[0] || "Uptown & Queens", { x: xPos(sx0 + 0.50), y: ry0 + rowH * 0.50, z: textZ, height: 0.048, width: 0.64, depth: 0, face: inkCol, reverse });
    drawSignLine(mesh, entry.destination, { x: xPos(sx0 + 0.50), y: ry0 + rowH * 0.14, z: textZ, height: 0.032, width: 0.64, depth: 0, face: subCol, reverse });

    const numStr = entry.status === "cancelled" ? "X" : entry.status === "delayed" ? `+${Math.max(1, entry.delayMinutes)}` : isArriving ? "0" : String(Math.min(99, Math.max(1, entry.minutes)));
    const unitStr = entry.status === "cancelled" ? "CANC" : entry.status === "delayed" ? "LATE" : "MIN";
    drawSignLine(mesh, numStr, { x: xPos(sx1 - 0.085), y: ry0 + rowH * 0.34, z: textZ, height: M.minuteDigitHeightM, width: 0.14, depth: 0, face: inkCol, reverse });
    drawSignLine(mesh, unitStr, { x: xPos(sx1 - 0.085), y: ry0 + rowH * 0.08, z: textZ, height: 0.022, width: 0.12, depth: 0, face: subCol, reverse });
  }
  drawFaceRect(mesh, sx0, sx1, midY - 0.003, midY + 0.003, faceZ + dir * 0.002, selfLit(MTA_WHITE), dir);
  addGlassReflection(mesh, sx0, sx1, sy0, sy1, faceZ + dir * 0.001, dir, "#3868c8");
}

/** Builds a cached 2026 NYC MTA B-Division LCD PA/CIS screen CityMesh. */
export function buildNewYorkPacisMesh(
  departures: readonly StationDeparture[], simSecondsOfDay: number, hangerMode: "suspended" | "portal" = "suspended",
): CityMesh {
  const sec = Math.floor(((simSecondsOfDay % 86400) + 86400) % 86400);
  const depKey = departures.map((d) => `${d.line}|${d.destination}|${d.status}|${d.delayMinutes}|${d.atPlatform ? 0 : d.minutes}`).join(";");
  return pacisCache.getOrBuild(`nyc-pacis::${hangerMode}::${sec}::${depKey}`, () => {
    const M = NEW_YORK_PACIS_METRICS, hw = M.widthM / 2, hh = M.heightM / 2, mesh = cityMesh();
    mesh.box(0, -hh, 0, M.widthM, M.heightM, M.depthM - 0.026, MTA_CASE);
    addRecessedBezel(mesh, 0, M.widthM, M.heightM, M.depthM, 0.040, 0.032, 0.030, 0.020, MTA_CASE);
    for (const dir of [1, -1] as const) drawPacisFace(mesh, departures, simSecondsOfDay, dir);
    addTwinHangers(mesh, 0.36, hh, hangerMode === "portal" ? 0.34 : 1.15, 0.018, "#25292e", true);
    if (hangerMode === "portal") addBirdSpikes(mesh, -hw + 0.04, hw - 0.04, hh, 10);
    return calibrateBoardMesh(mesh, 1.85, 1.20, 1.26);
  });
}

function nycLintelNameLayout(stationName: string, routeCount: number): { readonly cx: number; readonly maxWidthM: number; readonly heightM: number } {
  const n = Math.min(4, Math.max(0, routeCount));
  const leftEdge = -0.66;
  const rightEdge = n > 0 ? 0.89 - (n - 1) * 0.125 - 0.052 - 0.05 : 0.90;
  const maxWidthM = Math.max(0.50, rightEdge - leftEdge);
  const heightM = Math.min(0.104, Math.max(0.064, maxWidthM / Math.max(8, stationName.length * 0.62)));
  return { cx: (leftEdge + rightEdge) / 2, maxWidthM, heightM };
}

/** Builds an authentic NYC MTA black Helvetica entrance lintel gantry with green globe lamps and route bullets. */
export function buildNewYorkEntranceLintelMesh(stationName: string, routeCodes: readonly string[]): CityMesh {
  const key = `${stationName}::${routeCodes.join(",")}`, cached = lintelCache.get(key);
  if (cached) return cached;
  const mesh = cityMesh(), w = 1.98, h = 0.36, d = 0.14;
  for (const px of [-w / 2 - 0.06, w / 2 + 0.06]) {
    roundPole(mesh, px, -2.55, 0.36, 0.042, MTA_IRON_GREEN);
    bevelBox(mesh, px, -2.55, 0, 0.14, 0.10, 0.14, 0.015, "#142e22");
    bevelBox(mesh, px, 0.34, 0, 0.24, 0.24, 0.24, 0.085, selfLit(MTA_GLOBE_GREEN));
  }
  // Matte black porcelain enamel overhead lintel box with crisp white top rule and red Exit badge.
  bevelBox(mesh, 0, -h / 2, 0, w, h, d, 0.010, "#111316");
  addBirdSpikes(mesh, -w / 2 + 0.06, w / 2 - 0.06, h / 2, 14);
  const shownRoutes = routeCodes.slice(0, 4);
  const nameFit = nycLintelNameLayout(stationName, shownRoutes.length);
  for (const dir of [1, -1] as const) {
    const fz = dir * (d / 2 + 0.002), tz = dir * (d / 2 + 0.007), rev = dir < 0, xPos = (lx: number) => dir * lx;
    drawFaceRect(mesh, -w / 2 + 0.02, w / 2 - 0.02, h / 2 - 0.045, h / 2 - 0.032, fz, selfLit("#eef2f6"), dir);
    drawSignLine(mesh, "Exit", { x: xPos(-w / 2 + 0.16), y: -0.045, z: tz, height: 0.095, width: 0.22, depth: 0, face: selfLit("#f04c3e"), reverse: rev });
    drawSignLine(mesh, stationName, { x: xPos(nameFit.cx), y: -nameFit.heightM * 0.45, z: tz, height: nameFit.heightM, width: nameFit.maxWidthM, depth: 0, face: selfLit("#f5f7fa"), reverse: rev });
    const startBx = 0.89 - (shownRoutes.length - 1) * 0.125;
    shownRoutes.forEach((code, idx) => {
      const style = routeStyleForLine(code), bx = startBx + idx * 0.125;
      drawFaceDisc(mesh, bx, -0.015, fz + dir * 0.002, 0.052, 16, selfLit(style.bg), dir);
      drawSignLine(mesh, style.code, { x: xPos(bx), y: -0.048, z: tz, height: 0.062, width: 0.058, depth: 0, face: style.ink === "#ffffff" ? selfLit("#ffffff") : style.ink, reverse: rev });
    });
  }
  const built = calibrateBoardMesh(mesh, 2.95, 1.42, 1.04);
  lintelCache.set(key, built);
  return built;
}

/** Builds a matte black Vignelli/Helvetica station name plate ("Times Square / 42 Street"). */
export function buildNewYorkColumnSignMesh(): CityMesh {
  if (columnPlateCache) return columnPlateCache;
  const mesh = cityMesh(), w = 0.88, h = 0.36, d = 0.05;
  bevelBox(mesh, 0, -h / 2, 0, w, h, d, 0.008, "#111316");
  for (const dir of [1, -1] as const) {
    const fz = dir * (d / 2 + 0.002), tz = dir * (d / 2 + 0.006), rev = dir < 0;
    drawFaceRect(mesh, -w / 2 + 0.02, w / 2 - 0.02, h / 2 - 0.042, h / 2 - 0.030, fz, selfLit("#eef2f6"), dir);
    drawSignLine(mesh, "Times Sq", { x: 0, y: 0.015, z: tz, height: 0.092, width: 0.72, depth: 0, face: selfLit("#f5f7fa"), reverse: rev });
    drawSignLine(mesh, "42 Street", { x: 0, y: -0.105, z: tz, height: 0.088, width: 0.72, depth: 0, face: selfLit("#f5f7fa"), reverse: rev });
  }
  return (columnPlateCache = calibrateBoardMesh(mesh, 0.65, 1.35, 1.04));
}

interface NewYorkPortalCluster {
  readonly id: string; readonly stationName: string; readonly routeCodes: readonly string[];
  readonly spec: PlatformDepartureSpec; readonly at: readonly [number, number, number]; readonly heading: number;
  readonly postPoints: readonly (readonly [number, number])[];
}

const nycLayoutCache = new WeakMap<CityMap, readonly NewYorkPortalCluster[]>();

function resolveNewYorkPortals(map: CityMap): readonly NewYorkPortalCluster[] {
  const cached = nycLayoutCache.get(map);
  if (cached) return cached;
  const transit = cityTransit("new-york"), unit = 1 / CITY_UNIT;
  const clusters: { id: string; name: string; at: readonly [number, number]; stopIds: string[]; services: string[]; codes: string[] }[] = [];

  for (const line of transit?.lines ?? []) {
    if (line.mode !== "subway") continue;
    const serviceId = `line-${line.id}`, style = MTA_ROUTES[serviceId];
    if (!style) continue;
    for (const stop of line.stops) {
      if (stop.edge || !stop.entrance) continue;
      const near = clusters.find((c) => Math.hypot(c.at[0] - stop.entrance![0], c.at[1] - stop.entrance![1]) < 16);
      if (near) {
        if (!near.services.includes(serviceId)) near.services.push(serviceId);
        if (!near.codes.includes(style.code)) near.codes.push(style.code);
        for (const sid of [stop.id, `${stop.id}-r`]) if (!near.stopIds.includes(sid)) near.stopIds.push(sid);
      } else {
        clusters.push({
          id: `nyc-portal-${stop.id}`,
          name: stop.name
            .replace(/\s*-\s*42nd Street/i, " - 42 St")
            .replace(/Lexington Avenue/gi, "Lexington Av")
            .replace(/Avenue/gi, "Av")
            .replace(/Street/gi, "St")
            .replace(/\s*Bus Terminal/i, ""),
          at: stop.entrance, stopIds: [stop.id, `${stop.id}-r`], services: [serviceId], codes: [style.code],
        });
      }
    }
  }

  clusters.sort((a, b) => b.services.length - a.services.length);
  const out: NewYorkPortalCluster[] = [];
  for (const c of clusters) {
    if (insideSolidBuilding(map, c.at) || nearestRailGapMetres(map, c.at) < 2.2) continue;
    const halfSpan = 1.05 * unit;
    let heading = 0.51;
    let posts: readonly (readonly [number, number])[] | undefined;
    for (const candidateHdg of [0.51, 0.51 + Math.PI / 2, 0, Math.PI / 2]) {
      const ax = Math.cos(candidateHdg), az = Math.sin(candidateHdg);
      const pts: readonly (readonly [number, number])[] = [[c.at[0] + ax * halfSpan, c.at[1] + az * halfSpan], [c.at[0] - ax * halfSpan, c.at[1] - az * halfSpan]];
      if (!pts.some((pt) => insideSolidBuilding(map, pt) || nearestRailGapMetres(map, pt) < 2.2)) {
        heading = candidateHdg;
        posts = pts;
        break;
      }
    }
    if (!posts) continue;
    out.push({
      id: c.id, stationName: c.name, routeCodes: c.codes,
      spec: {
        stationId: c.id, platformLabel: c.name, stopIds: c.stopIds, services: c.services,
        formatService: (svc, sid) => {
          const st = MTA_ROUTES[svc] ?? MTA_ROUTES["line-mta-1"]!;
          const [dirTxt, term] = sid.endsWith("-r") ? st.rev : st.fwd;
          return { line: st.code, destination: term, viaLines: [dirTxt, ""] };
        },
      },
      at: [c.at[0], GROUND_Y + 2.55 * unit, c.at[1]], heading, postPoints: posts,
    });
  }
  nycLayoutCache.set(map, out);
  return out;
}

/** Returns inspectable placement metadata for New York MTA entrance portals and PA/CIS screens. */
export function newYorkStationPlacements(map: CityMap): ScreenPlacementRecord[] {
  const M = NEW_YORK_PACIS_METRICS;
  return resolveNewYorkPortals(map).flatMap((p): ScreenPlacementRecord[] => {
    const nameFit = nycLintelNameLayout(p.stationName, p.routeCodes.length);
    return [
      { id: `${p.id}-pacis`, cityId: "new-york", kind: "screen", at: [p.at[0], p.at[1] - 0.42 / CITY_UNIT, p.at[2]], heading: p.heading, widthMetres: M.widthM, heightMetres: M.heightM, textHeightMetres: M.minuteDigitHeightM, surface: "portal", postPoints: p.postPoints, mountMode: "portal", deckY: GROUND_Y },
      {
        id: `${p.id}-lintel`, cityId: "new-york", kind: "sign", at: p.at, heading: p.heading, widthMetres: 1.98, heightMetres: 0.36, surface: "portal", postPoints: p.postPoints, mountMode: "portal", deckY: GROUND_Y,
        signTexts: [
          { text: "Exit", maxWidthM: 0.22, heightM: 0.095 },
          { text: p.stationName, maxWidthM: nameFit.maxWidthM, heightM: nameFit.heightM },
        ],
      },
    ];
  });
}

/** Builds all live TrafficInstance meshes for New York MTA subway portals and PA/CIS screens. */
export function newYorkStationScreenInstances(ctx: StationScreenContext): TrafficInstance[] {
  const unit = 1 / CITY_UNIT, out: TrafficInstance[] = [];
  for (const p of resolveNewYorkPortals(ctx.map)) {
    const deps = computePlatformDepartures(p.spec, ctx.services, ctx.vehicles, ctx.renderTick, ctx.tickSeconds, 2);
    out.push(toBoardInstance(`station-sign/${p.id}-lintel`, p.at, p.heading, buildNewYorkEntranceLintelMesh(p.stationName, p.routeCodes)));
    out.push(toBoardInstance(`station-screen/${p.id}-pacis`, [p.at[0], p.at[1] - 0.42 * unit, p.at[2]], p.heading, buildNewYorkPacisMesh(deps, ctx.simSecondsOfDay, "portal")));
  }
  return out;
}
