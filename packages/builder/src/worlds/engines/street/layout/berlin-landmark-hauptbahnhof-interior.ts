// Four-level interior program and floor fixtures for Berlin Hauptbahnhof:
// Plan axis runs N-S along the 160 m crossing hall (x = N-S from Europaplatz to Washingtonplatz, z = E-W across the hall).
// Floor 0: Tiefbahnhof (-15 m, Gleise 1-8) with N-S deep island platforms, tracks, escalators and ICE/Regio trains.
// Floor 1: Erdgeschoss (Washingtonplatz / Europaplatz) with DB Reisezentrum, BVG Fahrdienst, cafes, shops and atrium.
// Floor 2: 1. OG (Einkaufspassage & DB Betrieb) with DB Betriebszentrale (Kemal Yilmaz, Stefan Becker) and galleries.
// Floor 3: Stadtbahnhalle (+10 m, Gleise 11-16) aligned with the real mapped curved Stadtbahn platforms and tracks.
import { citySolids, illuminated, type CitySolids, type Material } from "../../../shared/layout/city-solids.ts";
import { inFootprint } from "../../../shared/layout/footprint-geometry.ts";
import type { InteriorFinish } from "../../../shared/layout/interior-types.ts";
import type { FloorFixtures, PlaceFrame } from "../../../shared/layout/place-frame.ts";
import type { VerticalLink } from "../../../shared/layout/vertical-links.ts";
import {
  HBF_EW_EAVE, HBF_STADTBAHN_Y, hauptbahnhofFrame, hbfMetres,
} from "./berlin-landmark-hauptbahnhof-frame.ts";
import type { LandmarkPlan } from "./city-landmark-types.ts";
import type { CityMap, MapBuilding } from "./city-map-data.ts";
import { GROUND_Y } from "./city-map-levels.ts";
import { room } from "./city-map-rooms.ts";
import type { StreetRoom } from "./street-scene.ts";

const FLOOR = .136;
const GRANITE = "#dad5cb", GRANITE_DARK = "#b4aea2", BALLAST = "#3a3836", RAIL = "#c2c7cc";
const DB_BLUE = "#172957", DB_RED = "#e2001a", STEEL = "#9ca5ad", STEEL_DARK = "#4b565e";
const GLASS_RAIL = "#7da0b2", LIGHT_WELL = "#222830", ESCALATOR = "#626a72", STEP = "#8f969d";
const SAFETY = "#eceae0", WARM = "#f4cf88";
const ICE_BODY = "#f1f2ee", ICE_WINDOW = "#1e2329", SBAHN_OCHRE = "#d9b566", SBAHN_RED = "#b8252f";
const REGIO_RED = "#c91f28", REGIO_DOOR = "#ebedea";

export const HAUPTBAHNHOF_FINISH: InteriorFinish = {
  floors: {
    "ticket-hall": "#ddd8ce",
    "shop-floor": "#d4cec2",
    cafe: "#cdc3b4",
    waiting: "#d0cbc0",
    reception: "#d6d1c6",
    office: "#d6d9dc",
    ops: "#cdd4da",
    meeting: "#d4d2cb",
    breakroom: "#d2cabd",
  },
  hall: ["#ddd8ce", "#b2aba0"],
};

const cycle = (names: readonly (readonly [string, string])[]) => (_floor: number, slot: number): StreetRoom =>
  room(...names[slot % names.length]!);

const boxFits = (frame: PlaceFrame, x: number, z: number, w: number, d: number, yaw = 0, pad = .14): boolean => {
  const hw = w / 2 + pad, hd = d / 2 + pad, c = Math.cos(yaw), s = Math.sin(yaw);
  const corners: [number, number][] = [[0, 0], [-hw, -hd], [hw, -hd], [hw, hd], [-hw, hd]];
  return corners.every(([dx, dz]) => inFootprint([x + c * dx - s * dz, z + s * dx + c * dz], frame.rings));
};

function safeBox(
  m: CitySolids, frame: PlaceFrame, x: number, y: number, z: number, w: number, h: number, d: number,
  color: Material, yaw = 0,
): boolean {
  if (!boxFits(frame, x, z, w, d, yaw)) return false;
  m.box(x, y, z, w, h, d, color, yaw);
  return true;
}

function hallBounds(frame: PlaceFrame) {
  const [x0, x1] = frame.layout.hallRun, [z0, z1] = frame.layout.hall;
  return { x0, x1, z0, z1, midX: (x0 + x1) / 2, midZ: (z0 + z1) / 2, spanX: x1 - x0, spanZ: z1 - z0 };
}

function escalatorBank(m: CitySolids, frame: PlaceFrame, cx: number, cz: number, alongX: boolean): void {
  const len = 3.2, w = 1.3;
  if (!boxFits(frame, cx, cz, alongX ? len : w, alongX ? w : len)) return;
  for (let i = 0; i < 6; i++) {
    const off = (i - 2.5) * (len / 6), h = .15 * (i + 1);
    if (alongX) m.box(cx + off, FLOOR, cz, len / 6 - .03, h, w * .82, i % 2 ? STEP : ESCALATOR);
    else m.box(cx, FLOOR, cz + off, w * .82, h, len / 6 - .03, i % 2 ? STEP : ESCALATOR);
  }
  for (const side of [-1, 1]) {
    if (alongX) m.box(cx, FLOOR + .25, cz + side * (w * .48), len, .58, .08, GLASS_RAIL);
    else m.box(cx + side * (w * .48), FLOOR + .25, cz, .08, .58, len, GLASS_RAIL);
  }
}

// High-contrast standing train oriented at any yaw (0 = along plan X for Tiefbahnhof, real track yaw for Stadtbahn).
function standingTrain(
  m: CitySolids, frame: PlaceFrame, cx: number, cz: number, length: number, yaw: number,
  style: "ice" | "sbahn" | "regio",
): void {
  const w = 1.18, h = 1.48;
  if (!boxFits(frame, cx, cz, length, w, yaw)) return;
  const y0 = FLOOR + .14;
  if (style === "ice") {
    m.box(cx, y0, cz, length, h, w, ICE_BODY, yaw);
    m.box(cx, y0 + .44, cz, length + .03, .16, w + .04, DB_RED, yaw);
    m.box(cx, y0 + .72, cz, length + .02, .38, w + .03, ICE_WINDOW, yaw);
    m.box(cx, y0 + h, cz, length * .94, .09, w * .94, STEEL, yaw);
  } else if (style === "sbahn") {
    m.box(cx, y0, cz, length, h * .46, w, SBAHN_RED, yaw);
    m.box(cx, y0 + h * .46, cz, length, h * .54, w, SBAHN_OCHRE, yaw);
    m.box(cx, y0 + .68, cz, length + .02, .36, w + .03, ICE_WINDOW, yaw);
    m.box(cx, y0 + h, cz, length * .96, .09, w * .96, STEEL_DARK, yaw);
  } else {
    m.box(cx, y0, cz, length, h, w, REGIO_RED, yaw);
    m.box(cx, y0 + .34, cz, length + .02, .26, w + .03, ICE_WINDOW, yaw);
    m.box(cx, y0 + .84, cz, length + .02, .26, w + .03, ICE_WINDOW, yaw);
    for (const frac of [-.3, 0, .3]) {
      const dx = Math.cos(yaw) * length * frac, dz = Math.sin(yaw) * length * frac;
      m.box(cx + dx, y0 + .08, cz + dz, .62, 1.0, w + .05, REGIO_DOOR, yaw);
    }
    m.box(cx, y0 + h, cz, length * .95, .09, w * .95, STEEL, yaw);
  }
}

function platformSign(m: CitySolids, frame: PlaceFrame, x: number, y: number, z: number, yaw = 0): void {
  if (!boxFits(frame, x, z, 2.2, .45, yaw)) return;
  m.box(x, y, z, .09, 1.38, .09, STEEL_DARK, yaw);
  m.box(x, y + 1.28, z, 2.2, .38, .24, DB_BLUE, yaw);
  m.box(x, y + 1.38, z, 1.6, .12, .28, illuminated(WARM, true), yaw);
}

// Floor 0: Tiefbahnhof (-15 m, Gleise 1-8) running North-South (plan X), perpendicular to the elevated Stadtbahn.
// Spans the central crossing plus the south and north entrance bridges inside the station footprint.
function deepPlatformsFixtures(frame: PlaceFrame): FloorFixtures {
  const m = citySolids(), labels: FloorFixtures["labels"] = [];
  const { midX, midZ } = hallBounds(frame);
  const platY = FLOOR + .36;
  const bridges: readonly { cx: number; len: number; train?: { dz: number; style: "ice" | "regio" } }[] = [
    { cx: midX - .4, len: 7.4, train: { dz: -3.6, style: "ice" } },
    { cx: midX - .4, len: 7.4, train: { dz: 0, style: "regio" } },
    { cx: -28.6, len: 5.2, train: { dz: 0, style: "ice" } },
    { cx: 29.0, len: 5.2, train: { dz: -3.6, style: "regio" } },
  ];
  // Draw continuous N-S ballast, granite platforms and rails on each footprint bridge.
  for (const br of [
    { cx: midX - .4, len: 7.4 },
    { cx: -28.6, len: 5.2 },
    { cx: 29.0, len: 5.2 },
  ]) {
    safeBox(m, frame, br.cx, FLOOR, midZ, br.len, .03, 14.0, BALLAST);
    for (const dz of [-5.4, -1.8, 1.8, 5.4]) {
      const pz = midZ + dz;
      if (safeBox(m, frame, br.cx, FLOOR + .03, pz, br.len - .3, .34, 1.45, GRANITE)) {
        for (const side of [-1, 1]) safeBox(m, frame, br.cx, platY, pz + side * .64, br.len - .5, .02, .08, SAFETY);
      }
    }
    for (const tz of [-3.6, 0, 3.6]) {
      for (const railOff of [-.28, .28]) safeBox(m, frame, br.cx, FLOOR + .04, midZ + tz + railOff, br.len - .2, .06, .06, RAIL);
    }
  }
  for (const br of bridges) {
    if (br.train) standingTrain(m, frame, br.cx, midZ + br.train.dz, br.len - .8, 0, br.train.style);
  }
  const labelSpecs: readonly [string, number, number][] = [
    ["Gleis 1/2 · Tief", midX - .5, midZ - 5.4],
    ["Gleis 3/4 · Fernbahn", -28.6, midZ - 1.8],
    ["Gleis 5/6 · Fernbahn", midX - .5, midZ + 1.8],
    ["Gleis 7/8 · Regio", 29.0, midZ + 5.4],
  ];
  for (const [name, lx, lz] of labelSpecs) {
    if (inFootprint([lx, lz], frame.rings)) {
      platformSign(m, frame, lx, platY, lz, 0);
      labels.push({ name, at: [lx, platY + 1.8, lz] });
    }
  }
  escalatorBank(m, frame, midX - 2.6, midZ + 5.4, false);
  return { faces: m.faces, labels };
}

// Floor 1: Erdgeschoss (Washingtonplatz / Europaplatz) crossing concourse with central light well, DB Info and lifts.
function concourseFixtures(frame: PlaceFrame): FloorFixtures {
  const m = citySolids(), labels: FloorFixtures["labels"] = [];
  const { midX, midZ } = hallBounds(frame);
  const cx = midX - .4;
  if (safeBox(m, frame, cx, FLOOR + .01, midZ, 5.2, .04, 6.2, LIGHT_WELL)) {
    for (const dz of [-1.6, 1.6]) safeBox(m, frame, cx, FLOOR + .05, midZ + dz, 4.4, .04, .9, GRANITE_DARK);
    for (const side of [-1, 1]) {
      safeBox(m, frame, cx, FLOOR + .05, midZ + side * 3.18, 5.3, .62, .08, GLASS_RAIL);
      safeBox(m, frame, cx + side * 2.68, FLOOR + .05, midZ, .08, .62, 6.3, GLASS_RAIL);
    }
    labels.push({ name: "Lichthof · Tiefbahnhof", at: [cx, 1.0, midZ] });
  }
  if (safeBox(m, frame, cx + 2.2, FLOOR, midZ - 5.2, 1.9, .75, 2.2, DB_BLUE)) {
    safeBox(m, frame, cx + 2.2, FLOOR + .75, midZ - 5.2, 2.0, .08, 2.3, GRANITE);
    safeBox(m, frame, cx + 2.2, FLOOR + 1.45, midZ - 5.2, .14, .35, 1.5, illuminated(WARM, true));
    labels.push({ name: "DB Information", at: [cx + 2.2, 1.95, midZ - 5.2] });
  }
  labels.push({ name: "Panorama-Aufzug", at: [-1.1, 1.9, 4.9] });
  escalatorBank(m, frame, cx - 2.6, midZ + 5.0, false);
  return { faces: m.faces, labels };
}

// Floor 2: 1. OG shopping gallery bridge, central atrium opening, departure board and panoramic lifts.
function galleryFixtures(frame: PlaceFrame): FloorFixtures {
  const m = citySolids(), labels: FloorFixtures["labels"] = [];
  const { midX, midZ } = hallBounds(frame);
  const cx = midX - .4;
  if (safeBox(m, frame, cx, FLOOR + .01, midZ, 5.2, .04, 6.2, LIGHT_WELL)) {
    for (const side of [-1, 1]) {
      safeBox(m, frame, cx, FLOOR + .05, midZ + side * 3.18, 5.3, .68, .08, GLASS_RAIL);
      safeBox(m, frame, cx + side * 2.68, FLOOR + .05, midZ, .08, .68, 6.3, GLASS_RAIL);
    }
    safeBox(m, frame, cx, FLOOR + .08, midZ, 2.0, .14, 6.4, GRANITE);
    labels.push({ name: "Einkaufspassage · 1. OG", at: [cx, 1.0, midZ] });
  }
  if (safeBox(m, frame, cx + 2.2, FLOOR, midZ - 5.2, .28, 2.1, 2.6, DB_BLUE)) {
    safeBox(m, frame, cx + 2.36, FLOOR + .85, midZ - 5.2, .06, 1.0, 2.2, illuminated(WARM, true));
    labels.push({ name: "Abfahrt / Ankunft", at: [cx + 2.2, 2.3, midZ - 5.2] });
  }
  escalatorBank(m, frame, cx - 2.6, midZ + 5.0, false);
  return { faces: m.faces, labels };
}

// Floor 3: Stadtbahnhalle (+10 m, Gleise 11-16) running East-West (plan Z), aligned with the elevated Stadtbahn viaduct.
function stadtbahnFixtures(frame: PlaceFrame): FloorFixtures {
  const m = citySolids(), labels: FloorFixtures["labels"] = [];
  const { midX, midZ } = hallBounds(frame);
  const platY = FLOOR + .36;
  const cx = midX - .4;
  const runZ = 27.0;

  // Dark ballast bed running East-West across the full 65 m width of the central crossing.
  safeBox(m, frame, cx, FLOOR, midZ, 7.6, .03, runZ, BALLAST);

  // Three elevated E-W Stadtbahn granite island platforms (yaw = PI/2 so length runs along plan Z = East-West).
  const plats: readonly { dx: number; lz: number; name: string }[] = [
    { dx: -2.9, lz: midZ - 8.8, name: "Gleis 11/12 · S-Bahn" },
    { dx: 0.0, lz: midZ + 0.4, name: "Gleis 13/14 · Fernbahn" },
    { dx: 2.9, lz: midZ + 8.8, name: "Gleis 15/16 · Regio" },
  ];
  for (const p of plats) {
    const px = cx + p.dx;
    if (safeBox(m, frame, px, FLOOR + .03, midZ, 1.4, .34, runZ - .6, GRANITE)) {
      for (const side of [-1, 1]) safeBox(m, frame, px + side * .62, platY, midZ, .08, .02, runZ - 1.0, SAFETY);
      platformSign(m, frame, px, platY, p.lz, Math.PI / 2);
      labels.push({ name: p.name, at: [px, platY + 1.8, p.lz] });
    }
  }

  // Steel rails and two high-contrast trains (Berlin ochre/red S-Bahn + white/red ICE) running East-West.
  for (const tx of [cx - 1.45, cx + 1.45]) {
    for (const railOff of [-.28, .28]) safeBox(m, frame, tx + railOff, FLOOR + .04, midZ, .06, .06, runZ - .4, RAIL);
  }
  standingTrain(m, frame, cx - 1.45, midZ - 5.2, 11.6, Math.PI / 2, "sbahn");
  standingTrain(m, frame, cx + 1.45, midZ + 5.2, 12.6, Math.PI / 2, "ice");
  return { faces: m.faces, labels };
}

/** Floor fixtures for all four walkable levels of Berlin Hauptbahnhof. */
export function hauptbahnhofInteriorFixtures(frame: PlaceFrame): FloorFixtures[] {
  return [
    deepPlatformsFixtures(frame),
    concourseFixtures(frame),
    galleryFixtures(frame),
    stadtbahnFixtures(frame),
  ];
}

// Splits the station's staff across sensible operational posts:
// Kemal Yilmaz (Rail coordinator) and Stefan Becker (Station dispatcher) work in DB Betriebszentrale (1. OG);
// Markus Schaefer (Tram driver) is posted at BVG Fahrdienst on Erdgeschoss near Invalidenstrasse.
function partitionStaff(own: readonly (readonly StreetRoom[])[]) {
  const flat = own.flat();
  const allPeople = flat.flatMap((r) => r.people);
  const tramStaff = allPeople.filter((p) => /tram/i.test(p.role));
  const railStaff = allPeople.filter((p) => !/tram/i.test(p.role));
  const opsExtra = flat.filter((r) => !r.people.length && r.type !== "office");
  const renamed = (r: StreetRoom): StreetRoom =>
    r.type === "ops" ? { ...r, name: "DB Leitstelle", share: 1.4 }
      : r.type === "meeting" ? { ...r, name: "Dienstbesprechung", share: 1.2 }
        : r.type === "breakroom" ? { ...r, name: "Pausenraum DB", share: 1.0 }
          : r;
  return { railStaff, tramStaff, opsExtra: opsExtra.map(renamed) };
}

// Explicit floor elevations so 1. OG stays cleanly below the +10 m Stadtbahn viaduct and trains,
// while Floor 3 (Stadtbahnhalle) sits flush with the +10 m viaduct deck (GROUND_Y + HBF_STADTBAHN_Y).
const LEVEL_DEEP = GROUND_Y;
const LEVEL_CONCOURSE = GROUND_Y + hbfMetres(2.9);
const LEVEL_GALLERY = GROUND_Y + hbfMetres(5.8);
const LEVEL_STADTBAHN = GROUND_Y + HBF_STADTBAHN_Y - FLOOR - .014;
const LEVEL_VAULT_EAVE = GROUND_Y + HBF_EW_EAVE;

export const HAUPTBAHNHOF_LEVELS: readonly number[] = [
  LEVEL_DEEP, LEVEL_CONCOURSE, LEVEL_GALLERY, LEVEL_STADTBAHN, LEVEL_VAULT_EAVE,
];

export const HAUPTBAHNHOF_CEILINGS: readonly number[] = [
  GROUND_Y + hbfMetres(2.7),
  GROUND_Y + hbfMetres(5.6),
  GROUND_Y + hbfMetres(8.5),
  LEVEL_VAULT_EAVE,
];

export const HAUPTBAHNHOF_LIFTS: readonly VerticalLink[] = [
  { id: "panorama-lift-south", kind: "lift", floors: [0, 1, 2, 3], at: [-1.1, 4.9], rideSeconds: 8, capacity: 16 },
  { id: "panorama-lift-north", kind: "lift", floors: [0, 1, 2, 3], at: [-1.1, -4.9], rideSeconds: 8, capacity: 16 },
];

/** Four-level landmark interior plan for Berlin Hauptbahnhof. */
export function hauptbahnhofPlan(_map: CityMap, b: MapBuilding, own: readonly (readonly StreetRoom[])[]): LandmarkPlan {
  const frame = hauptbahnhofFrame(b);
  const { railStaff, tramStaff, opsExtra } = partitionStaff(own);
  const deepFloor: StreetRoom[] = [
    room("ops", "Gleisaufsicht Tief", 1.5),
    room("reception", "Südzugang Tief", 1.5),
    room("reception", "Nordzugang Tief", 1.5),
    room("waiting", "Wartebereich Tief", 1.8),
  ];
  const concourseFloor: StreetRoom[] = [
    room("ticket-hall", "DB Reisezentrum", 2.2),
    { type: "office", name: "BVG Fahrdienst", people: tramStaff, share: 1.2 },
    room("cafe", "Bahnhofscafé", 1.4),
    room("cafe", "Bäckerei", 1.2),
    room("shop-floor", "Reisebedarf", 1.4),
    room("waiting", "Empfangshalle", 1.6),
  ];
  const galleryFloor: StreetRoom[] = [
    { type: "office", name: "DB Betriebszentrale", people: railStaff, share: 0.9 },
    ...opsExtra,
    room("shop-floor", "Ladengalerie", 1.5),
    room("shop-floor", "Buchhandlung", 1.3),
    room("shop-floor", "Reisebüro", 1.1),
    room("cafe", "Café am Lichthof", 1.4),
    room("waiting", "DB Lounge", 1.4),
  ];
  const stadtbahnFloor: StreetRoom[] = [
    room("ops", "Stadtbahn-Aufsicht", 1.5),
    room("reception", "Westgalerie", 1.5),
    room("reception", "Ostgalerie", 1.5),
    room("waiting", "Wartehalle Nord", 1.8),
  ];
  return {
    floors: [deepFloor, concourseFloor, galleryFloor, stadtbahnFloor],
    spare: cycle([["shop-floor", "Ladengalerie"], ["cafe", "Bistro"], ["waiting", "Wartebereich"]]),
    storeys: 4,
    fill: false,
    eave: hbfMetres(12.2),
    levels: HAUPTBAHNHOF_LEVELS,
    ceilings: HAUPTBAHNHOF_CEILINGS,
    lifts: HAUPTBAHNHOF_LIFTS,
    guestFloor: 1,
    axis: frame.ns,
    hall: { width: 15, through: b.centre },
    finish: HAUPTBAHNHOF_FINISH,
    what: "Berlin's five-level glass crossing station by gmp: elevated Stadtbahn vault, deep N-S platforms and twin Buegelbauten",
    fixtures: (planFrame) => hauptbahnhofInteriorFixtures(planFrame),
  };
}
