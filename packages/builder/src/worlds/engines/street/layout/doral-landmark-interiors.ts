// Designed interiors for Trump National Doral Miami G20 2026 summit venues:
// - Legends Ballroom: monumental 21-delegation G20 plenary ring table,
//   23 leaders' chairs, U.S. presidency dais, 21 delegation flag standards, chandelier gold carpet medallion,
//   and simultaneous interpretation booths.
// - Trump National Doral Clubhouse: Crystal Ballroom with marble floor, gold inlay rings and diplomatic
//   reception tables overlooking the Blue Monster golf course.
import { citySolids, type CitySolids } from "../../../shared/layout/city-solids.ts";
import { inFootprint } from "../../../shared/layout/footprint-geometry.ts";
import type { FloorFixtures, PlaceFrame } from "../../../shared/layout/place-frame.ts";
import type { Point3 } from "./street-path-types.ts";

const FLOOR = 0.136;
const TAU = Math.PI * 2;
const WALNUT = "#4d3220";
const TABLE_TOP = "#f0eadc";
const CARPET_GOLD = "#d6b35e";
const CARPET_NAVY = "#213654";
const CARPET_CREAM = "#efe8d8";
const MARBLE_A = "#f4efe5";
const MARBLE_B = "#e4ddd0";
const CHAIR = "#3b424e";
const PODIUM = "#473020";
const FLAGS = [
  "#5a9bd4", "#234a8a", "#2b8a4b", "#c83737", "#c42e2e", "#2b4d8f", "#2f343c",
  "#d97a29", "#c83838", "#2d7c49", "#d43b3b", "#2a7545", "#2d4c8a", "#267346",
  "#2e7a48", "#32589c", "#c83232", "#264682", "#b83232", "#2a57a2", "#2a7546",
] as const;

function drawMarbleFloor(m: CitySolids, frame: PlaceFrame, x0: number, x1: number, z0: number, z1: number, step = 1.6): void {
  for (let x = x0; x < x1 - 0.1; x += step) {
    for (let z = z0 + 0.05, k = 0; z < z1 - 0.1; z += step, k++) {
      const xb = Math.min(x1, x + step - 0.02);
      const zb = Math.min(z1 - 0.05, z + step - 0.02);
      if (inFootprint([(x + xb) / 2, (z + zb) / 2], frame.rings)) {
        m.face([[x, FLOOR, z], [xb, FLOOR, z], [xb, FLOOR, zb], [x, FLOOR, zb]], (k + Math.round(Math.abs(x))) % 2 === 0 ? MARBLE_A : MARBLE_B);
      }
    }
  }
}

function drawG20PlenaryRing(m: CitySolids, cx: number, cz: number, rxOut: number, rzOut: number, rxIn: number, rzIn: number): void {
  const yTop = FLOOR + 0.44;
  const sides = 36;
  for (let i = 0; i < sides; i++) {
    const a = (i * TAU) / sides, b = ((i + 1) * TAU) / sides;
    const p = (rx: number, rz: number, y: number, t: number): Point3 => [cx + rx * Math.cos(t), y, cz + rz * Math.sin(t)];
    m.face([p(rxIn, rzIn, yTop, a), p(rxOut, rzOut, yTop, a), p(rxOut, rzOut, yTop, b), p(rxIn, rzIn, yTop, b)], WALNUT);
    const mInX = rxIn + (rxOut - rxIn) * 0.18, mOutX = rxOut - (rxOut - rxIn) * 0.18;
    const mInZ = rzIn + (rzOut - rzIn) * 0.18, mOutZ = rzOut - (rzOut - rzIn) * 0.18;
    m.face([p(mInX, mInZ, yTop + 0.008, a), p(mOutX, mOutZ, yTop + 0.008, a), p(mOutX, mOutZ, yTop + 0.008, b), p(mInX, mInZ, yTop + 0.008, b)], TABLE_TOP);
    m.face([p(rxOut, rzOut, FLOOR + 0.08, a), p(rxOut, rzOut, FLOOR + 0.08, b), p(rxOut, rzOut, yTop, b), p(rxOut, rzOut, yTop, a)], WALNUT);
    m.face([p(rxIn, rzIn, FLOOR + 0.08, b), p(rxIn, rzIn, FLOOR + 0.08, a), p(rxIn, rzIn, yTop, a), p(rxIn, rzIn, yTop, b)], WALNUT);
  }
  // 23 G20 summit leaders' seats around the oval ring.
  const seats = 23;
  for (let i = 0; i < seats; i++) {
    const a = (i * TAU) / seats;
    const x = cx + Math.cos(a) * (rxOut + 0.48);
    const z = cz + Math.sin(a) * (rzOut + 0.48);
    m.box(x, FLOOR, z, 0.36, 0.34, 0.36, CHAIR, a);
    m.box(cx + Math.cos(a) * (rxOut + 0.64), FLOOR + 0.22, cz + Math.sin(a) * (rzOut + 0.64), 0.1, 0.46, 0.36, CHAIR, a);
  }
}

/** Designed interior fixtures for the Legends Ballroom (G20 plenary and upper track rooms). */
export function doralBallroomFixtures(frame: PlaceFrame): FloorFixtures[] {
  const { layout } = frame;
  const [z0, z1] = layout.hall, [x0, x1] = layout.hallRun;
  const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
  const spanX = Math.max(6, x1 - x0), spanZ = Math.max(5, z1 - z0);

  // Floor 0: Legends Ballroom (G20 leaders plenary).
  const grand = citySolids();
  drawMarbleFloor(grand, frame, x0, x1, z0, z1, 1.8);
  const rxOut = Math.min(spanX * 0.28, 5.2);
  const rzOut = Math.min(spanZ * 0.34, 3.8);
  const rxIn = rxOut * 0.64, rzIn = rzOut * 0.6;

  // Grand ballroom carpet with gold medallion border.
  grand.oval(cx, FLOOR + 0.005, cz, rxOut + 1.5, rzOut + 1.35, CARPET_GOLD, 32);
  grand.oval(cx, FLOOR + 0.009, cz, rxOut + 1.32, rzOut + 1.18, CARPET_NAVY, 32);
  grand.oval(cx, FLOOR + 0.012, cz, rxIn * 0.72, rzIn * 0.72, CARPET_CREAM, 24);
  grand.oval(cx, FLOOR + 0.015, cz, rxIn * 0.34, rzIn * 0.34, CARPET_GOLD, 20);
  drawG20PlenaryRing(grand, cx, cz, rxOut, rzOut, rxIn, rzIn);

  // 21 delegation flag standards along the north ceremonial backdrop wall.
  const flagZ = Math.max(z0 + 0.6, cz - rzOut - 1.2);
  const flagSpan = Math.min(spanX * 0.72, 11.5);
  for (let i = 0; i < 21; i++) {
    const fx = cx - flagSpan / 2 + (flagSpan * i) / 20;
    if (!inFootprint([fx, flagZ], frame.rings)) continue;
    grand.box(fx, FLOOR, flagZ, 0.12, 0.1, 0.12, CARPET_GOLD);
    grand.box(fx, FLOOR + 0.1, flagZ, 0.04, 1.65, 0.04, CARPET_GOLD);
    grand.box(fx + 0.14, FLOOR + 1.24, flagZ, 0.28, 0.4, 0.04, FLAGS[i % FLAGS.length]!);
  }

  // U.S. Presidency dais & lectern on the east side, interpreter booths on the south side.
  const daisX = Math.min(x1 - 1.1, cx + rxOut + 1.7);
  if (inFootprint([daisX, cz], frame.rings)) {
    grand.box(daisX, FLOOR, cz, 1.0, 0.26, 2.6, CARPET_NAVY);
    grand.box(daisX, FLOOR + 0.26, cz, 0.55, 0.85, 0.75, PODIUM);
  }
  const boothZ = Math.min(z1 - 0.55, cz + rzOut + 1.25);
  for (let i = -3; i <= 3; i++) {
    const bx = cx + i * 1.45;
    if (inFootprint([bx, boothZ], frame.rings)) {
      grand.box(bx, FLOOR, boothZ, 1.2, 1.3, 0.58, WALNUT);
      grand.box(bx, FLOOR + 0.68, boothZ - 0.28, 1.0, 0.5, 0.05, "#7898b0");
    }
  }

  // Floor 1: upper salons (sherpa and ministerial plenary).
  const upper = citySolids();
  drawMarbleFloor(upper, frame, x0, x1, z0, z1, 1.8);
  upper.box(cx, FLOOR + 0.008, cz, Math.min(spanX * 0.65, 9.0), 0.01, Math.min(spanZ * 0.52, 4.0), CARPET_CREAM);
  for (const offset of [-spanX * 0.22, 0, spanX * 0.22]) {
    const tx = cx + offset;
    if (!inFootprint([tx, cz], frame.rings)) continue;
    upper.oval(tx, FLOOR + 0.44, cz, 1.05, 1.05, TABLE_TOP, 16);
    upper.box(tx, FLOOR, cz, 0.45, 0.44, 0.45, WALNUT);
  }

  return [
    {
      faces: grand.faces,
      labels: [
        { name: "Legends Ballroom · G20 Plenary", at: [cx, 1.0, cz] },
        { name: "Interpreter Booths", at: [cx, 1.4, boothZ] },
      ],
    },
    {
      faces: upper.faces,
      labels: [{ name: "Upper Salons · Sherpa Plenary", at: [cx, 0.8, cz] }],
    },
  ];
}

/** Designed interior fixtures for Trump National Doral Clubhouse (Crystal Ballroom & Terrace). */
export function doralClubhouseFixtures(frame: PlaceFrame): FloorFixtures[] {
  const { layout } = frame;
  const [z0, z1] = layout.hall, [x0, x1] = layout.hallRun;
  const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
  const spanX = Math.max(4, x1 - x0);

  const crystal = citySolids();
  drawMarbleFloor(crystal, frame, x0, x1, z0, z1, 1.4);
  for (const offset of [-spanX * 0.24, 0, spanX * 0.24]) {
    const tx = cx + offset;
    if (!inFootprint([tx, cz], frame.rings)) continue;
    crystal.oval(tx, FLOOR + 0.008, cz, 1.25, 1.25, CARPET_GOLD, 20);
    crystal.oval(tx, FLOOR + 0.012, cz, 1.12, 1.12, CARPET_CREAM, 20);
    crystal.oval(tx, FLOOR + 0.45, cz, 0.72, 0.72, TABLE_TOP, 16);
    crystal.box(tx, FLOOR, cz, 0.32, 0.45, 0.32, WALNUT);
  }

  return [
    { faces: [], labels: [{ name: "Clubhouse Lobby & Bilateral Terrace", at: [cx, 0.7, cz] }] },
    { faces: crystal.faces, labels: [{ name: "Crystal Ballroom", at: [cx, 0.85, cz] }] },
  ];
}
