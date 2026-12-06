// Four-level interior program and floor fixtures for Berlin Hauptbahnhof:
// Plan axis runs N-S along the 160 m crossing hall (x = N-S from Europaplatz to Washingtonplatz, z = E-W across the hall).
// Floor 0: Tiefbahnhof (-15 m, Gleise 1-8) with N-S deep island platforms, tracks, escalators and ICE/Regio trains.
// Floor 1: Erdgeschoss (Washingtonplatz / Europaplatz) with DB Reisezentrum, BVG Fahrdienst, cafes, shops and atrium.
// Floor 2: 1. OG (Einkaufspassage & DB Betrieb) with DB Betriebszentrale (Kemal Yilmaz, Stefan Becker) and galleries.
// Floor 3: Stadtbahnhalle (+10 m, Gleise 11-16) with E-W elevated island platforms, tracks, DB signs and S-Bahn/ICE trains.
import { citySolids, illuminated, type CitySolids } from "../../../shared/layout/city-solids.ts";
import { inFootprint } from "../../../shared/layout/footprint-geometry.ts";
import type { InteriorFinish } from "../../../shared/layout/interior-types.ts";
import type { FloorFixtures, PlaceFrame } from "../../../shared/layout/place-frame.ts";
import { hauptbahnhofFrame, hbfMetres } from "./berlin-landmark-hauptbahnhof-frame.ts";
import type { LandmarkPlan } from "./city-landmark-types.ts";
import type { CityMap, MapBuilding } from "./city-map-data.ts";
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
    passage: "#c6c0b5",
    office: "#d6d9dc",
    ops: "#cdd4da",
    meeting: "#d4d2cb",
    breakroom: "#d2cabd",
  },
  hall: ["#ddd8ce", "#b2aba0"],
};

const cycle = (names: readonly (readonly [string, string])[]) => (_floor: number, slot: number): StreetRoom =>
  room(...names[slot % names.length]!);

const boxFits = (frame: PlaceFrame, x: number, z: number, w: number, d: number, pad = .14): boolean => {
  const hw = w / 2 + pad, hd = d / 2 + pad;
  return [[0, 0], [-hw, -hd], [hw, -hd], [hw, hd], [-hw, hd]].every(([dx, dz]) => inFootprint([x + dx!, z + dz!], frame.rings));
};

function safeBox(m: CitySolids, frame: PlaceFrame, x: number, y: number, z: number, w: number, h: number, d: number, color: string): boolean {
  if (!boxFits(frame, x, z, w, d)) return false;
  m.box(x, y, z, w, h, d, color);
  return true;
}

function hallBounds(frame: PlaceFrame) {
  const [x0, x1] = frame.layout.hallRun, [z0, z1] = frame.layout.hall;
  return { x0, x1, z0, z1, midX: (x0 + x1) / 2, midZ: (z0 + z1) / 2, spanX: x1 - x0, spanZ: z1 - z0 };
}

// A pair of escalators (up and down) with stepped treads and glazed balustrades.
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

// High-contrast standing train along either X (N-S Tiefbahnhof) or Z (E-W Stadtbahn).
function standingTrain(
  m: CitySolids, frame: PlaceFrame, cx: number, cz: number, length: number, alongX: boolean,
  style: "ice" | "sbahn" | "regio",
): void {
  const w = 1.04, h = 1.4;
  const bw = alongX ? length : w, bd = alongX ? w : length;
  if (!boxFits(frame, cx, cz, bw, bd)) return;
  const y0 = FLOOR + .14;
  if (style === "ice") {
    m.box(cx, y0, cz, bw, h, bd, ICE_BODY);
    m.box(cx, y0 + .42, cz, bw + .03, .14, bd + .03, DB_RED);
    m.box(cx, y0 + .68, cz, bw + .02, .36, bd + .02, ICE_WINDOW);
    m.box(cx, y0 + h, cz, bw * .94, .08, bd * .94, STEEL);
  } else if (style === "sbahn") {
    m.box(cx, y0, cz, bw, h * .46, bd, SBAHN_RED);
    m.box(cx, y0 + h * .46, cz, bw, h * .54, bd, SBAHN_OCHRE);
    m.box(cx, y0 + .64, cz, bw + .02, .34, bd + .02, ICE_WINDOW);
    m.box(cx, y0 + h, cz, bw * .96, .08, bd * .96, STEEL_DARK);
  } else {
    m.box(cx, y0, cz, bw, h, bd, REGIO_RED);
    m.box(cx, y0 + .34, cz, bw + .02, .26, bd + .02, ICE_WINDOW);
    m.box(cx, y0 + .82, cz, bw + .02, .26, bd + .02, ICE_WINDOW);
    for (const frac of [-.28, .28]) {
      const dx = alongX ? length * frac : 0, dz = alongX ? 0 : length * frac;
      m.box(cx + dx, y0 + .08, cz + dz, alongX ? .55 : w + .04, .95, alongX ? w + .04 : .55, REGIO_DOOR);
    }
    m.box(cx, y0 + h, cz, bw * .95, .08, bd * .95, STEEL);
  }
}

// DB blue overhead platform sign on a slender steel hanger.
function platformSign(m: CitySolids, frame: PlaceFrame, x: number, y: number, z: number, alongX: boolean): void {
  const w = alongX ? 2.1 : .24, d = alongX ? .24 : 2.1;
  if (!boxFits(frame, x, z, Math.max(w, .3), Math.max(d, .3))) return;
  m.box(x, y, z, .09, 1.35, .09, STEEL_DARK);
  m.box(x, y + 1.25, z, w, .36, d, DB_BLUE);
  m.box(x, y + 1.34, z, alongX ? w * .72 : d * .15 + .2, .11, alongX ? d + .03 : d * .72, illuminated(WARM, true));
}

// Floor 0: Tiefbahnhof (-15 m, Gleise 1-8) running lengthwise along the N-S hall (plan X).
function deepPlatformsFixtures(frame: PlaceFrame): FloorFixtures {
  const m = citySolids(), labels: FloorFixtures["labels"] = [];
  const { midX, midZ, spanX, spanZ } = hallBounds(frame);
  const runX = Math.min(spanX - 6, 44), bedZ = Math.min(spanZ - .6, 11.4), platY = FLOOR + .34;
  safeBox(m, frame, midX, FLOOR, midZ, runX, .03, bedZ, BALLAST);
  const zSlots = [-4.0, -1.35, 1.35, 4.0];
  const names = ["Gleis 1/2 · Tief", "Gleis 3/4 · Fernbahn", "Gleis 5/6 · Fernbahn", "Gleis 7/8 · Regio"];
  zSlots.forEach((dz, idx) => {
    const pz = midZ + dz;
    if (safeBox(m, frame, midX, FLOOR + .03, pz, runX - .6, .32, 1.15, GRANITE)) {
      for (const side of [-1, 1]) safeBox(m, frame, midX, platY, pz + side * .5, runX - 1.0, .02, .07, SAFETY);
      const sx = midX + (idx % 2 === 0 ? -runX * .2 : runX * .2);
      platformSign(m, frame, sx, platY, pz, true);
      labels.push({ name: names[idx]!, at: [sx, platY + 1.75, pz] });
    }
    if (idx + 1 < zSlots.length) {
      const tz = (pz + midZ + zSlots[idx + 1]!) / 2;
      for (const railOff of [-.24, .24]) safeBox(m, frame, midX, FLOOR + .04, tz + railOff, runX - .4, .06, .06, RAIL);
      if (idx === 0) standingTrain(m, frame, midX - 4.5, tz, Math.min(runX * .38, 15.0), true, "ice");
      if (idx === 2) standingTrain(m, frame, midX + 4.5, tz, Math.min(runX * .34, 13.0), true, "regio");
    }
  });
  escalatorBank(m, frame, midX - runX * .34, midZ, true);
  escalatorBank(m, frame, midX + runX * .34, midZ, true);
  return { faces: m.faces, labels };
}

// Floor 1: Erdgeschoss (Washingtonplatz / Europaplatz) crossing concourse with central light wells and DB Info.
function concourseFixtures(frame: PlaceFrame): FloorFixtures {
  const m = citySolids(), labels: FloorFixtures["labels"] = [];
  const { midX, midZ, spanX, spanZ } = hallBounds(frame);
  const wellW = Math.min(spanX * .22, 11.5), wellD = Math.min(spanZ * .52, 6.0);
  // Central open atrium light well overlooking the -15 m deep platforms.
  if (safeBox(m, frame, midX, FLOOR + .01, midZ, wellW, .04, wellD, LIGHT_WELL)) {
    for (const dz of [-wellD * .24, wellD * .24]) safeBox(m, frame, midX, FLOOR + .05, midZ + dz, wellW - .6, .04, .95, GRANITE_DARK);
    for (const side of [-1, 1]) {
      safeBox(m, frame, midX, FLOOR + .05, midZ + side * (wellD / 2 + .08), wellW + .2, .62, .08, GLASS_RAIL);
      safeBox(m, frame, midX + side * (wellW / 2 + .08), FLOOR + .05, midZ, .08, .62, wellD + .2, GLASS_RAIL);
    }
    labels.push({ name: "Lichthof · Tiefbahnhof", at: [midX, 1.0, midZ] });
  }
  // DB Information desk pavilion on the south crossing axis.
  const infoX = midX - wellW / 2 - 4.5;
  if (safeBox(m, frame, infoX, FLOOR, midZ, 2.2, .75, 3.2, DB_BLUE)) {
    safeBox(m, frame, infoX, FLOOR + .75, midZ, 2.3, .08, 3.3, GRANITE);
    safeBox(m, frame, infoX, FLOOR + 1.45, midZ, .14, .35, 2.0, illuminated(WARM, true));
    labels.push({ name: "DB Information", at: [infoX, 1.95, midZ] });
  }
  // Twin escalator banks and glass panorama lift core.
  const escX = midX + wellW / 2 + 4.5;
  escalatorBank(m, frame, escX, midZ - 1.7, true);
  escalatorBank(m, frame, escX, midZ + 1.7, true);
  if (safeBox(m, frame, midX, FLOOR, midZ + wellD / 2 + 1.5, 1.5, 2.2, 1.5, GLASS_RAIL)) {
    safeBox(m, frame, midX, FLOOR, midZ + wellD / 2 + 1.5, 1.62, .12, 1.62, STEEL_DARK);
    labels.push({ name: "Panorama-Aufzug", at: [midX, 2.4, midZ + wellD / 2 + 1.5] });
  }
  return { faces: m.faces, labels };
}

// Floor 2: 1. OG shopping gallery bridges, central atrium opening, departure board and escalators to Stadtbahn.
function galleryFixtures(frame: PlaceFrame): FloorFixtures {
  const m = citySolids(), labels: FloorFixtures["labels"] = [];
  const { midX, midZ, spanX, spanZ } = hallBounds(frame);
  const wellW = Math.min(spanX * .24, 12.2), wellD = Math.min(spanZ * .52, 6.0);
  if (safeBox(m, frame, midX, FLOOR + .01, midZ, wellW, .04, wellD, LIGHT_WELL)) {
    for (const side of [-1, 1]) {
      safeBox(m, frame, midX, FLOOR + .05, midZ + side * (wellD / 2 + .08), wellW + .2, .68, .08, GLASS_RAIL);
      safeBox(m, frame, midX + side * (wellW / 2 + .08), FLOOR + .05, midZ, .08, .68, wellD + .2, GLASS_RAIL);
    }
    safeBox(m, frame, midX, FLOOR + .08, midZ, 2.2, .14, wellD + .3, GRANITE);
    labels.push({ name: "Einkaufspassage · 1. OG", at: [midX, 1.0, midZ] });
  }
  // Large illuminated DB departure board at the gallery crossing.
  const boardX = midX - wellW / 2 - 4.2;
  if (safeBox(m, frame, boardX, FLOOR, midZ, .28, 2.1, 3.6, DB_BLUE)) {
    safeBox(m, frame, boardX + .16, FLOOR + .85, midZ, .06, 1.0, 3.1, illuminated(WARM, true));
    labels.push({ name: "Abfahrt / Ankunft", at: [boardX, 2.3, midZ] });
  }
  const escX = midX + wellW / 2 + 4.5;
  escalatorBank(m, frame, escX, midZ - 1.7, true);
  escalatorBank(m, frame, escX, midZ + 1.7, true);
  safeBox(m, frame, midX, FLOOR, midZ + wellD / 2 + 1.5, 1.5, 2.2, 1.5, GLASS_RAIL);
  return { faces: m.faces, labels };
}

// Floor 3: Stadtbahnhalle (+10 m, Gleise 11-16) crossing east-west (plan Z) perpendicular to the deep platforms below.
function stadtbahnFixtures(frame: PlaceFrame): FloorFixtures {
  const m = citySolids(), labels: FloorFixtures["labels"] = [];
  const { midX, midZ, spanX, spanZ } = hallBounds(frame);
  const crossX = Math.min(spanX - 8, 22), runZ = Math.min(spanZ - .4, 11.4), platY = FLOOR + .34;
  safeBox(m, frame, midX, FLOOR, midZ, crossX, .03, runZ, BALLAST);
  const xSlots = [-7.2, 0, 7.2];
  const names = ["Gleis 15/16 · Fernbahn", "Gleis 13/14 · Fernbahn", "Gleis 11/12 · S-Bahn"];
  xSlots.forEach((dx, idx) => {
    const px = midX + dx;
    if (safeBox(m, frame, px, FLOOR + .03, midZ, 2.2, .32, runZ - .4, GRANITE)) {
      for (const side of [-1, 1]) safeBox(m, frame, px + side * .98, platY, midZ, .08, .02, runZ - .6, SAFETY);
      platformSign(m, frame, px, platY, midZ - runZ * .22, false);
      labels.push({ name: names[idx]!, at: [px, platY + 1.75, midZ - runZ * .22] });
    }
    if (idx + 1 < xSlots.length) {
      const tx = (px + midX + xSlots[idx + 1]!) / 2;
      for (const trackOff of [-.95, .95]) {
        for (const railOff of [-.2, .2]) safeBox(m, frame, tx + trackOff + railOff, FLOOR + .04, midZ, .06, .06, runZ - .2, RAIL);
      }
      if (idx === 0) standingTrain(m, frame, tx - .95, midZ + .3, Math.min(runZ * .84, 9.4), false, "ice");
      if (idx === 1) standingTrain(m, frame, tx + .95, midZ - .2, Math.min(runZ * .78, 8.8), false, "sbahn");
    }
  });
  // Barrel-vault steel arch springing columns along the north and south flanks of the elevated Stadtbahn hall.
  for (const side of [-1, 1]) {
    for (let kz = -2; kz <= 2; kz++) {
      safeBox(m, frame, midX + side * (crossX / 2 - .2), FLOOR, midZ + kz * (runZ / 5), .26, 2.3, .26, STEEL);
    }
  }
  escalatorBank(m, frame, midX - crossX / 2 - 2.6, midZ, true);
  escalatorBank(m, frame, midX + crossX / 2 + 2.6, midZ, true);
  return { faces: m.faces, labels };
}

/** Floor fixtures for all four walkable levels of Berlin Hauptbahnhof. */
export function hauptbahnhofInteriorFixtures(_map: CityMap, _b: MapBuilding, frame: PlaceFrame): FloorFixtures[] {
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
    r.type === "ops" ? { ...r, name: "DB Leitstelle", share: 2 }
      : r.type === "meeting" ? { ...r, name: "Dienstbesprechung", share: 2 }
        : r.type === "breakroom" ? { ...r, name: "Pausenraum DB", share: 2 }
          : r;
  return { railStaff, tramStaff, opsExtra: opsExtra.map(renamed) };
}

/** Four-level landmark interior plan for Berlin Hauptbahnhof. */
export function hauptbahnhofPlan(map: CityMap, b: MapBuilding, own: readonly (readonly StreetRoom[])[]): LandmarkPlan {
  const frame = hauptbahnhofFrame(b);
  const { railStaff, tramStaff, opsExtra } = partitionStaff(own);
  const deepFloor: StreetRoom[] = [
    room("ops", "Gleisaufsicht Tief", 2),
    room("passage", "Südpassage", 2),
    room("passage", "Nordpassage", 2),
    room("waiting", "Wartebereich Tief", 2),
  ];
  const concourseFloor: StreetRoom[] = [
    room("ticket-hall", "DB Reisezentrum", 3),
    { type: "office", name: "BVG Fahrdienst", people: tramStaff, share: 2 },
    room("cafe", "Bahnhofscafé", 2),
    room("cafe", "Bäckerei", 2),
    room("shop-floor", "Reisebedarf", 2),
    room("waiting", "Empfangshalle", 2),
  ];
  const galleryFloor: StreetRoom[] = [
    { type: "office", name: "DB Betriebszentrale", people: railStaff, share: 3 },
    ...opsExtra,
    room("shop-floor", "Ladengalerie", 2),
    room("shop-floor", "Buchhandlung", 2),
    room("cafe", "Café am Lichthof", 2),
    room("waiting", "DB Lounge", 2),
  ];
  const stadtbahnFloor: StreetRoom[] = [
    room("ops", "Stadtbahn-Aufsicht", 2),
    room("passage", "Weststeg", 2),
    room("passage", "Oststeg", 2),
    room("waiting", "Wartehalle Nord", 2),
  ];
  return {
    floors: [deepFloor, concourseFloor, galleryFloor, stadtbahnFloor],
    spare: cycle([["shop-floor", "Ladengalerie"], ["cafe", "Bistro"], ["waiting", "Wartebereich"]]),
    storeys: 4,
    fill: false,
    eave: hbfMetres(16),
    axis: frame.ns,
    hall: { width: 12, through: b.centre },
    finish: HAUPTBAHNHOF_FINISH,
    what: "Berlin's five-level glass crossing station by gmp: elevated Stadtbahn vault, deep N-S platforms and twin Buegelbauten",
    fixtures: (planFrame) => hauptbahnhofInteriorFixtures(map, b, planFrame),
  };
}
