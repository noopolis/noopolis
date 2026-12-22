// Live Berlin Hauptbahnhof screens (concourse, upper S-Bahn LCDs, 7.6 m x 3.3 m hall master departure boards)
// and live simulation-synced Bahnhofsuhr analog clocks across all levels (Detailed look only).
import { renderLook, type RenderLook } from "../../../core/index.ts";
import { drawSignLine, type CityMesh, type TrafficInstance } from "../../../shared/three/index.ts";
import { CITY_UNIT } from "../layout/city-map-format.ts";
import { GROUND_Y } from "../layout/city-map-levels.ts";
import { findHauptbahnhof, hauptbahnhofFrame } from "../layout/berlin-landmark-hauptbahnhof-frame.ts";
import { computePlatformDepartures, formatDepartureMinutes, type StationDeparture } from "../layout/station-departures.ts";
import { berlinHauptbahnhofBoards, HBF_SBAHN_SERVICES, hbfCurvePoint } from "./berlin-hbf-boards.ts";
import { buildDepartureBoardMesh } from "./station-departure-board.ts";
import { BERLIN_SBAHN_BOARD_THEME } from "./station-departure-themes.ts";
import {
  addRecessedBezel, calibrateBoardMesh, cityMesh, createScreenCache, drawAnalogClockFace,
  drawFaceRect, formatDepartureClockTime, selfLit, simClockParts, toBoardInstance,
  type StationScreenContext,
} from "./station-screens-kit.ts";

const masterBoardCache = createScreenCache(60);
const clockCache = createScreenCache(120);

const MASTER_W = 7.6, MASTER_H = 3.3, MASTER_D = 0.28;

function drawMasterFace(
  mesh: CityMesh,
  departures: readonly StationDeparture[],
  simSecondsOfDay: number,
  dir: 1 | -1,
): void {
  const hw = MASTER_W / 2, hh = MASTER_H / 2;
  const rev = dir < 0;
  const xPos = (lx: number) => dir * lx;
  const faceZ = dir * (MASTER_D / 2 - 0.036);
  const stripeZ = dir * (MASTER_D / 2 - 0.026);
  const badgeZ = dir * (MASTER_D / 2 - 0.016);
  const textZ = dir * (MASTER_D / 2 - 0.004);
  const rect = (x0: number, x1: number, y0: number, y1: number, z: number, hex: string) =>
    drawFaceRect(mesh, x0, x1, y0, y1, z, selfLit(hex), dir);

  // Deep DB blue board face and darker header band
  rect(-hw + 0.08, hw - 0.08, -hh + 0.08, hh - 0.08, faceZ, "#0d1f4e");
  rect(-hw + 0.08, hw - 0.08, hh - 0.56, hh - 0.08, stripeZ, "#081434");
  rect(-hw + 0.08, hw - 0.08, hh - 0.60, hh - 0.56, badgeZ, "#4d7ac0");

  const { hhmm } = simClockParts(simSecondsOfDay);
  drawSignLine(mesh, "Abfahrt  Departures", {
    x: xPos(-hw + 1.95), y: hh - 0.34, z: textZ, height: 0.24, width: 3.5, depth: 0, face: selfLit("#f7f9ff"), reverse: rev,
  });
  drawSignLine(mesh, hhmm, {
    x: xPos(hw - 0.72), y: hh - 0.34, z: textZ, height: 0.25, width: 1.15, depth: 0, face: selfLit("#fce055"), reverse: rev,
  });

  if (!departures.length) {
    drawSignLine(mesh, "Berlin Hauptbahnhof", {
      x: 0, y: -0.1, z: textZ, height: 0.28, width: MASTER_W * 0.72, depth: 0, face: selfLit("#dce6ff"), reverse: rev,
    });
    return;
  }

  const rows = departures.slice(0, 6);
  const rowStep = 0.41;
  rows.forEach((dep, idx) => {
    const ry = hh - 0.86 - idx * rowStep;
    if (idx % 2 === 1) rect(-hw + 0.14, hw - 0.14, ry - 0.18, ry + 0.19, stripeZ, "#132963");
    const depClock = formatDepartureClockTime(simSecondsOfDay, dep.remainingSeconds);
    const minStr = formatDepartureMinutes(dep.remainingSeconds, dep.atPlatform, dep.status, BERLIN_SBAHN_BOARD_THEME.labels);
    const badgeHex = dep.line.startsWith("S") ? "#0f7a3e" : "#c8181f";
    rect(-hw + 1.15, -hw + 2.05, ry - 0.14, ry + 0.15, badgeZ, badgeHex);
    drawSignLine(mesh, depClock, {
      x: xPos(-hw + 0.62), y: ry, z: textZ, height: 0.19, width: 0.85, depth: 0, face: selfLit("#f7f9ff"), reverse: rev,
    });
    drawSignLine(mesh, dep.line, {
      x: xPos(-hw + 1.60), y: ry, z: textZ, height: 0.18, width: 0.78, depth: 0, face: selfLit("#ffffff"), reverse: rev,
    });
    drawSignLine(mesh, dep.destination, {
      x: xPos(0.10), y: ry, z: textZ, height: 0.20, width: 2.85, depth: 0, face: selfLit("#f7f9ff"), reverse: rev,
    });
    drawSignLine(mesh, minStr, {
      x: xPos(hw - 1.35), y: ry, z: textZ, height: 0.17, width: 0.95, depth: 0,
      face: selfLit(dep.atPlatform ? "#fce055" : "#cfe0ff"), reverse: rev,
    });
    const plat = idx % 2 === 0 ? "Gl. 15" : "Gl. 16";
    drawSignLine(mesh, plat, {
      x: xPos(hw - 0.48), y: ry, z: textZ, height: 0.19, width: 0.72, depth: 0, face: selfLit("#fce055"), reverse: rev,
    });
  });
}

function buildMasterBoardMesh(departures: readonly StationDeparture[], simSecondsOfDay: number): CityMesh {
  const minuteBucket = Math.floor(((simSecondsOfDay % 86400) + 86400) % 86400 / 60);
  const depKey = departures.slice(0, 6).map((d) => `${d.line}|${d.destination}|${d.minutes}|${d.atPlatform ? 1 : 0}`).join(";");
  return masterBoardCache.getOrBuild(`hbf-master::${minuteBucket}::${depKey}`, () => {
    const mesh = cityMesh();
    mesh.box(0, -MASTER_H / 2, 0, MASTER_W, MASTER_H, MASTER_D - 0.10, "#151a22");
    addRecessedBezel(mesh, 0, MASTER_W, MASTER_H, MASTER_D, 0.08, 0.08, 0.08, 0.04, "#1e2530");
    for (const dir of [1, -1] as const) drawMasterFace(mesh, departures, simSecondsOfDay, dir);
    return calibrateBoardMesh(mesh, Math.hypot(MASTER_W / 2, MASTER_H / 2, MASTER_D / 2) + 0.2, 1.35, 1.48);
  });
}

// The shared clock face stacks its dial, marks and hands 2.5 mm apart: too thin for these clocks, which are read from
// across a hall. Its layers stand this many times further out.
const CLOCK_LAYER_STRETCH = 6;

function buildLiveClockMesh(radius: number, simSecondsOfDay: number): CityMesh {
  const sec = Math.floor(((simSecondsOfDay % 86400) + 86400) % 86400);
  const rKey = Math.round(radius * 100);
  return clockCache.getOrBuild(`hbf-clk::${rKey}::${sec}`, () => {
    const mesh = cityMesh();
    const d = 0.24;
    mesh.box(0, -radius, 0, radius * 2.02, radius * 2.02, d - 0.08, "#1f242b");
    for (const dir of [1, -1] as const) {
      const first = mesh.vertices.length, face = dir * (d / 2);
      drawAnalogClockFace(mesh, 0, 0, face, radius, simSecondsOfDay, "ns", dir);
      for (let i = first + 2; i < mesh.vertices.length; i += 6) mesh.vertices[i] = face + (mesh.vertices[i]! - face) * CLOCK_LAYER_STRETCH;
    }
    return calibrateBoardMesh(mesh, radius * 1.4, 1.15, 1.32);
  });
}

/** Builds all live Berlin Hauptbahnhof screens, master hall boards, and live Bahnhofsuhr clocks (Detailed look only). */
export function berlinHbfLiveScreenInstances(
  ctx: StationScreenContext,
  cutawayFloor?: number | null,
  look: RenderLook = renderLook(),
): TrafficInstance[] {
  if (look !== "detailed" || ctx.cityId !== "berlin") return [];
  const hbf = findHauptbahnhof(ctx.map);
  if (!hbf) return [];
  const frame = hauptbahnhofFrame(hbf);
  const at = (sM: number, tM: number, zM: number): readonly [number, number, number] => [
    frame.centre[0] + (frame.ew[0] * sM + frame.ns[0] * tM) / CITY_UNIT,
    GROUND_Y + zM / CITY_UNIT,
    frame.centre[1] + (frame.ew[1] * sM + frame.ns[1] * tM) / CITY_UNIT,
  ];
  const faceNS = frame.yaw;
  const faceEW = frame.yaw + Math.PI / 2;
  const underground = cutawayFloor === 0;
  const out: TrafficInstance[] = [];

  if (!underground) {
    // 1. Concourse & upper S-Bahn platform DB LCD screens (using shared station-departure-board.ts renderer)
    if (ctx.services) {
      const mounts = berlinHauptbahnhofBoards(ctx.map, look);
      for (const mount of mounts) {
        const deps = computePlatformDepartures(mount.spec, ctx.services, ctx.vehicles, ctx.renderTick, ctx.tickSeconds, mount.maxEntries ?? 2);
        const mesh = buildDepartureBoardMesh(mount, deps);
        out.push(toBoardInstance("departure-board/" + mount.id, mount.at, mount.heading, mesh, false));
      }
      // 2. Two 7.6 m x 3.3 m live Main Hall master departure boards (north & south, clear of 1. OG handrails)
      const eastDeps = computePlatformDepartures({
        stationId: "berlin-hauptbahnhof", platformLabel: "Abfahrt", stopIds: ["hauptbahnhof"], services: HBF_SBAHN_SERVICES,
        formatService: (svc) => {
          const code = svc.replace(/^line-/, "").toUpperCase();
          const dests: Record<string, string> = { S3: "Erkner", S5: "Strausberg Nord", S7: "Ahrensfelde", S9: "Flughafen BER" };
          return { line: code, destination: dests[code] ?? "Ostbahnhof" };
        },
      }, ctx.services, ctx.vehicles, ctx.renderTick, ctx.tickSeconds, 4);
      const westDeps = computePlatformDepartures({
        stationId: "berlin-hauptbahnhof", platformLabel: "Abfahrt", stopIds: ["hauptbahnhof"], services: HBF_SBAHN_SERVICES,
        formatService: (svc) => {
          const code = svc.replace(/^line-/, "").toUpperCase();
          const dests: Record<string, string> = { S3: "Spandau", S5: "Westkreuz", S7: "Potsdam Hbf", S9: "Spandau" };
          return { line: code, destination: dests[code] ?? "Westkreuz" };
        },
      }, ctx.services, ctx.vehicles, ctx.renderTick, ctx.tickSeconds, 4);
      const merged: StationDeparture[] = [];
      for (let i = 0; i < 4; i++) {
        if (eastDeps[i]) merged.push(eastDeps[i]!);
        if (westDeps[i]) merged.push(westDeps[i]!);
      }
      const masterMesh = buildMasterBoardMesh(merged, ctx.simSecondsOfDay);
      out.push(
        toBoardInstance("hbf-master-board/north", at(0.0, -29.5, 7.65), faceNS, masterMesh, true),
        toBoardInstance("hbf-master-board/south", at(0.0, 23.2, 7.45), faceNS, masterMesh, true),
      );
    }

    // 3. Live Bahnhofsuhr analog clocks (portals, plazas, concourse, master boards, upper platforms)
    const clkPortal = buildLiveClockMesh(0.60, ctx.simSecondsOfDay);
    const clkHall = buildLiveClockMesh(0.50, ctx.simSecondsOfDay);
    const clkPlat = buildLiveClockMesh(0.40, ctx.simSecondsOfDay);
    out.push(
      toBoardInstance("hbf-clock/portal-south", at(0.0, 80.52, 5.45), faceNS, clkPortal, true),
      toBoardInstance("hbf-clock/portal-north", at(0.0, -80.52, 5.45), faceNS, clkPortal, true),
      toBoardInstance("hbf-clock/plaza-south", at(0.0, 89.5, 4.65), faceNS, clkHall, true),
      toBoardInstance("hbf-clock/plaza-north", at(0.0, -89.5, 4.65), faceNS, clkHall, true),
      toBoardInstance("hbf-clock/hall-south", at(2.6, 68.0, 4.38), faceNS, clkHall, true),
      toBoardInstance("hbf-clock/hall-north", at(2.6, -68.0, 4.38), faceNS, clkHall, true),
      toBoardInstance("hbf-clock/master-north", at(5.25, -29.5, 8.20), faceNS, clkHall, true),
      toBoardInstance("hbf-clock/master-south", at(5.25, 23.2, 8.00), faceNS, clkHall, true),
    );
    const platOffs = [-21.2, -1.6, 18.3] as const;
    for (let pi = 0; pi < platOffs.length; pi++) {
      const po = platOffs[pi]!;
      const pz = pi === 0 ? 15.15 : 14.95;
      for (const sPos of [-34.0, 0.0, 34.0]) {
        const [cs, ct] = hbfCurvePoint(sPos + 1.2, po + 2.1);
        out.push(toBoardInstance(`hbf-clock/upper-${pi}-${sPos}`, at(cs, ct, pz), faceEW, clkPlat, true));
      }
    }
  } else {
    // Underground Tiefbahnhof live analog clocks on both lower platforms
    const clkTief = buildLiveClockMesh(0.38, ctx.simSecondsOfDay);
    for (const ps of [-7.0, 7.0]) {
      for (const ct of [-15.38, 20.62]) {
        out.push(toBoardInstance(`hbf-clock/tief-${ps}-${ct}`, at(ps, ct, 4.05), faceNS, clkTief, true));
      }
    }
  }

  return out;
}
