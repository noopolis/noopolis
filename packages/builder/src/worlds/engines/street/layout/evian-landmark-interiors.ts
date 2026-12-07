// Designed interiors for Evian-les-Bains G7 2026 venues:
// - Hotel Royal: Salon Royal Plenary Hall (circular G7 table, leaders' chairs, host podium, 8 delegation flags,
//   interpreters' booths) + Bel Etage Bilateral Gallery and Suites.
// - Palais Lumiere: International Press Centre (press briefing stage, lectern, media desk rows, camera risers,
//   and wire-service newsroom desks).
// - Casino d'Evian: Leaders' Working Dinner Banquet Hall.
import { citySolids, type CitySolids } from "../../../shared/layout/city-solids.ts";
import { inFootprint } from "../../../shared/layout/footprint-geometry.ts";
import type { FloorFixtures, PlaceFrame } from "../../../shared/layout/place-frame.ts";
import type { Point3 } from "./street-path-types.ts";

const FLOOR = 0.136;
const TAU = Math.PI * 2;
const WOOD = "#5c3b24";
const BAIZE = "#2a4e6c";
const CARPET_RED = "#7d2d35";
const CARPET_BLUE = "#2b496b";
const GOLD = "#d4b464";
const MARBLE_A = "#efeae0";
const MARBLE_B = "#ddd6c7";
const CHAIR = "#3c4654";
const PODIUM = "#4a3322";
const SCREEN = "#1f344c";
const FLAG_COLORS = ["#c83737", "#234a8a", "#2b3038", "#2d7a47", "#d94343", "#2b478b", "#325288", "#2d5ca8"] as const;

function drawMarbleFloor(m: CitySolids, frame: PlaceFrame, x0: number, x1: number, z0: number, z1: number, step = 1.4): void {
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

function drawRingTable(m: CitySolids, cx: number, cz: number, outerR: number, innerR: number, seats: number, baize: string): void {
  const yTop = FLOOR + 0.44;
  const sides = 24;
  for (let i = 0; i < sides; i++) {
    const a = (i * TAU) / sides, b = ((i + 1) * TAU) / sides;
    const p = (r: number, y: number, t: number): Point3 => [cx + r * Math.cos(t), y, cz + r * Math.sin(t)];
    // Polished timber table rim + baize inlay.
    m.face([p(innerR, yTop, a), p(outerR, yTop, a), p(outerR, yTop, b), p(innerR, yTop, b)], WOOD);
    const midIn = innerR + (outerR - innerR) * 0.2;
    const midOut = outerR - (outerR - innerR) * 0.2;
    m.face([p(midIn, yTop + 0.008, a), p(midOut, yTop + 0.008, a), p(midOut, yTop + 0.008, b), p(midIn, yTop + 0.008, b)], baize);
    // Outer apron.
    m.face([p(outerR, FLOOR + 0.08, a), p(outerR, FLOOR + 0.08, b), p(outerR, yTop, b), p(outerR, yTop, a)], WOOD);
    m.face([p(innerR, FLOOR + 0.08, b), p(innerR, FLOOR + 0.08, a), p(innerR, yTop, a), p(innerR, yTop, b)], WOOD);
  }
  // Leaders' chairs around the table.
  const chairR = outerR + 0.45;
  for (let i = 0; i < seats; i++) {
    const a = (i * TAU) / seats;
    const x = cx + Math.cos(a) * chairR;
    const z = cz + Math.sin(a) * chairR;
    m.box(x, FLOOR, z, 0.36, 0.34, 0.36, CHAIR, a);
    m.box(cx + Math.cos(a) * (chairR + 0.16), FLOOR + 0.22, cz + Math.sin(a) * (chairR + 0.16), 0.1, 0.46, 0.36, CHAIR, a);
  }
}

function drawFlagRow(m: CitySolids, cx: number, cz: number, count: number, span: number): void {
  const step = count > 1 ? span / (count - 1) : 0;
  for (let i = 0; i < count; i++) {
    const fx = cx - span / 2 + i * step;
    m.box(fx, FLOOR, cz, 0.14, 0.12, 0.14, GOLD);
    m.box(fx, FLOOR + 0.12, cz, 0.04, 1.55, 0.04, GOLD);
    m.box(fx + 0.18, FLOOR + 1.18, cz, 0.34, 0.42, 0.04, FLAG_COLORS[i % FLAG_COLORS.length]!);
  }
}

/** Designed interior fixtures for Hotel Royal: Plenary Hall on floor 0, Bilateral Gallery on floor 1. */
export function hotelRoyalFixtures(frame: PlaceFrame): FloorFixtures[] {
  const { layout } = frame;
  const [z0, z1] = layout.hall, [x0, x1] = layout.hallRun;
  const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
  const spanX = Math.max(4, x1 - x0), spanZ = Math.max(3, z1 - z0);

  // Floor 0: Salon Royal Plenary Hall.
  const plenary = citySolids();
  drawMarbleFloor(plenary, frame, x0, x1, z0, z1, 1.4);
  const rOut = Math.min(spanX * 0.22, spanZ * 0.36, 3.2);
  const rIn = Math.max(0.6, rOut * 0.56);
  // Ceremonial blue-and-gold plenary carpet medallion.
  plenary.oval(cx, FLOOR + 0.006, cz, rOut + 1.15, rOut + 1.15, GOLD, 24);
  plenary.oval(cx, FLOOR + 0.01, cz, rOut + 1.0, rOut + 1.0, CARPET_BLUE, 24);
  drawRingTable(plenary, cx, cz, rOut, rIn, 10, BAIZE);

  // Host presidency podium and 8 delegation flag standards behind the table.
  const flagZ = Math.max(z0 + 0.55, cz - rOut - 0.95);
  if (inFootprint([cx, flagZ], frame.rings)) {
    drawFlagRow(plenary, cx, flagZ, 8, Math.min(spanX * 0.55, 5.2));
  }
  const podiumX = Math.min(x1 - 0.8, cx + rOut + 1.5);
  if (inFootprint([podiumX, cz], frame.rings)) {
    plenary.box(podiumX, FLOOR, cz, 0.7, 0.85, 0.9, PODIUM);
    plenary.box(podiumX, FLOOR + 0.85, cz, 0.5, 0.08, 0.75, GOLD);
  }
  // Simultaneous interpretation booths along the south edge of the hall.
  const boothZ = Math.min(z1 - 0.45, cz + rOut + 0.95);
  for (let i = -2; i <= 2; i++) {
    const bx = cx + i * 1.35;
    if (inFootprint([bx, boothZ], frame.rings)) {
      plenary.box(bx, FLOOR, boothZ, 1.1, 1.25, 0.55, WOOD);
      plenary.box(bx, FLOOR + 0.65, boothZ - 0.26, 0.92, 0.48, 0.05, "#7898b0");
    }
  }

  // Floor 1: Bel Etage Bilateral Gallery overlooking Lake Geneva.
  const bilat = citySolids();
  drawMarbleFloor(bilat, frame, x0, x1, z0, z1, 1.5);
  bilat.box(cx, FLOOR + 0.006, cz, Math.max(2, spanX - 2.0), 0.01, Math.min(spanZ * 0.48, 2.0), CARPET_RED);
  // Two diplomatic lounge seating groupings along the gallery.
  for (const offset of [-spanX * 0.22, spanX * 0.22]) {
    const lx = cx + offset;
    if (!inFootprint([lx, cz], frame.rings)) continue;
    bilat.box(lx, FLOOR, cz, 1.2, 0.36, 0.7, WOOD);
    bilat.box(lx, FLOOR, cz - 0.65, 1.1, 0.44, 0.4, CHAIR);
    bilat.box(lx, FLOOR, cz + 0.65, 1.1, 0.44, 0.4, CHAIR);
  }

  return [
    {
      faces: plenary.faces,
      labels: [
        { name: "Salon Royal · G7 Plenary", at: [cx, 0.9, cz] },
        { name: "Interpreter Booths", at: [cx, 1.4, boothZ] },
      ],
    },
    {
      faces: bilat.faces,
      labels: [{ name: "Bel Étage · Bilateral Gallery", at: [cx, 0.7, cz] }],
    },
    {
      faces: [],
      labels: [{ name: "Heads of Delegation Suites", at: [cx, 0.7, cz] }],
    },
  ];
}

/** Designed interior fixtures for Palais Lumiere: International Press Centre and Summit Newsroom. */
export function pressCentreFixtures(frame: PlaceFrame): FloorFixtures[] {
  const { layout } = frame;
  const [z0, z1] = layout.hall, [x0, x1] = layout.hallRun;
  const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
  const spanX = Math.max(4, x1 - x0), spanZ = Math.max(3, z1 - z0);

  const press = citySolids();
  drawMarbleFloor(press, frame, x0, x1, z0, z1, 1.4);

  // Press briefing stage & blue summit backdrop at the west end of the hall.
  const stageX = x0 + Math.min(2.2, spanX * 0.2);
  const stageW = Math.min(spanZ * 0.72, 4.8);
  if (inFootprint([stageX, cz], frame.rings)) {
    press.box(stageX, FLOOR, cz, 1.8, 0.3, stageW, CARPET_BLUE);
    press.box(stageX - 0.75, FLOOR + 0.3, cz, 0.14, 1.65, stageW * 0.92, SCREEN);
    press.box(stageX - 0.66, FLOOR + 1.45, cz, 0.06, 0.24, stageW * 0.65, GOLD);
    // Lectern at front of stage.
    press.box(stageX + 0.45, FLOOR + 0.3, cz, 0.42, 0.82, 0.55, PODIUM);
  }

  // Rows of accredited journalists' press desks facing the briefing stage.
  const deskStart = stageX + 2.2;
  const deskEnd = x1 - 1.4;
  for (let x = deskStart; x < deskEnd; x += 1.45) {
    if (!inFootprint([x, cz], frame.rings)) continue;
    for (const side of [-1, 1]) {
      const dz = cz + side * Math.min(spanZ * 0.22, 1.35);
      if (!inFootprint([x, dz], frame.rings)) continue;
      press.box(x, FLOOR, dz, 0.52, 0.48, Math.min(spanZ * 0.34, 2.0), WOOD);
      press.box(x + 0.42, FLOOR, dz, 0.32, 0.36, Math.min(spanZ * 0.3, 1.8), CHAIR);
    }
  }

  // Raised television camera riser at the back of the briefing hall.
  const riserX = x1 - 0.75;
  if (inFootprint([riserX, cz], frame.rings)) {
    press.box(riserX, FLOOR, cz, 1.1, 0.42, Math.min(spanZ * 0.65, 4.2), "#3a4048");
  }

  return [
    {
      faces: press.faces,
      labels: [
        { name: "International Press Briefing Hall", at: [cx, 0.8, cz] },
        { name: "Briefing Stage", at: [stageX, 1.6, cz] },
      ],
    },
    {
      faces: [],
      labels: [{ name: "Broadcast & Delegation Press Galleries", at: [cx, 0.7, cz] }],
    },
  ];
}

/** Designed interior fixtures for Casino d'Evian: Leaders' Working Dinner Hall. */
export function casinoGalaFixtures(frame: PlaceFrame): FloorFixtures[] {
  const { layout } = frame;
  const [z0, z1] = layout.hall, [x0, x1] = layout.hallRun;
  const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
  const m = citySolids();
  drawMarbleFloor(m, frame, x0, x1, z0, z1, 1.4);
  const len = Math.min((x1 - x0) * 0.6, 5.4);
  m.box(cx, FLOOR + 0.008, cz, len + 1.6, 0.01, 2.8, CARPET_RED);
  m.box(cx, FLOOR, cz, len, 0.46, 1.2, MARBLE_A);
  m.box(cx, FLOOR + 0.46, cz, len * 0.9, 0.05, 0.35, GOLD);
  return [{ faces: m.faces, labels: [{ name: "Salon de Gala · Leaders' Dinner", at: [cx, 0.8, cz] }] }];
}
