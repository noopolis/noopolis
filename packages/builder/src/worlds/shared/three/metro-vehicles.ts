// Underground rapid-transit metro train models in small-profile (2.30 m wide) and large-profile (2.65 m wide)
// coupled 3-car sets, third-rail powered (no roof pantograph), with open-cabin variants and translucent glazing
// so seated riders are clearly visible inside when a station cutaway opens.
import { illuminated, type MeshSink } from "./city-mesh.ts";
import { glass, tyres, wheel } from "./vehicle-parts.ts";

const BODY_YELLOW = "#efc319";
const WINDOW_DARK = "#1d2126";
const ROOF_GREY = "#cfd5da";
const COUPLER = "#2c3138";
const FLOOR_TONE = "#2c393c";
const SEAT_CUSHION = "#305270";
const SEAT_BACK = "#243d54";

// Coupled 3-car geometry (model metres; at scale=0.7 -> 1 model metre = 1.68 real metres).
// Small profile: 2.30 m wide -> 1.36 model metres. Large profile: 2.65 m wide -> 1.56 model metres.
// Standard 1,435 mm rail gauge -> half-gauge wheel offset = 0.427 model metres.
const CAR_CENTERS = [-5.35, 0, 5.35] as const;
const CAR_HALF = 2.52;
const WHEEL_HALF_GAUGE = 0.427;

interface MetroDims {
  readonly width: number;
  readonly roof: number;
  readonly floorY: number;
}

const SMALL_DIMS: MetroDims = { width: 1.36, roof: 1.42, floorY: 0.48 };
const LARGE_DIMS: MetroDims = { width: 1.56, roof: 1.58, floorY: 0.52 };

export const METRO_SEAT_XS: readonly number[] = [
  ...CAR_CENTERS.flatMap((cx) => [cx + 1.55, cx + 0.55, cx - 0.55, cx - 1.55]),
];

function metroSeat(m: MeshSink, x: number, y: number, z: number, width: number): void {
  m.box(x, y - 0.07, z, 0.24, 0.07, width, SEAT_CUSHION);
  m.box(x - 0.11, y - 0.02, z, 0.055, 0.24, width, SEAT_BACK);
}

function drawCarSolid(m: MeshSink, cx: number, d: MetroDims, frontEnd: boolean, rearEnd: boolean): void {
  const { width, roof } = d;
  const len = CAR_HALF * 2;
  m.box(cx, 0.14, 0, len - 0.45, 0.20, width - 0.20, tyres);
  m.box(cx, 0.30, 0, len, roof - 0.30, width, BODY_YELLOW);
  m.box(cx, roof, 0, len - 0.12, 0.07, width * 0.90, ROOF_GREY);
  for (const side of [-1, 1]) {
    const z = side * (width / 2 + 0.008);
    m.box(cx, 0.66, z, len - 0.26, roof - 0.84, 0.018, WINDOW_DARK);
    for (const doorX of [-1.42, 0, 1.42]) {
      m.box(cx + doorX, 0.34, z + side * 0.008, 0.58, roof - 0.46, 0.016, BODY_YELLOW);
      m.box(cx + doorX, 0.66, z + side * 0.014, 0.44, roof - 0.84, 0.012, WINDOW_DARK);
    }
    for (const bogie of [-1.58, 1.58]) {
      for (const axle of [-0.20, 0.20]) wheel(m, cx + bogie + axle, 0.17, side * WHEEL_HALF_GAUGE, 0.16, 0.09);
    }
  }
  if (frontEnd) {
    const x = cx + CAR_HALF + 0.01;
    m.box(x, 0.64, 0, 0.04, roof - 0.80, width * 0.82, WINDOW_DARK);
    m.box(x + 0.015, roof - 0.16, 0, 0.03, 0.12, width * 0.62, illuminated("#ffe078"));
    for (const side of [-1, 1]) m.box(x + 0.015, 0.44, side * (width * 0.32), 0.04, 0.09, 0.16, illuminated("#fff0b0"));
  }
  if (rearEnd) {
    const x = cx - CAR_HALF - 0.01;
    m.box(x, 0.64, 0, 0.04, roof - 0.80, width * 0.82, WINDOW_DARK);
    for (const side of [-1, 1]) m.box(x - 0.015, 0.44, side * (width * 0.32), 0.04, 0.09, 0.16, illuminated("#e04838", true));
  }
}

function drawCarOpen(m: MeshSink, cx: number, d: MetroDims, frontEnd: boolean, rearEnd: boolean): void {
  const { width, roof, floorY } = d;
  const len = CAR_HALF * 2;
  m.box(cx, 0.14, 0, len - 0.45, 0.20, width - 0.20, tyres);
  m.box(cx, 0.30, 0, len - 0.06, floorY - 0.28, width - 0.04, BODY_YELLOW);
  m.box(cx, floorY, 0, len - 0.18, 0.03, width - 0.16, FLOOR_TONE);
  for (const side of [-1, 1]) {
    const zWall = side * (width / 2 - 0.04);
    m.box(cx, floorY, zWall, len, 0.24, 0.08, BODY_YELLOW);
    m.box(cx, roof - 0.10, zWall, len, 0.10, 0.08, BODY_YELLOW);
    for (const pillar of [-2.35, -0.92, 0.92, 2.35]) {
      m.box(cx + pillar, floorY + 0.24, zWall, 0.08, roof - floorY - 0.34, 0.07, BODY_YELLOW);
    }
    for (const bogie of [-1.58, 1.58]) {
      for (const axle of [-0.20, 0.20]) wheel(m, cx + bogie + axle, 0.17, side * WHEEL_HALF_GAUGE, 0.16, 0.09);
    }
  }
  const endWall = (endX: number): void => {
    m.box(endX, 0.30, 0, 0.12, roof - 0.30, width, BODY_YELLOW);
  };
  endWall(cx + CAR_HALF - 0.06);
  endWall(cx - CAR_HALF + 0.06);
  if (frontEnd) {
    const x = cx + CAR_HALF + 0.01;
    m.box(x, 0.64, 0, 0.04, roof - 0.80, width * 0.82, WINDOW_DARK);
    m.box(x + 0.015, roof - 0.16, 0, 0.03, 0.12, width * 0.62, illuminated("#ffe078"));
    for (const side of [-1, 1]) m.box(x + 0.015, 0.44, side * (width * 0.32), 0.04, 0.09, 0.16, illuminated("#fff0b0"));
  }
  if (rearEnd) {
    const x = cx - CAR_HALF - 0.01;
    m.box(x, 0.64, 0, 0.04, roof - 0.80, width * 0.82, WINDOW_DARK);
    for (const side of [-1, 1]) m.box(x - 0.015, 0.44, side * (width * 0.32), 0.04, 0.09, 0.16, illuminated("#e04838", true));
  }
  const seatZ = width * 0.26;
  for (const dx of [1.55, 0.55, -0.55, -1.55]) {
    for (const side of [-1, 1]) metroSeat(m, cx + dx, floorY + 0.12, side * seatZ, 0.26);
  }
}

function drawCouplers(m: MeshSink, d: MetroDims): void {
  for (const gapX of [-2.675, 2.675]) {
    m.box(gapX, 0.34, 0, 0.34, d.roof - 0.40, d.width * 0.72, COUPLER);
  }
}

function drawCanopy(m: MeshSink, d: MetroDims): void {
  const len = CAR_HALF * 2 - 0.18;
  for (const cx of CAR_CENTERS) {
    for (const side of [-1, 1]) {
      m.box(cx, d.floorY + 0.24, side * (d.width / 2 - 0.02), len, d.roof - d.floorY - 0.34, 0.022, glass);
    }
    m.box(cx, d.roof - 0.01, 0, len, 0.05, d.width - 0.16, ROOF_GREY);
  }
}

/** Small-profile coupled 3-car yellow metro train (2.30 m wide, third-rail, no pantograph). */
export function smallProfileMetro(m: MeshSink): void {
  CAR_CENTERS.forEach((cx, i) => drawCarSolid(m, cx, SMALL_DIMS, i === CAR_CENTERS.length - 1, i === 0));
  drawCouplers(m, SMALL_DIMS);
}

/** Open-cabin small-profile metro train showing seated riders inside. */
export function openSmallProfileMetro(m: MeshSink): void {
  CAR_CENTERS.forEach((cx, i) => drawCarOpen(m, cx, SMALL_DIMS, i === CAR_CENTERS.length - 1, i === 0));
  drawCouplers(m, SMALL_DIMS);
}

export function smallProfileMetroCanopy(m: MeshSink): void { drawCanopy(m, SMALL_DIMS); }

/** Large-profile coupled 3-car yellow metro train (2.65 m wide, third-rail, no pantograph). */
export function largeProfileMetro(m: MeshSink): void {
  CAR_CENTERS.forEach((cx, i) => drawCarSolid(m, cx, LARGE_DIMS, i === CAR_CENTERS.length - 1, i === 0));
  drawCouplers(m, LARGE_DIMS);
}

/** Open-cabin large-profile metro train showing seated riders inside. */
export function openLargeProfileMetro(m: MeshSink): void {
  CAR_CENTERS.forEach((cx, i) => drawCarOpen(m, cx, LARGE_DIMS, i === CAR_CENTERS.length - 1, i === 0));
  drawCouplers(m, LARGE_DIMS);
}

export function largeProfileMetroCanopy(m: MeshSink): void { drawCanopy(m, LARGE_DIMS); }
