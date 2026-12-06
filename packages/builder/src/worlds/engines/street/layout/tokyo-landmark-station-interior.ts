// Three-level interior program and floor fixtures for Tokyo Station (Marunouchi Concourse & Gates,
// 2F JR Operations & Hotel Gallery, and 3F Elevated JR Platform Deck aligned with the +7.2 m viaduct).
// Plan axis runs N-S along the Marunouchi building (x = N-S from North Dome to South Dome, z = E-W).
import { citySolids, illuminated, type CitySolids, type Material } from "../../../shared/layout/city-solids.ts";
import { inFootprint } from "../../../shared/layout/footprint-geometry.ts";
import type { FloorFixtures, PlaceFrame } from "../../../shared/layout/place-frame.ts";
import type { VerticalLink } from "../../../shared/layout/vertical-links.ts";
import type { LandmarkPlan } from "./city-landmark-types.ts";
import type { CityMap, MapBuilding } from "./city-map-data.ts";
import { GROUND_Y } from "./city-map-levels.ts";
import { room } from "./city-map-rooms.ts";
import { TOKYO_STATION_LOOK } from "./skin-tokyo-landmarks.ts";
import type { StreetRoom } from "./street-scene.ts";
import {
  TS_CANOPY_EAVE, TS_VIADUCT_Y, tokyoStationFrame, tsMetres,
} from "./tokyo-landmark-station-frame.ts";

const FLOOR = 0.136;

const cycle = (names: readonly (readonly [string, string])[]) => (_floor: number, slot: number): StreetRoom =>
  room(...names[slot % names.length]!);

const boxFits = (frame: PlaceFrame, x: number, z: number, w: number, d: number, yaw = 0, pad = 0.14): boolean => {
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

function spineCoords(frame: PlaceFrame) {
  const [x0, x1] = frame.layout.hallRun;
  // Locate the twin dome centres and central spine axis in plan coordinates.
  const northX = Math.max(x0 + 12, -49.0);
  const southX = Math.min(x1 - 12, 33.0);
  const midX = (northX + southX) / 2;
  const spineZ = 1.0;
  return { x0, x1, northX, southX, midX, spineZ };
}

function escalatorBank(m: CitySolids, frame: PlaceFrame, cx: number, cz: number): void {
  const L = TOKYO_STATION_LOOK;
  const len = 3.0, w = 1.2;
  if (!boxFits(frame, cx, cz, len, w)) return;
  for (let i = 0; i < 6; i++) {
    const off = (i - 2.5) * (len / 6), h = 0.14 * (i + 1);
    m.box(cx + off, FLOOR, cz, len / 6 - 0.03, h, w * 0.82, i % 2 ? L.steel : L.steelDark);
  }
  for (const side of [-1, 1]) {
    m.box(cx, FLOOR + 0.24, cz + side * (w * 0.48), len, 0.54, 0.08, L.glassLight);
  }
}

// Row of automatic Japanese IC / Suica ticket gates with brushed steel housings and glowing green readers.
function ticketGateRow(m: CitySolids, frame: PlaceFrame, gx: number, gz: number, lanes: number): void {
  const L = TOKYO_STATION_LOOK;
  const pitch = 0.86, total = lanes * pitch;
  if (!boxFits(frame, gx, gz, total + 0.4, 1.3)) return;
  for (let i = 0; i <= lanes; i++) {
    const px = gx - total / 2 + i * pitch;
    m.box(px, FLOOR, gz, 0.22, 0.62, 1.05, L.steel);
    m.box(px, FLOOR + 0.62, gz, 0.24, 0.06, 1.08, L.steelDark);
    if (i < lanes) {
      m.box(px + 0.14, FLOOR + 0.56, gz + 0.34, 0.14, 0.08, 0.18, illuminated(L.jrGreen, true));
    }
  }
  // Overhead illuminated JR ticket-gate header beam.
  m.box(gx, FLOOR + 1.65, gz, total + 0.6, 0.34, 0.24, L.jrGreen);
  m.box(gx, FLOOR + 1.72, gz, total * 0.72, 0.14, 0.28, illuminated(L.lit, true));
}

// Standing Japanese train inside the elevated platform floor (Yamanote E235 or Shinkansen N700S).
function standingTrain(
  m: CitySolids, frame: PlaceFrame, cx: number, cz: number, length: number, style: "yamanote" | "shinkansen",
): void {
  const L = TOKYO_STATION_LOOK;
  const w = 1.16, h = 1.44;
  if (!boxFits(frame, cx, cz, length, w)) return;
  const y0 = FLOOR + 0.14;
  if (style === "shinkansen") {
    m.box(cx, y0, cz, length, h, w, L.shinkansenWhite);
    m.box(cx, y0 + 0.36, cz, length + 0.03, 0.16, w + 0.04, L.jrBlue);
    m.box(cx, y0 + 0.58, cz, length + 0.03, 0.08, w + 0.04, L.jrBlue);
    m.box(cx, y0 + 0.78, cz, length + 0.02, 0.34, w + 0.03, L.glass);
    m.box(cx, y0 + h, cz, length * 0.94, 0.09, w * 0.94, L.steel);
  } else {
    m.box(cx, y0, cz, length, h, w, L.yamanoteSilver);
    m.box(cx, y0 + 0.42, cz, length + 0.03, 0.2, w + 0.04, L.yamanoteGreen);
    m.box(cx, y0 + 0.74, cz, length + 0.02, 0.38, w + 0.03, L.glass);
    for (const frac of [-0.32, 0, 0.32]) {
      m.box(cx + length * frac, y0 + 0.08, cz, 0.58, 1.05, w + 0.05, L.yamanoteGreen);
    }
    m.box(cx, y0 + h, cz, length * 0.95, 0.09, w * 0.95, L.steelDark);
  }
}

// Floor 0: 1F Marunouchi Concourse with twin Octagonal Dome Rotundas, Imperial Hall, IC ticket gates and escalators.
function concourseFixtures(frame: PlaceFrame): FloorFixtures {
  const L = TOKYO_STATION_LOOK, m = citySolids(), labels: FloorFixtures["labels"] = [];
  const { northX, southX, midX, spineZ } = spineCoords(frame);
  const inside = (x: number, z: number): boolean => inFootprint([x, z], frame.rings);

  // Checkerboard marble concourse floor along the north-south spine.
  for (let x = northX - 4; x <= southX + 4; x += 2.6) {
    safeBox(m, frame, x, FLOOR, spineZ, 2.4, 0.015, 4.0, Math.round(x) % 2 === 0 ? L.marble : L.granite);
  }
  // North and South Octagonal Dome Rotundas with zodiac floor medallions and 8 granite piers.
  const rotundaR = 3.5;
  for (const [rx, name] of [[northX, "North Dome Rotunda"], [southX, "South Dome Rotunda"]] as const) {
    const rz = 4.2;
    if (!boxFits(frame, rx, rz, rotundaR * 2, rotundaR * 2)) continue;
    m.oval(rx, FLOOR + 0.014, rz, rotundaR, rotundaR, L.marble, 16);
    m.oval(rx, FLOOR + 0.02, rz, rotundaR * 0.66, rotundaR * 0.66, L.brick, 16);
    m.oval(rx, FLOOR + 0.026, rz, rotundaR * 0.3, rotundaR * 0.3, L.gold, 8);
    for (let i = 0; i < 8; i++) {
      const a = i * Math.PI / 4, px = rx + Math.cos(a) * rotundaR * 0.9, pz = rz + Math.sin(a) * rotundaR * 0.9;
      if (inside(px, pz)) m.box(px, FLOOR, pz, 0.28, 2.2, 0.28, L.granite);
    }
    labels.push({ name, at: [rx, 1.0, rz] });
  }
  // Central Imperial Entrance Hall red carpet runner and marble columns.
  if (safeBox(m, frame, midX, FLOOR + 0.02, spineZ, 6.2, 0.014, 2.2, L.brick)) {
    for (const dx of [-2.4, 2.4]) for (const dz of [-1.2, 1.2]) {
      safeBox(m, frame, midX + dx, FLOOR, spineZ + dz, 0.32, 2.2, 0.32, L.granite);
    }
    labels.push({ name: "Imperial Entrance Hall", at: [midX, 1.1, spineZ] });
  }
  // Automatic IC / Suica ticket gates at North, Central and South concourses leading to the JR platforms.
  ticketGateRow(m, frame, northX + 8.5, spineZ - 0.4, 5);
  ticketGateRow(m, frame, midX, spineZ - 1.4, 6);
  ticketGateRow(m, frame, southX - 8.5, spineZ - 0.4, 5);
  labels.push({ name: "Marunouchi Central Gates", at: [midX, 2.1, spineZ - 1.4] });
  // Escalators climbing from the 1F concourse toward the transfer mezzanine and elevated platforms.
  escalatorBank(m, frame, northX + 16, spineZ - 0.8);
  escalatorBank(m, frame, southX - 16, spineZ - 0.8);
  labels.push({ name: "Escalators to Platforms", at: [northX + 16, 1.4, spineZ - 0.8] });
  return { faces: m.faces, labels };
}

// Floor 1: 2F Tokyo Station Hotel Gallery, Dome balcony overlooks and illuminated JR/Shinkansen departure board.
function mezzanineFixtures(frame: PlaceFrame): FloorFixtures {
  const L = TOKYO_STATION_LOOK, m = citySolids(), labels: FloorFixtures["labels"] = [];
  const { northX, southX, midX, spineZ } = spineCoords(frame);
  for (let x = northX + 4; x <= southX - 4; x += 3.2) {
    safeBox(m, frame, x, FLOOR + 0.01, spineZ, 2.9, 0.014, 1.3, L.brick);
    safeBox(m, frame, x, FLOOR + 0.02, spineZ - 1.1, 0.44, 0.58, 0.34, L.bronze);
  }
  // Rotunda overlook ring balustrades around North and South Dome wells.
  for (const rx of [northX, southX]) {
    const rz = 4.2;
    if (boxFits(frame, rx, rz, 6.2, 6.2)) {
      m.oval(rx, FLOOR + 0.012, rz, 3.0, 3.0, L.bronze, 16);
      m.oval(rx, FLOOR + 0.02, rz, 2.5, 2.5, L.glass, 16);
    }
  }
  // Illuminated JR & Shinkansen departure board overlooking the central transfer hall.
  if (safeBox(m, frame, midX, FLOOR, spineZ - 1.5, 3.4, 2.0, 0.28, L.jrBlue)) {
    safeBox(m, frame, midX, FLOOR + 0.82, spineZ - 1.34, 2.9, 0.92, 0.08, illuminated(L.lit, true));
    labels.push({ name: "JR & Shinkansen Departures", at: [midX, 2.2, spineZ - 1.5] });
  }
  labels.push({ name: "Tokyo Station Hotel Gallery", at: [midX, 1.0, spineZ + 1.2] });
  escalatorBank(m, frame, northX + 16, spineZ - 0.8);
  escalatorBank(m, frame, southX - 16, spineZ - 0.8);
  return { faces: m.faces, labels };
}

// Floor 2: 3F Elevated JR Platform Deck flush with the +7.2 m viaduct, with rails, tactile lines and standing trains.
function platformFixtures(frame: PlaceFrame): FloorFixtures {
  const L = TOKYO_STATION_LOOK, m = citySolids(), labels: FloorFixtures["labels"] = [];
  const { northX, southX, midX, spineZ } = spineCoords(frame);
  const platY = FLOOR + 0.34;
  // Continuous N-S elevated trackbed, granite island platform, yellow tenji safety stripes and steel rails.
  for (const [cx, len] of [[northX, 12.0], [midX, 24.0], [southX, 12.0]] as const) {
    safeBox(m, frame, cx, FLOOR, spineZ, len, 0.03, 6.2, L.ballast);
    if (safeBox(m, frame, cx, FLOOR + 0.03, spineZ, len - 0.4, 0.31, 2.2, L.platform)) {
      for (const side of [-1, 1]) {
        safeBox(m, frame, cx, platY, spineZ + side * 0.94, len - 0.8, 0.02, 0.14, L.tenji);
      }
    }
    for (const tz of [-2.0, 2.0]) {
      for (const ro of [-0.26, 0.26]) {
        safeBox(m, frame, cx, FLOOR + 0.04, spineZ + tz + ro, len - 0.2, 0.05, 0.06, L.rail);
      }
    }
  }
  // Overhead JR East green & JR Central Shinkansen platform signboards.
  for (const [sx, color, title] of [
    [northX, L.jrGreen, "1-4 Chuo & Yamanote Platforms"],
    [midX, L.jrGreen, "5-10 Tokaido & Yamanote Platforms"],
    [southX, L.jrBlue, "14-23 Shinkansen Transfer Deck"],
  ] as const) {
    if (safeBox(m, frame, sx, platY, spineZ, 2.8, 1.75, 0.36, L.steelDark)) {
      safeBox(m, frame, sx, platY + 1.38, spineZ, 2.7, 0.38, 0.42, color);
      safeBox(m, frame, sx, platY + 1.48, spineZ, 2.1, 0.12, 0.46, illuminated(L.lit, true));
      labels.push({ name: title, at: [sx, platY + 2.0, spineZ] });
    }
  }
  // Standing Yamanote E235 and Shinkansen N700S sets visible along the elevated platform tracks.
  standingTrain(m, frame, midX - 5.2, spineZ - 2.0, 10.6, "yamanote");
  standingTrain(m, frame, midX + 5.6, spineZ + 2.0, 11.4, "shinkansen");
  escalatorBank(m, frame, northX + 16, spineZ);
  escalatorBank(m, frame, southX - 16, spineZ);
  return { faces: m.faces, labels };
}

/** Floor fixtures for all three walkable levels of Tokyo Station. */
export function tokyoStationFixtures(frame: PlaceFrame): FloorFixtures[] {
  return [
    concourseFixtures(frame),
    mezzanineFixtures(frame),
    platformFixtures(frame),
  ];
}

// Assigns Tokyo Station staff to operational posts:
// Osamu Shimizu (Bus driver) at Marunouchi Bus Dispatch on 1F Concourse;
// Kenji Takahashi (Station dispatcher), Takashi Watanabe (Train conductor) and Ryo Yoshida (Shinkansen engineer)
// at JR Dispatch & Operations on 2F Operations Mezzanine.
function partitionStaff(own: readonly (readonly StreetRoom[])[]) {
  const flat = own.flat();
  const allPeople = flat.flatMap((r) => r.people);
  const busStaff = allPeople.filter((p) => /bus/i.test(p.role));
  const railStaff = allPeople.filter((p) => !/bus/i.test(p.role));
  const extra = flat.filter((r) => !r.people.length && r.type !== "office" && r.type !== "ops");
  const renamed = (r: StreetRoom): StreetRoom =>
    r.type === "meeting" ? { ...r, name: "JR Briefing Room", share: 1.1 }
      : r.type === "breakroom" ? { ...r, name: "Crew Rest Room", share: 1.0 }
        : r;
  return { busStaff, railStaff, extra: extra.map(renamed) };
}

// Explicit floor elevations: 1F Concourse on ground, 2F Mezzanine below the +7.2 m viaduct,
// and 3F Elevated JR Platform Deck flush with the +7.2 m viaduct deck (GROUND_Y + TS_VIADUCT_Y).
const LEVEL_CONCOURSE = GROUND_Y + 0.04;
const LEVEL_MEZZANINE = GROUND_Y + tsMetres(3.6);
const LEVEL_PLATFORMS = GROUND_Y + TS_VIADUCT_Y - FLOOR - 0.014;
const LEVEL_CANOPY = GROUND_Y + TS_CANOPY_EAVE;

export const TOKYO_STATION_LEVELS: readonly number[] = [
  LEVEL_CONCOURSE, LEVEL_MEZZANINE, LEVEL_PLATFORMS, LEVEL_CANOPY,
];

export const TOKYO_STATION_CEILINGS: readonly number[] = [
  GROUND_Y + tsMetres(3.4),
  GROUND_Y + tsMetres(6.7),
  LEVEL_CANOPY,
];

export const TOKYO_STATION_LIFTS: readonly VerticalLink[] = [
  { id: "north-dome-lift", kind: "lift", floors: [0, 1, 2], at: [-44.0, 1.0], rideSeconds: 6, capacity: 16 },
  { id: "south-dome-lift", kind: "lift", floors: [0, 1, 2], at: [30.0, 1.0], rideSeconds: 6, capacity: 16 },
];

/** Three-level walkable landmark interior plan for Tokyo Station. */
export function tokyoStationPlan(_map: CityMap, b: MapBuilding, own: readonly (readonly StreetRoom[])[]): LandmarkPlan {
  const frame = tokyoStationFrame(b);
  const { busStaff, railStaff, extra } = partitionStaff(own);
  const concourseFloor: StreetRoom[] = [
    room("ticket-hall", "Midori-no-Madoguchi", 2.0),
    room("reception", "Marunouchi Central Gate", 2.0),
    { type: "office", name: "Marunouchi Bus Dispatch", people: busStaff, share: 1.2 },
    room("cafe", "Ekiben & Station Cafe", 1.3),
    room("waiting", "Marunouchi Waiting Hall", 1.5),
  ];
  const mezzanineFloor: StreetRoom[] = [
    { type: "ops", name: "JR Dispatch & Operations", people: railStaff, share: 1.5 },
    ...extra,
    room("meeting", "Tokyo Station Hotel Lobby", 1.5),
    room("office", "Tokyo Station Gallery", 1.3),
    room("waiting", "Transfer Lounge", 1.4),
  ];
  const platformFloor: StreetRoom[] = [
    room("ops", "Platform Supervisor", 1.3),
    room("reception", "South Platform Concourse", 1.6),
    room("reception", "North Platform Concourse", 1.6),
    room("waiting", "Shinkansen Waiting Room", 1.6),
  ];
  return {
    floors: [concourseFloor, mezzanineFloor, platformFloor],
    spare: cycle([["waiting", "Waiting Hall"], ["cafe", "Station Kiosk"], ["reception", "Transfer Gate"]]),
    storeys: 3,
    fill: false,
    eave: TS_CANOPY_EAVE,
    levels: TOKYO_STATION_LEVELS,
    ceilings: TOKYO_STATION_CEILINGS,
    lifts: TOKYO_STATION_LIFTS,
    guestFloor: 0,
    axis: frame.u,
    hall: { width: 10, through: b.centre },
    finish: TOKYO_STATION_LOOK.finish,
    what: "Tatsuno Kingo's 1914 red-brick Marunouchi hall, elevated JR viaduct platforms and Yaesu GranRoof",
    fixtures: tokyoStationFixtures,
  };
}
