// Gare de Lyon (Marius Toudoire, 1900): ornate Belle Epoque dressed limestone headhouse with monumental
// arched windows, zinc/slate mansard pavilions and domes, and the 67 m Tour de l'Horloge square belfry
// with four 6.4 m illuminated clock dials. Filters out p.shed === true so trainShedBodies draws the glass
// Hall 1/2 train shed translucently over the tracks.
import { citySolids, illuminated, type CitySolids } from "../../../shared/layout/city-solids.ts";
import { inFootprint, orientedBox, ringArea } from "../../../shared/layout/footprint-geometry.ts";
import type { FloorFixtures, PlaceFrame } from "../../../shared/layout/place-frame.ts";
import {
  band, centreOf, clock, edgesOf, lathe, opening, pilaster, polygon, prism, type Edge,
} from "./amsterdam-landmark-kit.ts";
import { drawMass, type MassStyle, type PartRoof } from "./amsterdam-landmark-mass.ts";
import type { MapLandmark } from "./city-landmark-types.ts";
import type { CityMap, MapBuilding } from "./city-map-data.ts";
import { CITY_UNIT } from "./city-map-format.ts";
import { room } from "./city-map-rooms.ts";
import { stationFixtures } from "./city-map-station.ts";
import { GARE_DE_LYON_LOOK as LOOK } from "./skin-paris-landmarks.ts";
import type { Point2 } from "./street-path-types.ts";
import type { StreetRoom } from "./street-scene.ts";

const metres = (m: number): number => m / CITY_UNIT;
const CORNICE = metres(21), PAVILION_TOP = metres(31), TOWER_TOP = metres(67);
const BAY = metres(4.4), FLOOR_Y = 0.136;

const roofOf = (piece: MapBuilding): PartRoof => {
  if (piece.roof === "flat" || piece.top < 7) return { kind: "flat", rise: 0 };
  const ring = piece.rings[0] ?? [];
  if (ring.length <= 6 && (piece.roof === "mansard" || piece.roof === "hipped")) {
    return { kind: "hip", rise: Math.max(1.2, piece.top - CORNICE) };
  }
  return { kind: "ridge", rise: Math.max(0.9, piece.top - CORNICE) };
};

function dressHeadhouse(m: CitySolids, e: Edge, from: number, to: number, piece: MapBuilding): void {
  if (e.length < 2.2 || to - from < 2.5) return;
  const bays = Math.max(1, Math.round(e.length / BAY)), step = e.length / bays;
  if (from < 0.5) band(m, e, 0, metres(1.3), 0.14, LOOK.trim);
  if (to > metres(8)) band(m, e, metres(7.5), 0.16, 0.12, LOOK.trim);
  if (to > CORNICE - 0.5) band(m, e, to - 0.3, 0.3, 0.28, LOOK.trim);
  for (let i = 0; i <= bays; i++) {
    pilaster(m, e, i * step, from, to - from - 0.3, 0.26, 0.08, LOOK.trim);
  }
  for (let i = 0; i < bays; i++) {
    const at = (i + 0.5) * step, w = Math.min(step * 0.52, 1.05);
    if (from < metres(1.5) && to > metres(6.8)) {
      opening(m, e, {
        at,
        y: metres(1.4),
        width: w,
        height: metres(5.2),
        head: "round",
        glass: illuminated(LOOK.glass, (i + piece.index) % 3 === 0),
        frame: LOOK.trim,
        mullions: 1,
        transoms: 1,
      });
    }
    if (to > CORNICE - 0.6 && from < metres(8.2)) {
      opening(m, e, {
        at,
        y: metres(9.0),
        width: w * 0.9,
        height: Math.min(to - metres(9.8), metres(7.8)),
        head: "round",
        glass: illuminated(LOOK.lamp, (i * 2 + piece.index) % 4 === 0),
        frame: LOOK.trim,
        mullions: 1,
        transoms: 2,
      });
    }
  }
}

// Locates the northwest corner of the headhouse where Place Louis-Armand meets Rue de Chalon.
function clockTowerCorner(headhouse: readonly MapBuilding[], b: MapBuilding): { centre: Point2; yaw: number } {
  const nw = headhouse.find((p) => p.roof === "mansard") ?? headhouse[0] ?? b;
  const ring = nw.rings[0] ?? b.rings[0] ?? [];
  const ob = orientedBox(ring);
  let northPt = ring[0] ?? b.centre;
  for (const pt of ring) if (pt[1] < northPt[1]) northPt = pt;
  const c = centreOf(ring), dx = c[0] - northPt[0], dz = c[1] - northPt[1], d = Math.hypot(dx, dz) || 1;
  // Step 2.6 units inward from the northernmost tip so the 3.6-unit tower straddles the corner cleanly.
  return { centre: [northPt[0] + (dx / d) * 2.6 + 1.4, northPt[1] + (dz / d) * 2.6 + 0.6], yaw: Math.atan2(ob.u[1], ob.u[0]) };
}

// Draws the 67 m Belle Epoque Tour de l'Horloge with four 6.4 m illuminated clock dials and pyramid dome.
function drawTourDeLHorloge(m: CitySolids, centre: Point2, yaw: number): void {
  const [x, z] = centre, side = metres(8.6), r = side / Math.SQRT2;
  const shaftTop = metres(44), drumTop = metres(54), domeBase = metres(54);
  const square = polygon(x, z, r, 4, yaw + Math.PI / 4);

  prism(m, square, 0, shaftTop, LOOK.stone, LOOK.lead);
  for (const e of edgesOf(square)) {
    for (const at of [0.22, e.length - 0.22]) pilaster(m, e, at, 0, shaftTop, 0.34, 0.12, LOOK.trim);
    for (const y of [metres(14), metres(26), metres(34)]) band(m, e, y, 0.2, 0.14, LOOK.trim);
    band(m, e, shaftTop - 0.35, 0.35, 0.28, LOOK.trim);
    opening(m, e, { at: e.length / 2, y: metres(16), width: e.length * 0.42, height: metres(7.5), head: "round", glass: LOOK.glass, frame: LOOK.trim, mullions: 1 });
    // Four 6.4 m (radius 3.2 m) illuminated clock dials.
    const [cx, cz] = [e.a[0] / 2 + e.b[0] / 2, e.a[1] / 2 + e.b[1] / 2];
    clock(m, cx, metres(39), cz, e.n, metres(3.2), illuminated("#f7ecc8"), LOOK.gold);
  }

  // Belfry drum stage (44 m to 54 m) with dormer pediments and corner pinnacles.
  const drum = polygon(x, z, r * 0.84, 4, yaw + Math.PI / 4);
  prism(m, drum, shaftTop, drumTop, LOOK.stone, LOOK.copper);
  for (const e of edgesOf(drum)) {
    opening(m, e, { at: e.length / 2, y: shaftTop + metres(1.6), width: e.length * 0.44, height: metres(5.5), head: "round", glass: "#242c34", frame: LOOK.trim });
    band(m, e, drumTop - 0.25, 0.25, 0.2, LOOK.trim);
  }
  for (const [px, pz] of square) {
    lathe(m, px, pz, [[0.18, shaftTop], [0.18, shaftTop + 0.6], [0.02, shaftTop + 1.5]], 4, LOOK.stone, yaw);
  }

  // Steep zinc/copper pyramid dome and gilded finial reaching 67 m.
  lathe(
    m,
    x,
    z,
    [
      [r * 0.86, domeBase],
      [r * 0.72, domeBase + metres(3.5)],
      [r * 0.42, domeBase + metres(7.5)],
      [0.2, metres(64.5)],
    ],
    4,
    LOOK.copper,
    yaw + Math.PI / 4,
  );
  lathe(m, x, z, [[0.22, metres(64.3)], [0.26, metres(65)], [0.1, metres(65.5)], [0.02, TOWER_TOP]], 6, LOOK.gold);
}

// Ornate corner cupola dome over the Place Louis-Armand mansard pavilion.
function drawPavilionDome(m: CitySolids, pavilion: MapBuilding): void {
  const [x, z] = centreOf(pavilion.rings[0] ?? []), y0 = PAVILION_TOP - 2;
  lathe(m, x, z, [[1.7, y0], [1.6, y0 + 0.9], [1.1, y0 + 1.9], [0.45, y0 + 2.5], [0.04, y0 + 3.2]], 8, LOOK.lead);
  lathe(m, x, z, [[0.12, y0 + 3.1], [0.16, y0 + 3.3], [0.02, y0 + 3.8]], 6, LOOK.gold);
}

function drawGareDeLyon(m: CitySolids, map: CityMap, b: MapBuilding): number {
  const pieces = b.parts?.length ? b.parts.map((i) => map.buildings[i]!).filter(Boolean) : [b];
  // CRITICAL: filter out p.shed === true so trainShedBodies draws the glass Hall 1/2 train shed translucently.
  const headhouse = pieces.filter((p) => !p.shed).map((p) => (p.top >= 10 ? { ...p, top: PAVILION_TOP } : p));
  const style: MassStyle = {
    roof: roofOf,
    wall: () => LOOK.stone,
    roofColor: (p) => (p.roof === "flat" ? LOOK.lead : LOOK.slate),
    ridge: LOOK.gold,
    dress: dressHeadhouse,
  };
  drawMass(m, headhouse, style);
  const mansard = headhouse.find((p) => p.roof === "mansard");
  if (mansard) drawPavilionDome(m, mansard);
  const { centre, yaw } = clockTowerCorner(headhouse, b);
  drawTourDeLHorloge(m, centre, yaw);
  return TOWER_TOP;
}

const cycle = (names: readonly (readonly [string, string])[]) => (_floor: number, slot: number): StreetRoom =>
  room(...names[slot % names.length]!);

const GARE_SPARE: readonly (readonly (readonly [string, string])[])[] = [
  [["passage", "Passage Quais"], ["waiting", "Hall 1 Grand Concourse"], ["shop-floor", "Galerie Marchande"], ["ticket-hall", "Billetterie"]],
  [["waiting", "Galerie des Quais"], ["cafe", "Salon Le Train Bleu"], ["breakroom", "Espace Voyageurs"]],
];

export const GARE_DE_LYON: MapLandmark = {
  draw: drawGareDeLyon,
  top: 69 / CITY_UNIT,
  plan(map, b) {
    const ring = b.rings[0] ?? [], { u, v, lo, hi } = orientedBox(ring);
    const mu = (lo[0] + hi[0]) / 2, mv = (lo[1] + hi[1]) / 2;
    const mid: Point2 = [u[0] * mu + v[0] * mv, u[1] * mu + v[1] * mv];
    const concourse: StreetRoom[] = [
      room("ticket-hall", "Salle des Fresques", 12),
      room("waiting", "Hall 1 Grand Concourse", 12),
      room("passage", "Passage Hall 1", 10),
      room("passage", "Passage Hall 2", 10),
      room("passage", "Passage Hall 3", 10),
      room("shop-floor", "Galerie Marchande", 8),
      room("cafe", "Buffet de la Gare", 6),
    ];
    const fullConcourse: StreetRoom[] = [
      ...concourse,
      ...Array.from({ length: 40 }, (_, slot) => cycle(GARE_SPARE[0]!)(0, slot)),
    ];
    return {
      floors: [
        concourse,
        [room("cafe", "Le Train Bleu", 12), room("waiting", "Galerie des Quais", 10), room("council", "Salon Doré", 8)],
      ],
      spare: (floor, slot) => cycle(GARE_SPARE[Math.min(floor, 1)]!)(floor, slot),
      storeys: 2,
      eave: 14 / CITY_UNIT,
      axis: u,
      hall: { width: 5, through: mid },
      finish: LOOK.finish,
      what: "Belle Epoque Paris terminal with the 67 m Tour de l'Horloge, Le Train Bleu, and Hall 1/2 sheds",
      fixtures(frame: PlaceFrame): FloorFixtures[] {
        const base = stationFixtures(map, b, frame, fullConcourse);
        const [x0, x1] = frame.layout.hallRun, [z0, z1] = frame.layout.hall, hMid = (z0 + z1) / 2;
        const headX = x0 + (x1 - x0) * 0.22;
        const f0 = base[0] ?? { faces: [], labels: [] };
        const f1 = base[1] ?? { faces: [], labels: [] };
        const dining = citySolids();
        if (inFootprint([headX, hMid], frame.rings) && ringArea(frame.rings[0] ?? []) > 100) {
          dining.box(headX, FLOOR_Y, hMid, 3.6, 0.52, 1.4, LOOK.gold);
          dining.box(headX, FLOOR_Y + 0.52, hMid, 3.4, 0.06, 1.2, LOOK.plaster);
        }
        return [
          {
            faces: f0.faces,
            labels: [...f0.labels, { name: "Salle des Fresques", at: [headX, 0.8, hMid] }],
          },
          {
            faces: [...f1.faces, ...dining.faces],
            labels: [...f1.labels, { name: "Le Train Bleu", at: [headX, 0.9, hMid] }],
          },
        ];
      },
    };
  },
};
