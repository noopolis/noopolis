// The G20 plenary room in the Legends Ballroom at Trump National Doral Miami (14-15 December 2026),
// matched to public photographs of the plenary: warm ivory curved G20 MIAMI 2026 backdrop with pale silver-blue
// star bands, cream wainscoting walls with double brushed-gold horizontal trim, pleated champagne side drapes,
// satin walnut oval plenary ring table with inner curved AV tables, cream leather tall-back armchairs, aides' row,
// microphones, cobalt-blue water bottles, real multi-colour national flags on gold finial poles, and clean room labels.
import { citySolids, type CitySolids, inFootprint, type FloorFixtures, type PlaceFrame } from "../../../shared/layout/index.ts";
import { CITY_UNIT } from "./city-map-format.ts";
import { drawMarbleFloor, DORAL_FIXTURE } from "./doral-venue-interiors.ts";
import type { Point3 } from "./street-path-types.ts";

const u = (m: number): number => m / CITY_UNIT;
const TAU = Math.PI * 2;
const { FLOOR, WALNUT, TABLE_TOP, CARPET_GOLD, CARPET_NAVY, CARPET_CREAM } = DORAL_FIXTURE;
const GLASS = "#7898b0", SCREEN = "#1d2733", SCREEN_LIT = "#48749e", LEAF = "#3d6e35";
const IVORY_WALL = "#eee8dc", GOLD_BAND = "#c7a959", DRAPE_A = "#cfc5b2", DRAPE_B = "#bfb49f";
const CREAM_CHAIR = "#e6dfd1", CHAIR_FRAME = "#c6bbaa", NAMEPLATE_BLUE = "#1d458a", BOTTLE_BLUE = "#1538a6";
const STRIPE_SILVER = "#d5dae2";

// Real G20 member & invited guest flags (vertical/horizontal tri-bands) in summit backdrop order.
const REAL_FLAGS: readonly (readonly [string, string, string, "h" | "v"])[] = [
  ["#75aadb", "#ffffff", "#75aadb", "h"], // Argentina
  ["#012169", "#ffffff", "#e4002b", "h"], // Australia
  ["#009c3b", "#ffdf00", "#002776", "h"], // Brazil
  ["#d52b1e", "#ffffff", "#d52b1e", "v"], // Canada
  ["#de2910", "#ffde00", "#de2910", "h"], // China
  ["#003399", "#ffcc00", "#003399", "h"], // European Union
  ["#0055a4", "#ffffff", "#ef4135", "v"], // France
  ["#141414", "#dd0000", "#ffce00", "h"], // Germany
  ["#ff9933", "#ffffff", "#138808", "h"], // India
  ["#ce1126", "#ffffff", "#ffffff", "h"], // Indonesia
  ["#009246", "#ffffff", "#ce2b37", "v"], // Italy
  ["#ffffff", "#bc002d", "#ffffff", "v"], // Japan
  ["#ffffff", "#003478", "#c60c30", "h"], // South Korea
  ["#006847", "#ffffff", "#ce1126", "v"], // Mexico
  ["#ffffff", "#0039a6", "#d52b1e", "h"], // Russia
  ["#006c35", "#ffffff", "#006c35", "h"], // Saudi Arabia
  ["#e30a17", "#ffffff", "#e30a17", "v"], // Turkiye
  ["#012169", "#ffffff", "#c8102e", "h"], // United Kingdom
  ["#3c3b6e", "#ffffff", "#b22234", "h"], // United States
  ["#078930", "#fcdd09", "#078930", "h"], // African Union
  ["#00732f", "#ffffff", "#141414", "h"], // UAE
  ["#0052b4", "#ffffff", "#d80027", "h"], // Netherlands
  ["#d80027", "#ffda44", "#d80027", "h"], // Spain
];

/** A plenary seat as the plan gives it: its order from the chair and whether someone sits there. */
export interface PlenarySeat { readonly index: number; readonly mode: "in-person" | "video" | "empty" }

/** The default plenary ring: 39 chairs covering all 22 member principals and 17 invited guests in person on Day 1. */
export const DEFAULT_PLENARY_SEATS: readonly PlenarySeat[] = Array.from({ length: 39 }, (_, index) => ({ index, mode: "in-person" }));

/** Angles around an ellipse for `count` places evenly apart by arc length, starting at `start` clockwise in plan. */
export function seatAngles(rx: number, rz: number, count: number, start: number): number[] {
  const steps = 720, at = (i: number): number => start - (i * TAU) / steps, lengths = [0];
  for (let i = 1; i <= steps; i++) {
    lengths.push(lengths[i - 1]! + Math.hypot(rx * (Math.cos(at(i)) - Math.cos(at(i - 1))), rz * (Math.sin(at(i)) - Math.sin(at(i - 1)))));
  }
  const total = lengths[steps]!, angles: number[] = [];
  for (let k = 0, i = 0; k < count; k++) {
    const want = (k * total) / count;
    while (lengths[i + 1]! < want) i++;
    angles.push(start - ((i + (want - lengths[i]!) / (lengths[i + 1]! - lengths[i]!)) * TAU) / steps);
  }
  return angles;
}

function ovalRing(m: CitySolids, cx: number, cz: number, rx: number, rz: number, width: number): void {
  const y = FLOOR + u(0.75), sides = 64;
  const p = (a: number, d: number, h: number): Point3 => [cx + (rx + d) * Math.cos(a), h, cz + (rz + d) * Math.sin(a)];
  for (let i = 0; i < sides; i++) {
    const a = (i * TAU) / sides, b = ((i + 1) * TAU) / sides;
    // Satin walnut outer and inner table rim with warm taupe writing surface.
    m.face([p(a, -width, y), p(a, 0, y), p(b, 0, y), p(b, -width, y)], "#5d3f2d");
    m.face([p(a, -width * 0.82, y + 0.005), p(a, -width * 0.14, y + 0.005), p(b, -width * 0.14, y + 0.005), p(b, -width * 0.82, y + 0.005)], "#7d6452");
    // Recessed horizontal shadow groove along the walnut skirt (visible in real plenary photo).
    m.face([p(a, 0, FLOOR), p(b, 0, FLOOR), p(b, 0, y - u(0.08)), p(a, 0, y - u(0.08))], WALNUT, 0.85);
    m.face([p(a, 0, y - u(0.08)), p(b, 0, y - u(0.08)), p(b, 0, y), p(a, 0, y)], "#3d2619", 0.78);
    m.face([p(b, -width, FLOOR), p(a, -width, FLOOR), p(a, -width, y), p(b, -width, y)], WALNUT, 0.72);
  }
}

function leatherArmchair(m: CitySolids, x: number, z: number, facing: number, scale = 1): void {
  const c = Math.cos(facing), s = Math.sin(facing);
  // Cream/ivory leather tall-back armchair as in the public plenary photos.
  m.box(x, FLOOR, z, u(0.56) * scale, u(0.45), u(0.56) * scale, CREAM_CHAIR, facing);
  m.box(x + c * u(0.26) * scale, FLOOR + u(0.42), z + s * u(0.26) * scale, u(0.11) * scale, u(0.68) * scale, u(0.54) * scale, CREAM_CHAIR, facing);
  for (const side of [-1, 1]) {
    m.box(x - s * side * u(0.26) * scale, FLOOR + u(0.42), z + c * side * u(0.26) * scale, u(0.44) * scale, u(0.18) * scale, u(0.08) * scale, CHAIR_FRAME, facing);
  }
}

function seating(m: CitySolids, cx: number, cz: number, rx: number, rz: number, width: number, seats: readonly PlenarySeat[]): void {
  const order = [...seats].sort((p, q) => p.index - q.index);
  const angles = seatAngles(rx, rz, order.length, -Math.PI / 2);
  order.forEach((seat, k) => {
    const a = angles[k]!, ox = Math.cos(a), oz = Math.sin(a), out = Math.atan2(oz * rx, ox * rz);
    const at = (d: number): [number, number] => [cx + (rx + d) * ox, cz + (rz + d) * oz];
    const [sx, sz] = at(u(0.6)), [ax, az] = at(u(2.8)), [mx, mz] = at(-width * 0.34), [nx, nz] = at(-width * 0.65);
    const [wx, wz] = at(-width * 0.48);
    if (seat.mode === "empty") return;
    if (seat.mode === "video") {
      m.box(sx, FLOOR, sz, u(0.5), u(1.1), u(0.5), "#30343b", out);
      m.box(sx, FLOOR + u(1.1), sz, u(0.08), u(0.9), u(1.5), SCREEN_LIT, out);
      return;
    }
    leatherArmchair(m, sx, sz, out, 1);
    leatherArmchair(m, ax, az, out, 0.82);
    // Gooseneck microphone, royal blue G20 nameplate with gold trim, cobalt water bottle & porcelain cup.
    m.box(mx, FLOOR + u(0.755), mz, u(0.06), u(0.32), u(0.06), "#1f2329", out);
    m.box(nx, FLOOR + u(0.755), nz, u(0.08), u(0.13), u(0.42), NAMEPLATE_BLUE, out);
    m.box(nx, FLOOR + u(0.885), nz, u(0.08), u(0.02), u(0.42), GOLD_BAND, out);
    m.box(wx - oz * u(0.18), FLOOR + u(0.755), wz + ox * u(0.18), u(0.06), u(0.22), u(0.06), BOTTLE_BLUE);
    m.box(wx + oz * u(0.18), FLOOR + u(0.755), wz - ox * u(0.18), u(0.08), u(0.09), u(0.08), "#f7f5f0");
  });
}

function centreScreens(m: CitySolids, cx: number, cz: number, rx: number, rz: number): void {
  // Subtle patterned cream-and-gold central medallion with curved inner walnut side tables and 4-face AV screen.
  m.oval(cx, FLOOR + 0.008, cz, rx * 0.72, rz * 0.64, CARPET_CREAM, 32);
  m.oval(cx, FLOOR + 0.011, cz, rx * 0.56, rz * 0.48, LEAF, 24);
  m.oval(cx, FLOOR + 0.014, cz, rx * 0.42, rz * 0.36, CARPET_CREAM, 24);
  m.box(cx, FLOOR, cz, u(1.6), u(0.55), u(1.6), WALNUT);
  m.box(cx, FLOOR + u(0.55), cz, u(0.28), u(1.05), u(0.28), "#2c3138");
  const y = FLOOR + u(1.6), w = u(2.8), h = u(1.55), d = u(1.0);
  for (let k = 0; k < 4; k++) {
    const a = (k * Math.PI) / 2, c = Math.cos(a), s = Math.sin(a);
    m.box(cx + (c * d) / 2, y, cz + (s * d) / 2, u(0.08), h, w, SCREEN, a);
    m.box(cx + c * (d / 2 + u(0.05)), y + u(0.08), cz + s * (d / 2 + u(0.05)), u(0.01), h - u(0.16), w - u(0.16), SCREEN_LIT, a);
  }
}

function drawFlag(m: CitySolids, x: number, z: number, c1: string, c2: string, c3: string, dir: "h" | "v"): void {
  m.box(x, FLOOR, z, u(0.36), u(0.08), u(0.36), GOLD_BAND);
  m.box(x, FLOOR + u(0.08), z, u(0.05), u(3.0), u(0.05), GOLD_BAND);
  m.box(x, FLOOR + u(3.08), z, u(0.1), u(0.18), u(0.1), CARPET_GOLD);
  const fw = u(0.96), fh = u(1.26), fy = FLOOR + u(1.7);
  if (dir === "h") {
    m.box(x + fw * 0.52, fy, z, fw, fh / 3, u(0.04), c3);
    m.box(x + fw * 0.52, fy + fh / 3, z, fw, fh / 3, u(0.04), c2);
    m.box(x + fw * 0.52, fy + (fh * 2) / 3, z, fw, fh / 3, u(0.04), c1);
  } else {
    m.box(x + fw * 0.18, fy, z, fw / 3, fh, u(0.04), c1);
    m.box(x + fw * 0.52, fy, z, fw / 3, fh, u(0.04), c2);
    m.box(x + fw * 0.86, fy, z, fw / 3, fh, u(0.04), c3);
  }
}

/** Designed interior fixtures for Legends Ballroom: bright G20 MIAMI 2026 plenary below, salons above. */
export function doralBallroomFixtures(frame: PlaceFrame, seats: readonly PlenarySeat[] = DEFAULT_PLENARY_SEATS): FloorFixtures[] {
  const { layout } = frame;
  const [z0, z1] = layout.hall, [x0, x1] = layout.hallRun;
  const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
  const W = Math.min(z1 - z0 - u(1), u(38.6)), L = Math.min(x1 - x0 - u(2), u(2237 / (W * CITY_UNIT)));
  const half = [L / 2, W / 2] as const;

  const grand = citySolids();
  drawMarbleFloor(grand, frame, x0, x1, z0, z1, 1.8);

  // Warm tailored ballroom carpet: woven navy field with double champagne-gold border (no floating ceiling clutter!).
  grand.box(cx, FLOOR, cz, half[0] * 2 + u(0.7), 0.004, half[1] * 2 + u(0.7), GOLD_BAND);
  grand.box(cx, FLOOR + 0.004, cz, half[0] * 2, 0.004, half[1] * 2, "#24354e");
  grand.box(cx, FLOOR + 0.007, cz, half[0] * 1.88, 0.003, half[1] * 1.82, "#2c405c");

  // Leaders' oval ring table, sized for 39 principals + aides' row.
  const rx = Math.min(u(12.0), half[0] - u(4.5)), rz = Math.min(u(5.8), half[1] - u(5.2)), width = u(1.4);
  ovalRing(grand, cx, cz, rx, rz, width);
  seating(grand, cx, cz, rx, rz, width, seats);
  centreScreens(grand, cx, cz, rx - width, rz - width);

  // Bright ivory G20 MIAMI 2026 curved presidency backdrop wall with silver-blue wave stripes, stars, and gold bands.
  const daisZ = cz - rz - u(4.6);
  if (inFootprint([cx, daisZ], frame.rings)) {
    grand.box(cx, FLOOR, daisZ, u(13.0), u(0.18), u(1.4), CARPET_NAVY);
    grand.box(cx, FLOOR + u(0.18), daisZ - u(0.55), u(13.0), u(4.8), u(0.18), IVORY_WALL);
    grand.box(cx, FLOOR + u(4.85), daisZ - u(0.45), u(13.4), u(0.24), u(0.32), "#e6dfd0");
    // Double brushed-gold horizontal architectural trim bands.
    grand.box(cx, FLOOR + u(1.05), daisZ - u(0.45), u(13.0), u(0.14), u(0.04), GOLD_BAND);
    grand.box(cx, FLOOR + u(1.45), daisZ - u(0.45), u(13.0), u(0.14), u(0.04), GOLD_BAND);
    // Sweeping pale silver-blue graphic bands & star row + central gold G20 crest.
    grand.box(cx, FLOOR + u(2.05), daisZ - u(0.44), u(10.8), u(0.35), u(0.03), STRIPE_SILVER);
    grand.box(cx, FLOOR + u(2.7), daisZ - u(0.44), u(10.8), u(0.28), u(0.03), STRIPE_SILVER);
    for (let i = -4; i <= 4; i++) {
      grand.box(cx + i * u(0.95), FLOOR + u(2.22), daisZ - u(0.42), u(0.16), u(0.16), u(0.03), "#ffffff");
    }
    grand.box(cx, FLOOR + u(3.35), daisZ - u(0.43), u(2.6), u(0.65), u(0.04), GOLD_BAND);
    // Flanking vertical G20 emblem pilasters.
    for (const side of [-1, 1]) {
      grand.box(cx + side * u(7.2), FLOOR + u(0.18), daisZ - u(0.55), u(1.5), u(4.8), u(0.24), "#e5ded0");
    }
  }

  // Low ivory wainscoting wall with double gold bands along the opposite long side.
  const southWallZ = cz + rz + u(4.4);
  if (inFootprint([cx, southWallZ], frame.rings)) {
    const wLen = Math.min(half[0] * 1.6, u(28));
    grand.box(cx, FLOOR, southWallZ, wLen, u(1.8), u(0.14), IVORY_WALL);
    grand.box(cx, FLOOR + u(1.15), southWallZ - u(0.08), wLen, u(0.12), u(0.03), GOLD_BAND);
    grand.box(cx, FLOOR + u(1.55), southWallZ - u(0.08), wLen, u(0.12), u(0.03), GOLD_BAND);
  }

  // Floor-to-ceiling pleated champagne drapes & all 23 real national flags along the ceremonial north wall.
  const flagZ = cz - half[1] + u(1.5), span = Math.min(half[0] * 1.68, u(38));
  const pleats = 28;
  for (let i = 0; i < pleats; i++) {
    const dx = cx - span / 2 + (span * i) / (pleats - 1);
    if (inFootprint([dx, flagZ - u(0.45)], frame.rings)) {
      grand.box(dx, FLOOR, flagZ - u(0.45), span / pleats, u(5.0), u(0.14), i % 2 === 0 ? DRAPE_A : DRAPE_B);
    }
  }
  for (let i = 0; i < REAL_FLAGS.length; i++) {
    const fx = cx - span / 2 + (span * i) / (REAL_FLAGS.length - 1);
    if (!inFootprint([fx, flagZ], frame.rings)) continue;
    const [c1, c2, c3, dir] = REAL_FLAGS[i]!;
    drawFlag(grand, fx, flagZ, c1, c2, c3, dir);
  }

  // Simultaneous interpretation booths along the east short wall; raised press camera riser at the west end.
  const boothX = cx + half[0] - u(1.4);
  for (let i = -3; i <= 3; i++) {
    const bz = cz + i * u(3.4);
    if (!inFootprint([boothX, bz], frame.rings)) continue;
    grand.box(boothX, FLOOR, bz, u(2.5), u(1.0), u(2.9), WALNUT);
    grand.box(boothX, FLOOR + u(1.0), bz, u(2.5), u(2.0), u(2.9), IVORY_WALL);
    grand.box(boothX - u(1.27), FLOOR + u(1.5), bz, u(0.03), u(1.1), u(2.5), GLASS);
  }
  const riserX = cx - half[0] + u(2.2);
  if (inFootprint([riserX, cz], frame.rings)) {
    grand.box(riserX, FLOOR, cz, u(2.4), u(0.6), Math.min(u(14), half[1]), "#2b2f36");
  }

  // Floor 1: upper ministerial and sherpa delegation salons.
  const upper = citySolids();
  drawMarbleFloor(upper, frame, x0, x1, z0, z1, 1.8);
  for (const offset of [-0.25, 0, 0.25]) {
    const tx = cx + offset * (x1 - x0);
    if (!inFootprint([tx, cz], frame.rings)) continue;
    upper.oval(tx, FLOOR + u(0.75), cz, u(2.2), u(2.2), TABLE_TOP, 16);
    upper.box(tx, FLOOR, cz, u(0.8), u(0.75), u(0.8), WALNUT);
  }

  return [
    {
      faces: grand.faces,
      labels: [
        { name: "Grand Ballroom · G20 Plenary", at: [cx, 1.4, cz] },
        { name: "Interpretation Booths", at: [boothX, 1.6, cz] },
        { name: "Press Riser", at: [riserX, 1.2, cz] },
      ],
    },
    { faces: upper.faces, labels: [{ name: "Delegation Salons", at: [cx, 0.8, cz] }] },
  ];
}
