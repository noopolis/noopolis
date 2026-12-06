// Berliner Dom (Julius Raschdorff, 1905): Neo-Baroque Silesian sandstone cathedral on Museumsinsel with verdigris
// green copper central dome and gilded lantern (98m), four symmetrical corner cupola towers, Lustgarten portico,
// and a three-level interior with the Hohenzollerngruft crypt, Predigtkirche nave and Empore gallery.
import { citySolids, illuminated, type CitySolids } from "../../../shared/layout/city-solids.ts";
import { earClip, keyhole, orientedBox, ringArea } from "../../../shared/layout/footprint-geometry.ts";
import type { FloorFixtures, PlaceFrame } from "../../../shared/layout/place-frame.ts";
import { band, centreOf, colonnade, edgesOf, lathe, opening, pilaster, polygon, prism, walls } from "./amsterdam-landmark-kit.ts";
import { drawMass, type MassStyle } from "./amsterdam-landmark-mass.ts";
import { metres, piecesOf } from "./berlin-landmark-civic.ts";
import {
  corinthianCol, FLOOR_Y, hallBoxOf, hallSlabs, insidePlan, pedimentSpan, roomCycle, safeRing, TAU,
} from "./berlin-landmark-helpers.ts";
import type { MapLandmark } from "./city-landmark-types.ts";
import type { CityMap, MapBuilding } from "./city-map-data.ts";
import { CITY_UNIT } from "./city-map-format.ts";
import { room } from "./city-map-rooms.ts";
import { BERLIN_PALETTE as P, BERLINER_DOM_FINISH } from "./skin-berlin-landmarks.ts";
import type { Point2, Point3 } from "./street-path-types.ts";

export const DOM_HEIGHT = metres(98);

function dedupeCentres(pts: readonly Point2[], minDist: number): Point2[] {
  const out: Point2[] = [];
  for (const p of pts) {
    if (out.every((q) => Math.hypot(p[0] - q[0], p[1] - q[1]) > minDist)) out.push(p);
  }
  return out;
}

/** Berliner Dom exterior: sandstone Neo-Baroque body, Lustgarten portico, green copper main dome and 4 corner towers. */
export function drawBerlinerDomFull(m: CitySolids, map: CityMap, b: MapBuilding): number {
  const parts = piecesOf(map, b), outer = b.rings[0] ?? [], mainCornice = metres(28);
  const lower = parts.filter((p) => p.base < metres(26) && p.top <= metres(34));
  const style: MassStyle = {
    roof: (p) => p.roof === "gabled" ? { kind: "ridge", rise: metres(4.2) } : { kind: "flat", rise: 0 },
    wall: () => P.sandstoneWarm,
    roofColor: () => P.copperDark,
    dress(mm, e, from, to, piece) {
      if (to - from < metres(4)) return;
      band(mm, e, from, metres(3.0), 0.14, P.plinth);
      band(mm, e, to - 0.28, 0.28, 0.24, P.sandstonePale);
      const bays = Math.max(1, Math.round(e.length / metres(5.5))), step = e.length / bays;
      for (let i = 0; i <= bays; i++) pilaster(mm, e, i * step, from, to - from - 0.28, 0.34, 0.14, P.sandstonePale);
      for (let i = 0; i < bays; i++) {
        opening(mm, e, {
          at: (i + 0.5) * step, y: from + metres(4.2), width: Math.min(step * 0.5, metres(2.5)),
          height: Math.max(1, to - from - metres(6.8)), head: "round",
          glass: illuminated(P.glass, (i + piece.index) % 4 === 0), frame: P.sandstonePale, mullions: 1, transoms: 1,
        });
      }
    },
  };
  if (lower.length) drawMass(m, lower, style);
  else {
    walls(m, outer, 0, mainCornice, P.sandstoneWarm);
    for (const tri of earClip(keyhole(b.rings))) m.face(tri.map(([x, z]): Point3 => [x, mainCornice, z]), P.copperDark, 0.9);
  }

  // Locate the four distinct corner towers from OSM parts (2 tall west towers + 2 east apse towers).
  const westTowerParts = parts.filter((p) => p.base >= metres(26) && p.top >= metres(42) && ringArea(p.rings[0] ?? []) < 45);
  const eastTowerParts = parts.filter((p) => p.base >= metres(26) && p.top >= metres(32) && p.top <= metres(36) && ringArea(p.rings[0] ?? []) > 8 && ringArea(p.rings[0] ?? []) < 22);
  const westCentres = dedupeCentres(westTowerParts.map((p) => centreOf(p.rings[0] ?? [])), metres(8));
  const eastCentres = dedupeCentres(eastTowerParts.map((p) => centreOf(p.rings[0] ?? [])), metres(8));

  // Grand west portico facing Lustgarten (centred cleanly between the two west towers).
  const { u, v } = orientedBox(outer);
  const westOut: Point2 = v[0] < 0 ? v : [-v[0], -v[1]];
  const along: Point2 = u[1] < 0 ? u : [-u[0], -u[1]];
  const portYaw = Math.atan2(along[1], along[0]);
  if (westCentres.length >= 2) {
    const [w0, w1] = [westCentres[0]!, westCentres[1]!];
    const [px, pz] = [(w0[0] + w1[0]) / 2 + westOut[0] * metres(5.5), (w0[1] + w1[1]) / 2 + westOut[1] * metres(5.5)];
    const portW = metres(27), portD = metres(5.2), base = metres(3.2), entab = mainCornice - metres(1.8);
    // Monumental granite steps ascending from Lustgarten.
    for (let i = 0; i < 8; i++) {
      const t = (i + 1) / 8, d = metres(5.5) * (1 - i / 8);
      m.box(px + westOut[0] * (portD * 0.5 + d * 0.5), 0, pz + westOut[1] * (portD * 0.5 + d * 0.5), portW * 0.84, base * t, d, P.plinth, portYaw);
    }
    m.box(px, 0, pz, portW, base, portD, P.plinth, portYaw);
    m.box(px, entab, pz, portW + 0.3, metres(2.2), portD + 0.3, P.sandstonePale, portYaw);
    // Warm floodlighting strip along the grand portico.
    m.box(px + westOut[0] * metres(1.2), base + 0.1, pz + westOut[1] * metres(1.2), portW * 0.78, 0.18, 0.25, illuminated(P.lampWarm, true), portYaw);
    // Paired giant Corinthian columns framing the triple arched entrance portals.
    for (const s of [-10.2, -7.8, -3.2, 3.2, 7.8, 10.2]) {
      const cx = px + along[0] * metres(s) + westOut[0] * (portD * 0.36);
      const cz = pz + along[1] * metres(s) + westOut[1] * (portD * 0.36);
      corinthianCol(m, cx, cz, base, entab, metres(0.68), P.sandstonePale);
    }
    // Triangular Neo-Baroque portico pediment with gilded tympanum relief.
    pedimentSpan(m, px + westOut[0] * (portD * 0.3), pz + westOut[1] * (portD * 0.3), along, westOut, portW * 0.94, mainCornice + metres(0.3), metres(6.2),
      P.sandstoneWarm, P.sandstonePale, P.gold, 0.35);
  }

  // Central monumental octagonal drum and ribbed green copper dome rising to 98m.
  const domePart = parts.find((p) => p.roof === "dome" && ringArea(p.rings[0] ?? []) > 100);
  const [dx, dz] = domePart ? centreOf(domePart.rings[0] ?? []) : b.centre;
  const drumBase = mainCornice, drumTop = metres(54), domeTop = metres(80), lanternBase = metres(79.5), lanternTop = metres(92.5);
  const dr = metres(16.4), oct = polygon(dx, dz, dr, 8, Math.PI / 8);
  walls(m, oct, drumBase, drumTop, P.sandstoneWarm);
  for (const e of edgesOf(oct)) {
    band(m, e, drumBase, metres(1.8), 0.22, P.sandstonePale);
    band(m, e, drumTop - 0.32, 0.34, 0.28, P.sandstonePale);
    opening(m, e, {
      at: e.length / 2, y: drumBase + metres(4.5), width: e.length * 0.48, height: metres(14.5), head: "round",
      glass: illuminated(P.glass, true), frame: P.sandstonePale, mullions: 2, transoms: 2,
    });
  }
  colonnade(m, dx, dz, dr * 1.06, 16, drumBase + metres(1.8), drumTop - drumBase - metres(2.4), 0.28, P.sandstonePale, Math.PI / 8 - 0.08);

  // Curved verdigris green copper main dome with 8 curved exterior ribs following the cupola silhouette.
  const domeProfile: readonly [number, number][] = [
    [dr * 1.05, drumTop], [dr * 1.02, drumTop + metres(6.5)], [dr * 0.9, drumTop + metres(13.5)],
    [dr * 0.68, drumTop + metres(19.5)], [dr * 0.4, drumTop + metres(23.8)], [dr * 0.24, domeTop],
  ];
  lathe(m, dx, dz, domeProfile, 16, P.copper, Math.PI / 16);
  // Eight gilded/dark copper curved ribs along the octagonal corners of the dome.
  for (let i = 0; i < 8; i++) {
    const a = Math.PI / 8 + i * TAU / 8, ca = Math.cos(a), sa = Math.sin(a), tx = -sa * 0.2, tz = ca * 0.2;
    for (let k = 0; k + 1 < domeProfile.length; k++) {
      const [r0, y0] = domeProfile[k]!, [r1, y1] = domeProfile[k + 1]!;
      const p0: Point3 = [dx + (r0 + 0.14) * ca, y0, dz + (r0 + 0.14) * sa];
      const p1: Point3 = [dx + (r1 + 0.14) * ca, y1, dz + (r1 + 0.14) * sa];
      m.face([[p0[0] - tx, p0[1], p0[2] - tz], [p0[0] + tx, p0[1], p0[2] + tz], [p1[0] + tx, p1[1], p1[2] + tz], [p1[0] - tx, p1[1], p1[2] - tz]], P.gold, 0.92);
    }
  }
  // Open gilded & sandstone lantern with green copper cupola cap, orb and 5m golden cross.
  lathe(m, dx, dz, [[dr * 0.26, lanternBase], [dr * 0.25, lanternBase + metres(1.8)]], 8, P.sandstonePale, Math.PI / 8);
  colonnade(m, dx, dz, dr * 0.22, 8, lanternBase + metres(1.8), lanternTop - lanternBase - metres(5.5), 0.16, P.gold, Math.PI / 8);
  lathe(m, dx, dz, [[dr * 0.16, lanternBase + metres(1.8)], [dr * 0.16, lanternTop - metres(3.8)]], 8, illuminated(P.domeGlow, true), Math.PI / 8);
  lathe(m, dx, dz, [[dr * 0.25, lanternTop - metres(3.8)], [dr * 0.18, lanternTop - metres(1.4)], [0, lanternTop]], 8, P.copper, Math.PI / 8);
  lathe(m, dx, dz, [[0, lanternTop - 0.15], [0.38, lanternTop + 0.35], [0, lanternTop + 0.85]], 8, P.gold);
  m.box(dx, lanternTop + 0.75, dz, 0.16, DOM_HEIGHT - lanternTop - 0.75, 0.16, P.gold);
  m.box(dx, DOM_HEIGHT - metres(2.1), dz, metres(2.8), 0.18, 0.18, P.gold);

  // Four symmetrical corner cupola towers (two taller west bell towers at 65m, two east towers at 61m).
  const towers: { at: Point2; radius: number; shaftTop: number; cupolaTop: number; finialTop: number }[] = [
    ...westCentres.slice(0, 2).map((at) => ({ at, radius: metres(4.8), shaftTop: metres(50), cupolaTop: metres(61.5), finialTop: metres(65.5) })),
    ...eastCentres.slice(0, 2).map((at) => ({ at, radius: metres(4.2), shaftTop: metres(47), cupolaTop: metres(57.5), finialTop: metres(61.5) })),
  ];
  for (const { at: [tx, tz], radius: tr, shaftTop, cupolaTop, finialTop } of towers) {
    const tOct = polygon(tx, tz, tr, 8, Math.PI / 8);
    prism(m, tOct, mainCornice, shaftTop, P.sandstoneWarm, P.copperDark);
    for (const e of edgesOf(tOct)) {
      band(m, e, shaftTop - 0.22, 0.24, 0.18, P.sandstonePale);
      opening(m, e, {
        at: e.length / 2, y: mainCornice + metres(4), width: e.length * 0.46, height: metres(10.5),
        head: "round", glass: illuminated(P.glass, true), frame: P.sandstonePale,
      });
    }
    lathe(m, tx, tz, [
      [tr * 1.05, shaftTop], [tr * 0.94, shaftTop + metres(4.5)], [tr * 0.54, shaftTop + metres(8.5)], [tr * 0.24, cupolaTop],
    ], 8, P.copper, Math.PI / 8);
    lathe(m, tx, tz, [[tr * 0.24, cupolaTop], [tr * 0.18, cupolaTop + metres(2)], [0, finialTop]], 8, P.gold, Math.PI / 8);
  }
  return DOM_HEIGHT;
}

/** Berliner Dom three-level interior: Hohenzollerngruft crypt, Predigtkirche nave with altar/organ, and Empore gallery. */
export function berlinerDomFixturesFull(frame: PlaceFrame): FloorFixtures[] {
  const { x0, x1, z0, z1, midX, midZ, spanX, spanZ } = hallBoxOf(frame);
  const east = Math.cos(frame.yaw) >= 0 ? 1 : -1, eastEnd = east > 0 ? x1 : x0, westEnd = east > 0 ? x0 : x1;
  const r = Math.min(spanX, spanZ) * 0.36;

  // Floor 0: Hohenzollerngruft (Crypt) with vaulted sandstone pillars and rows of royal sarcophagi.
  const crypt = citySolids();
  hallSlabs(crypt, frame, P.sandstonePale, P.sandstoneWarm, 1.3);
  for (let i = -3; i <= 3; i++) {
    const px = midX + i * 1.5;
    for (const side of [-1, 1]) {
      const colZ = midZ + side * Math.min(2.6, spanZ * 0.34);
      if (insidePlan(frame, px, colZ, 0.32)) lathe(crypt, px, colZ, [[0.34, FLOOR_Y], [0.3, FLOOR_Y + 2.3], [0.46, FLOOR_Y + 2.55]], 8, P.sandstone);
      // Royal bronze/oak/gilded sarcophagi lined along the vaulted crypt aisles.
      const tombZ = midZ + side * Math.min(1.3, spanZ * 0.17);
      if (Math.abs(i) <= 2 && insidePlan(frame, px, tombZ, 0.42)) {
        crypt.box(px, FLOOR_Y, tombZ, 0.92, 0.22, 0.56, P.plinth);
        crypt.box(px, FLOOR_Y + 0.22, tombZ, 0.78, 0.48, 0.44, i === 0 ? P.gold : i % 2 === 0 ? P.bronze : P.oak);
      }
    }
  }

  // Floor 1: Predigtkirche (Grand Octagonal Nave) with 8 piers, east marble high altar, pulpit, pews and Sauer organ.
  const nave = citySolids();
  safeRing(nave, frame, midX, midZ, 0, r, FLOOR_Y + 0.006, P.sandstoneWarm, 8);
  safeRing(nave, frame, midX, midZ, r * 0.3, r * 0.35, FLOOR_Y + 0.01, P.gold, 8);
  for (let i = 0; i < 8; i++) {
    const a = i * TAU / 8 + Math.PI / 8, px = midX + r * 0.92 * Math.cos(a), pz = midZ + r * 0.92 * Math.sin(a);
    if (insidePlan(frame, px, pz, 0.35)) lathe(nave, px, pz, [[0.38, FLOOR_Y], [0.38, 3.1]], 8, P.marble);
  }
  const altarX = eastEnd - east * 1.6;
  if (insidePlan(frame, altarX, midZ, 0.6)) {
    nave.box(altarX, FLOOR_Y, midZ, 1.5, 0.28, 3.0, P.plinth);
    nave.box(altarX, FLOOR_Y + 0.28, midZ, 0.85, 0.9, 2.0, P.marble);
    nave.box(altarX, FLOOR_Y + 1.18, midZ, 0.12, 0.8, 0.12, P.gold);
  }
  if (insidePlan(frame, midX + east * 1.5, midZ - r * 0.55, 0.4)) {
    lathe(nave, midX + east * 1.5, midZ - r * 0.55, [[0.2, FLOOR_Y], [0.2, 1.1], [0.5, 1.2], [0.5, 1.95]], 8, P.marble);
  }
  for (let p = -3; p <= 2; p++) {
    const px = midX + p * 0.95;
    for (const side of [-1, 1]) {
      const pz = midZ + side * 1.6;
      if (insidePlan(frame, px, pz, 0.4)) nave.box(px, FLOOR_Y, pz, 0.38, 0.44, Math.min(2.2, (z1 - z0) * 0.22), P.oak);
    }
  }
  const organX = westEnd + east * 0.9;
  if (insidePlan(frame, organX, midZ, 0.6)) {
    nave.box(organX, FLOOR_Y, midZ, 0.95, 2.9, Math.min(4.4, spanZ * 0.45), P.oak);
    for (let k = -2; k <= 2; k++) nave.box(organX + east * 0.5, FLOOR_Y + 1.2, midZ + k * 0.55, 0.08, 1.85, 0.18, P.gold);
  }

  // Floor 2: Empore & Dommuseum upper octagonal gallery overlooking the Predigtkirche.
  const empore = citySolids();
  safeRing(empore, frame, midX, midZ, r * 0.7, r * 0.98, FLOOR_Y + 0.01, P.sandstonePale, 8);
  safeRing(empore, frame, midX, midZ, r * 0.69, r * 0.74, FLOOR_Y + 0.78, P.gold, 8);

  return [
    {
      faces: crypt.faces,
      labels: [
        { name: "Hohenzollerngruft", at: [midX, 1.0, midZ] },
        { name: "Prunksarkophage", at: [midX, 1.2, midZ + Math.min(1.3, spanZ * 0.17)] },
      ],
    },
    {
      faces: nave.faces,
      labels: [
        { name: "Predigtkirche", at: [midX, 0.9, midZ] },
        { name: "Hochaltar", at: [altarX, 1.6, midZ] },
        { name: "Sauer-Orgel", at: [organX, 2.9, midZ] },
      ],
    },
    {
      faces: empore.faces,
      labels: [{ name: "Empore & Dommuseum", at: [midX, 1.1, midZ + r * 0.82] }],
    },
  ];
}

export const BERLINER_DOM_LANDMARK: MapLandmark = {
  top: 99 / CITY_UNIT,
  noRoofName: true,
  draw: drawBerlinerDomFull,
  plan(_map, b) {
    const { v } = orientedBox(b.rings[0] ?? []);
    const axis: Point2 = v[0] > 0 ? v : [-v[0], -v[1]];
    return {
      floors: [
        [room("chapel", "Hohenzollerngruft", 3), room("storage", "Kryptagang", 2)],
        [room("chapel", "Tauf- und Traukirche", 2), room("storage", "Kaisertreppenhaus", 2)],
        [room("gallery", "Dommuseum", 2)],
      ],
      spare: roomCycle([["chapel", "Seitenkapelle"], ["storage", "Sakristei"], ["gallery", "Emporengalerie"]]),
      storeys: 3,
      eave: metres(28),
      axis,
      hall: { width: 11, through: b.centre },
      finish: BERLINER_DOM_FINISH,
      what: "Neo-Baroque cathedral on Museumsinsel with green copper dome, Predigtkirche nave and Hohenzollerngruft crypt",
      fixtures: berlinerDomFixturesFull,
    };
  },
};
