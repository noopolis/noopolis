// Four-level interior program and floor fixtures for Berlin Hauptbahnhof:
// Plan axis runs N-S along the 160 m crossing hall (x = N-S from Europaplatz to Washingtonplatz, z = E-W across the hall).
// Floor 0: Tiefbahnhof (-15 m, Gleise 1-8) with N-S deep island platforms, tracks, escalators and ICE/Regio trains.
// Floor 1: Erdgeschoss (Washingtonplatz / Europaplatz) with DB Reisezentrum, BVG Fahrdienst, cafes, shops and atrium.
// Floor 2: 1. OG (Einkaufspassage & DB Betrieb) with DB Betriebszentrale (Kemal Yilmaz, Stefan Becker) and galleries.
// Floor 3: Stadtbahnhalle (+10 m, Gleise 11-16) aligned with the real mapped curved Stadtbahn platforms and tracks.
import { citySolids, illuminated, type CitySolids, type Material } from "../../../shared/layout/city-solids.ts";
import { earClip, inFootprint, ringArea } from "../../../shared/layout/footprint-geometry.ts";
import type { InteriorFinish } from "../../../shared/layout/interior-types.ts";
import { toPlan, type FloorFixtures, type PlaceFrame } from "../../../shared/layout/place-frame.ts";
import { hauptbahnhofFrame, hbfMetres } from "./berlin-landmark-hauptbahnhof-frame.ts";
import type { LandmarkPlan } from "./city-landmark-types.ts";
import type { CityMap, MapBuilding } from "./city-map-data.ts";
import { WAY_TUNNEL } from "./city-map-format.ts";
import { room } from "./city-map-rooms.ts";
import type { Point2, Point3 } from "./street-path-types.ts";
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

// Floor 0: Tiefbahnhof (-15 m, Gleise 1-8) running lengthwise along the N-S hall (plan X).
function deepPlatformsFixtures(frame: PlaceFrame): FloorFixtures {
  const m = citySolids(), labels: FloorFixtures["labels"] = [];
  const { midX, midZ, spanX, spanZ } = hallBounds(frame);
  const runX = Math.min(spanX - 5, 48), bedZ = Math.min(spanZ - .6, 14.4), platY = FLOOR + .36;
  safeBox(m, frame, midX, FLOOR, midZ, runX, .03, bedZ, BALLAST);
  const zSlots = [-5.4, -1.8, 1.8, 5.4];
  const labelOffsets = [-runX * .3, -runX * .08, runX * .12, runX * .32];
  const names = ["Gleis 1/2 · Tief", "Gleis 3/4 · Fernbahn", "Gleis 5/6 · Fernbahn", "Gleis 7/8 · Regio"];
  zSlots.forEach((dz, idx) => {
    const pz = midZ + dz;
    if (safeBox(m, frame, midX, FLOOR + .03, pz, runX - .6, .34, 1.45, GRANITE)) {
      for (const side of [-1, 1]) safeBox(m, frame, midX, platY, pz + side * .64, runX - 1.0, .02, .08, SAFETY);
      const sx = midX + labelOffsets[idx]!;
      platformSign(m, frame, sx, platY, pz, 0);
      labels.push({ name: names[idx]!, at: [sx, platY + 1.8, pz] });
    }
    if (idx + 1 < zSlots.length) {
      const tz = (pz + midZ + zSlots[idx + 1]!) / 2;
      for (const railOff of [-.28, .28]) safeBox(m, frame, midX, FLOOR + .04, tz + railOff, runX - .4, .06, .06, RAIL);
      if (idx === 0) standingTrain(m, frame, midX - 5.5, tz, Math.min(runX * .42, 19.0), 0, "ice");
      if (idx === 1) standingTrain(m, frame, midX + 6.5, tz, Math.min(runX * .36, 16.0), 0, "regio");
      if (idx === 2) standingTrain(m, frame, midX - 7.0, tz, Math.min(runX * .34, 15.0), 0, "ice");
    }
  });
  escalatorBank(m, frame, midX - runX * .38, midZ, true);
  escalatorBank(m, frame, midX + runX * .38, midZ, true);
  return { faces: m.faces, labels };
}

// Floor 1: Erdgeschoss (Washingtonplatz / Europaplatz) crossing concourse with central light wells and DB Info.
function concourseFixtures(frame: PlaceFrame): FloorFixtures {
  const m = citySolids(), labels: FloorFixtures["labels"] = [];
  const { midX, midZ, spanX, spanZ } = hallBounds(frame);
  const wellW = Math.min(spanX * .22, 12.0), wellD = Math.min(spanZ * .46, 6.8);
  if (safeBox(m, frame, midX, FLOOR + .01, midZ, wellW, .04, wellD, LIGHT_WELL)) {
    for (const dz of [-wellD * .26, wellD * .26]) safeBox(m, frame, midX, FLOOR + .05, midZ + dz, wellW - .6, .04, 1.0, GRANITE_DARK);
    for (const side of [-1, 1]) {
      safeBox(m, frame, midX, FLOOR + .05, midZ + side * (wellD / 2 + .08), wellW + .2, .62, .08, GLASS_RAIL);
      safeBox(m, frame, midX + side * (wellW / 2 + .08), FLOOR + .05, midZ, .08, .62, wellD + .2, GLASS_RAIL);
    }
    labels.push({ name: "Lichthof · Tiefbahnhof", at: [midX, 1.0, midZ] });
  }
  const infoX = midX - wellW / 2 - 5.2;
  if (safeBox(m, frame, infoX, FLOOR, midZ, 2.2, .75, 3.2, DB_BLUE)) {
    safeBox(m, frame, infoX, FLOOR + .75, midZ, 2.3, .08, 3.3, GRANITE);
    safeBox(m, frame, infoX, FLOOR + 1.45, midZ, .14, .35, 2.0, illuminated(WARM, true));
    labels.push({ name: "DB Information", at: [infoX, 1.95, midZ] });
  }
  const escX = midX + wellW / 2 + 5.2;
  escalatorBank(m, frame, escX, midZ - 1.9, true);
  escalatorBank(m, frame, escX, midZ + 1.9, true);
  if (safeBox(m, frame, midX, FLOOR, midZ + wellD / 2 + 1.7, 1.5, 2.2, 1.5, GLASS_RAIL)) {
    safeBox(m, frame, midX, FLOOR, midZ + wellD / 2 + 1.7, 1.62, .12, 1.62, STEEL_DARK);
    labels.push({ name: "Panorama-Aufzug", at: [midX, 2.4, midZ + wellD / 2 + 1.7] });
  }
  return { faces: m.faces, labels };
}

// Floor 2: 1. OG shopping gallery bridges, central atrium opening, departure board and escalators to Stadtbahn.
function galleryFixtures(frame: PlaceFrame): FloorFixtures {
  const m = citySolids(), labels: FloorFixtures["labels"] = [];
  const { midX, midZ, spanX, spanZ } = hallBounds(frame);
  const wellW = Math.min(spanX * .24, 12.6), wellD = Math.min(spanZ * .46, 6.8);
  if (safeBox(m, frame, midX, FLOOR + .01, midZ, wellW, .04, wellD, LIGHT_WELL)) {
    for (const side of [-1, 1]) {
      safeBox(m, frame, midX, FLOOR + .05, midZ + side * (wellD / 2 + .08), wellW + .2, .68, .08, GLASS_RAIL);
      safeBox(m, frame, midX + side * (wellW / 2 + .08), FLOOR + .05, midZ, .08, .68, wellD + .2, GLASS_RAIL);
    }
    safeBox(m, frame, midX, FLOOR + .08, midZ, 2.4, .14, wellD + .3, GRANITE);
    labels.push({ name: "Einkaufspassage · 1. OG", at: [midX, 1.0, midZ] });
  }
  const boardX = midX - wellW / 2 - 4.8;
  if (safeBox(m, frame, boardX, FLOOR, midZ, .28, 2.1, 3.6, DB_BLUE)) {
    safeBox(m, frame, boardX + .16, FLOOR + .85, midZ, .06, 1.0, 3.1, illuminated(WARM, true));
    labels.push({ name: "Abfahrt / Ankunft", at: [boardX, 2.3, midZ] });
  }
  const escX = midX + wellW / 2 + 5.2;
  escalatorBank(m, frame, escX, midZ - 1.9, true);
  escalatorBank(m, frame, escX, midZ + 1.9, true);
  safeBox(m, frame, midX, FLOOR, midZ + wellD / 2 + 1.7, 1.5, 2.2, 1.5, GLASS_RAIL);
  return { faces: m.faces, labels };
}

// Floor 3: Stadtbahnhalle (+10 m, Gleise 11-16) aligned with the real mapped curved Stadtbahn platforms and rails.
function stadtbahnFixtures(map: CityMap, b: MapBuilding, frame: PlaceFrame): FloorFixtures {
  const m = citySolids(), labels: FloorFixtures["labels"] = [];
  const { midX, midZ, spanX, spanZ } = hallBounds(frame);
  const local = ([x, z]: Point2): Point2 => {
    const [px, , pz] = toPlan(frame, [x, 0, z]);
    return [px - frame.x, pz - frame.z];
  };
  const platY = FLOOR + .36;
  const [bl, br, bn, bf] = b.box;

  // Dark ballast bed across the central elevated Stadtbahn crossing zone.
  safeBox(m, frame, midX, FLOOR, midZ, Math.min(spanX - 6, 28), .03, Math.min(spanZ - .4, 14.4), BALLAST);

  // Real mapped elevated Stadtbahn platforms projected into plan coordinates and strictly guarded inside footprint.
  const platNames = ["Gleis 15/16 · Fernbahn", "Gleis 13/14 · Fernbahn", "Gleis 11/12 · S-Bahn"];
  let pCount = 0;
  for (const cover of map.cover) {
    if (cover.kind !== "platform" || ringArea(cover.rings[0] ?? []) < 120) continue;
    if (cover.box[1] < bl - 4 || cover.box[0] > br + 4 || cover.box[3] < bn - 4 || cover.box[2] > bf + 4) continue;
    const pts = (cover.rings[0] ?? []).map(local);
    const tris = earClip(pts).filter((tri) => tri.every(([tx, tz]) => inFootprint([tx!, tz!], frame.rings)));
    if (!tris.length) continue;
    let cx = 0, cz = 0;
    for (const tri of tris) {
      m.face(tri.map(([x, z]): Point3 => [x, platY, z]), GRANITE);
      cx += (tri[0]![0] + tri[1]![0] + tri[2]![0]) / 3 / tris.length;
      cz += (tri[0]![1] + tri[1]![1] + tri[2]![1]) / 3 / tris.length;
    }
    const labelName = platNames[pCount % platNames.length]!;
    if (inFootprint([cx, cz], frame.rings)) {
      platformSign(m, frame, cx, platY, cz, Math.PI / 2);
      labels.push({ name: labelName, at: [cx, platY + 1.8, cz] });
    }
    pCount++;
  }

  // Real mapped elevated Stadtbahn steel rails projected into plan coordinates.
  const trackSamples: { cx: number; cz: number; yaw: number; len: number }[] = [];
  for (const rail of map.rails) {
    if (rail.kind !== "rail" || (rail.flags & WAY_TUNNEL)) continue;
    for (let i = 0; i + 1 < rail.points.length; i++) {
      const rp = rail.points[i]!, rq = rail.points[i + 1]!;
      if (Math.max(rp[0], rq[0]) < bl - 3 || Math.min(rp[0], rq[0]) > br + 3) continue;
      if (Math.max(rp[1], rq[1]) < bn - 3 || Math.min(rp[1], rq[1]) > bf + 3) continue;
      const p = local(rp), q = local(rq);
      const cx = (p[0] + q[0]) / 2, cz = (p[1] + q[1]) / 2;
      const dx = q[0] - p[0], dz = q[1] - p[1], len = Math.hypot(dx, dz);
      if (len < .3 || !inFootprint(p, frame.rings) || !inFootprint(q, frame.rings)) continue;
      const yaw = Math.atan2(dz, dx), nx = -dz / len, nz = dx / len;
      for (const side of [-1, 1]) {
        safeBox(m, frame, cx + nx * .24 * side, FLOOR + .05, cz + nz * .24 * side, len, .06, .06, RAIL, yaw);
      }
      if (len > 4 && Math.abs(cx - midX) < 12 && Math.abs(cz - midZ) < 6) trackSamples.push({ cx, cz, yaw, len });
    }
  }
  // Place one high-contrast standing ICE train on an outer Stadtbahn track so trains are always visible even when paused.
  const bestTrack = trackSamples.sort((a, b) => b.len - a.len)[0];
  if (bestTrack) standingTrain(m, frame, bestTrack.cx, bestTrack.cz, Math.min(bestTrack.len * .8, 12.0), bestTrack.yaw, "ice");

  if (!labels.length && inFootprint([midX, midZ], frame.rings)) {
    labels.push({ name: "Stadtbahnhalle +10 m", at: [midX, platY + 1.8, midZ] });
  }
  escalatorBank(m, frame, midX - 15.5, midZ, true);
  escalatorBank(m, frame, midX + 15.5, midZ, true);
  return { faces: m.faces, labels };
}

/** Floor fixtures for all four walkable levels of Berlin Hauptbahnhof. */
export function hauptbahnhofInteriorFixtures(map: CityMap, b: MapBuilding, frame: PlaceFrame): FloorFixtures[] {
  return [
    deepPlatformsFixtures(frame),
    concourseFixtures(frame),
    galleryFixtures(frame),
    stadtbahnFixtures(map, b, frame),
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

/** Four-level landmark interior plan for Berlin Hauptbahnhof. */
export function hauptbahnhofPlan(map: CityMap, b: MapBuilding, own: readonly (readonly StreetRoom[])[]): LandmarkPlan {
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
    { type: "office", name: "DB Betriebszentrale", people: railStaff, share: 1.4 },
    ...opsExtra,
    room("shop-floor", "Ladengalerie", 1.5),
    room("shop-floor", "Buchhandlung", 1.3),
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
    eave: hbfMetres(16),
    axis: frame.ns,
    hall: { width: 15, through: b.centre },
    finish: HAUPTBAHNHOF_FINISH,
    what: "Berlin's five-level glass crossing station by gmp: elevated Stadtbahn vault, deep N-S platforms and twin Buegelbauten",
    fixtures: (planFrame) => hauptbahnhofInteriorFixtures(map, b, planFrame),
  };
}
