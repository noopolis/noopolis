// Live Berlin Hauptbahnhof screens (concourse, upper S-Bahn LCDs, the departure boards of both halls)
// and live simulation-synced Bahnhofsuhr analog clocks across all levels (Detailed look only).
import { renderLook, type RenderLook } from "../../../core/index.ts";
import { drawSignLine, type CityMesh, type TrafficInstance } from "../../../shared/three/index.ts";
import { CITY_UNIT } from "../layout/city-map-format.ts";
import { GROUND_Y } from "../layout/city-map-levels.ts";
import { findHauptbahnhof, hauptbahnhofFrame } from "../layout/berlin-landmark-hauptbahnhof-frame.ts";
import { hbfDepartures, type HbfDeparture } from "../layout/berlin-hbf-departures.ts";
import { hbfTrackOffset } from "../layout/berlin-hbf-tracks.ts";
import { formatDepartureMinutes } from "../layout/station-departures.ts";
import { berlinHauptbahnhofBoards, hbfCurvePoint } from "./berlin-hbf-boards.ts";
import { buildDepartureBoardMesh } from "./station-departure-board.ts";
import { BERLIN_SBAHN_BOARD_THEME } from "./station-departure-themes.ts";
import {
  addRecessedBezel, calibrateBoardMesh, cityMesh, createScreenCache, drawAnalogClockFace,
  drawFaceRect, formatDepartureClockTime, selfLit, simClockParts, toBoardInstance,
  type StationScreenContext,
} from "./station-screens-kit.ts";

const masterBoardCache = createScreenCache(60);
const clockCache = createScreenCache(120);

const MASTER_D = 0.28;
/** The board in the south hall hangs free with two faces; the north one is three screens side by side on the column row. */
const SOUTH_BOARD = { width: 7.6, height: 3.3, rows: 6, faces: [1, -1] as const };
const NORTH_BOARD = { width: 4.24, height: 2.55, rows: 4, faces: [1] as const };
type MasterBoard = typeof SOUTH_BOARD | typeof NORTH_BOARD;

function drawMasterFace(
  mesh: CityMesh,
  board: MasterBoard,
  departures: readonly HbfDeparture[],
  simSecondsOfDay: number,
  dir: 1 | -1,
): void {
  const hw = board.width / 2, hh = board.height / 2;
  // Columns share the width in one proportion on both boards.
  const k = board.width / 7.6;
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
    x: xPos(-hw + 1.95 * k), y: hh - 0.34, z: textZ, height: 0.24, width: 3.5 * k, depth: 0, face: selfLit("#f7f9ff"), reverse: rev,
  });
  drawSignLine(mesh, hhmm, {
    x: xPos(hw - 0.72 * k), y: hh - 0.34, z: textZ, height: 0.25, width: 1.15 * k, depth: 0, face: selfLit("#fce055"), reverse: rev,
  });

  if (!departures.length) {
    drawSignLine(mesh, "Berlin Hauptbahnhof", {
      x: 0, y: -0.1, z: textZ, height: 0.28, width: board.width * 0.72, depth: 0, face: selfLit("#dce6ff"), reverse: rev,
    });
    return;
  }

  const rows = departures.slice(0, board.rows);
  const rowStep = 0.41;
  rows.forEach((dep, idx) => {
    const ry = hh - 0.86 - idx * rowStep;
    if (idx % 2 === 1) rect(-hw + 0.14, hw - 0.14, ry - 0.18, ry + 0.19, stripeZ, "#132963");
    const depClock = formatDepartureClockTime(simSecondsOfDay, dep.remainingSeconds);
    const minStr = formatDepartureMinutes(dep.remainingSeconds, dep.atPlatform, dep.status, BERLIN_SBAHN_BOARD_THEME.labels);
    const badgeHex = dep.line.startsWith("S") ? "#0f7a3e" : dep.line === "ICE" ? "#7d8794" : "#c8181f";
    rect(-hw + 1.15 * k, -hw + 2.05 * k, ry - 0.14, ry + 0.15, badgeZ, badgeHex);
    drawSignLine(mesh, depClock, {
      x: xPos(-hw + 0.62 * k), y: ry, z: textZ, height: 0.19, width: 0.85 * k, depth: 0, face: selfLit("#f7f9ff"), reverse: rev,
    });
    drawSignLine(mesh, dep.line, {
      x: xPos(-hw + 1.60 * k), y: ry, z: textZ, height: 0.18, width: 0.78 * k, depth: 0, face: selfLit("#ffffff"), reverse: rev,
    });
    drawSignLine(mesh, dep.destination, {
      x: xPos(0.10 * k), y: ry, z: textZ, height: 0.20, width: 2.85 * k, depth: 0, face: selfLit("#f7f9ff"), reverse: rev,
    });
    drawSignLine(mesh, minStr, {
      x: xPos(hw - 1.35 * k), y: ry, z: textZ, height: 0.17, width: 0.95 * k, depth: 0,
      face: selfLit(dep.atPlatform ? "#fce055" : "#cfe0ff"), reverse: rev,
    });
    drawSignLine(mesh, `Gl. ${dep.track}`, {
      x: xPos(hw - 0.48 * k), y: ry, z: textZ, height: 0.19, width: 0.72 * k, depth: 0, face: selfLit("#fce055"), reverse: rev,
    });
  });
}

function buildMasterBoardMesh(board: MasterBoard, departures: readonly HbfDeparture[], simSecondsOfDay: number): CityMesh {
  const { width, height, rows, faces } = board;
  const minuteBucket = Math.floor(((simSecondsOfDay % 86400) + 86400) % 86400 / 60);
  const depKey = departures.slice(0, rows).map((d) => `${d.line}|${d.destination}|${d.track}|${d.minutes}|${d.atPlatform ? 1 : 0}`).join(";");
  return masterBoardCache.getOrBuild(`hbf-master::${width}::${minuteBucket}::${depKey}`, () => {
    const mesh = cityMesh();
    mesh.box(0, -height / 2, 0, width, height, MASTER_D - 0.10, "#151a22");
    addRecessedBezel(mesh, 0, width, height, MASTER_D, 0.08, 0.08, 0.08, 0.04, "#1e2530");
    for (const dir of faces) drawMasterFace(mesh, board, departures, simSecondsOfDay, dir);
    return calibrateBoardMesh(mesh, Math.hypot(width / 2, height / 2, MASTER_D / 2) + 0.2, 1.35, 1.48);
  });
}

// The shared clock face stacks its dial, marks and hands 2.5 mm apart: too thin for these clocks, which are read from
// across a hall. Its layers stand this many times further out, and the rim this many times further back.
const CLOCK_LAYER_STRETCH = 8, CLOCK_RIM_STRETCH = 20;

/** A clock with two faces that shows the simulation's time: in a square case, or in a round one with a `dial` of its own colour. */
export function buildLiveClockMesh(radius: number, simSecondsOfDay: number, dial?: string): CityMesh {
  const sec = Math.floor(((simSecondsOfDay % 86400) + 86400) % 86400);
  const rKey = Math.round(radius * 100);
  return clockCache.getOrBuild(`hbf-clk::${rKey}::${sec}::${dial ?? ""}`, () => {
    const mesh = cityMesh();
    const d = 0.24;
    if (dial) roundCase(mesh, radius * 1.06, d / 2 - 0.02);
    else mesh.box(0, -radius, 0, radius * 2.02, radius * 2.02, d - 0.08, "#1f242b");
    for (const dir of [1, -1] as const) {
      const first = mesh.vertices.length, face = dir * (d / 2);
      drawAnalogClockFace(mesh, 0, 0, face, radius, simSecondsOfDay, dial ? "jr" : "ns", dir, dial);
      for (let i = first + 2; i < mesh.vertices.length; i += 6) {
        const out = mesh.vertices[i]! - face;
        mesh.vertices[i] = face + out * (out * dir < 0 ? CLOCK_RIM_STRETCH : CLOCK_LAYER_STRETCH);
      }
    }
    return calibrateBoardMesh(mesh, radius * 1.4, 1.15, 1.32);
  });
}

function roundCase(mesh: CityMesh, r: number, half: number): void {
  const at = (i: number, z: number): [number, number, number] => [Math.cos(i * Math.PI / 14) * r, Math.sin(i * Math.PI / 14) * r, z];
  for (let i = 0; i < 28; i++) mesh.face([at(i, half), at(i, -half), at(i + 1, -half), at(i + 1, half)], "#2b3036", 0.8 + 0.2 * Math.sin((i + 0.5) * Math.PI / 14));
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
  const intoHall = frame.yaw - Math.PI / 2;
  const underground = cutawayFloor === 0;
  const out: TrafficInstance[] = [];

  if (!underground) {
    // 1. Concourse & upper S-Bahn platform DB LCD screens (using shared station-departure-board.ts renderer)
    if (ctx.services) {
      const departures = hbfDepartures(ctx.map, ctx.services, ctx.vehicles, ctx.scenery, ctx.renderTick, ctx.tickSeconds);
      for (const mount of berlinHauptbahnhofBoards(ctx.map, look)) {
        const mesh = buildDepartureBoardMesh(mount, departures.filter((d) => mount.tracks.includes(d.track)).slice(0, mount.maxEntries ?? 2));
        out.push(toBoardInstance("departure-board/" + mount.id, mount.at, mount.heading, mesh, false));
      }
      // 2. The departure boards of both halls
      out.push(toBoardInstance("hbf-master-board/south", at(0.0, 23.2, 7.45), faceNS, buildMasterBoardMesh(SOUTH_BOARD, departures, ctx.simSecondsOfDay), true));
      for (let screen = 0; screen < 3; screen++) {
        const listed = departures.slice(screen * NORTH_BOARD.rows, (screen + 1) * NORTH_BOARD.rows);
        // Read from the hall, facing east, the first screen is the one on the left: the south end
        out.push(toBoardInstance(`hbf-master-board/north-${screen}`, at(-16.79, -73.8 - screen * 4.3, 4.42), intoHall,
          buildMasterBoardMesh(NORTH_BOARD, listed, ctx.simSecondsOfDay), true));
      }
    }

    // 3. Live Bahnhofsuhr analog clocks (portals, plazas, concourse, master boards, upper platforms)
    const clkHall = buildLiveClockMesh(0.50, ctx.simSecondsOfDay);
    const clkPlat = buildLiveClockMesh(0.40, ctx.simSecondsOfDay);
    out.push(
      toBoardInstance("hbf-clock/plaza-south", at(0.8, 82.0, 5.60), faceNS, clkHall, true),
      toBoardInstance("hbf-clock/hall-south", at(2.6, 68.0, 4.38), faceNS, clkHall, true),
      toBoardInstance("hbf-clock/hall-north", at(7.3, -69.1, 3.65), faceNS, clkHall, true),
      toBoardInstance("hbf-clock/master-south", at(5.25, 23.2, 8.00), faceNS, clkHall, true),
    );
    // Upper platforms, each beside the hanging sign over its middle line
    for (const [north, south, z] of [["16", "15", 15.15], ["14", "13", 14.95], ["12", "11", 14.95]] as const) {
      for (const a of [-34.0, 0.0, 34.0]) {
        const [cs, ct] = hbfCurvePoint(a + 1.2, (hbfTrackOffset(north, a) + hbfTrackOffset(south, a)) / 2 + 2.1);
        out.push(toBoardInstance(`hbf-clock/upper-${north}-${a}`, at(cs, ct, z), faceEW, clkPlat, true));
      }
    }
  } else {
    // Underground Tiefbahnhof live analog clocks on the lower platforms
    const clkTief = buildLiveClockMesh(0.38, ctx.simSecondsOfDay);
    // Beside the signs over the two middle platforms, which drift east with their tracks
    for (const ps of [-9.75, 10.8]) {
      for (const ct of [-20.8, 32.0]) out.push(toBoardInstance(`hbf-clock/tief-${ps}-${ct}`, at(ps + 0.0122 * ct, ct, 4.45), faceNS, clkTief, true));
    }
  }

  return out;
}
