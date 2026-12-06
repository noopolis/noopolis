// Palais du Louvre and Pyramide du Louvre: honey-buff Lutetian limestone palace wings lifted to real 21 m cornice
// and 30-35 m corner/central pavilions under dark Angers slate mansard roofs with gilded cresting, plus the 21.6 m
// glowing low-iron glass Pyramid with brushed-steel tension diagrid and reflecting pool border in Cour Napoleon.
import { citySolids, illuminated, type CitySolids } from "../../../shared/layout/city-solids.ts";
import { earClip, inFootprint, keyhole, orientedBox, ringArea } from "../../../shared/layout/footprint-geometry.ts";
import type { FloorFixtures, PlaceFrame } from "../../../shared/layout/place-frame.ts";
import {
  band, centreOf, facing, lathe, onEdge, opening, pilaster, prism, type Edge,
} from "./amsterdam-landmark-kit.ts";
import { drawMass, type MassStyle, type PartRoof } from "./amsterdam-landmark-mass.ts";
import type { CityMap, MapBuilding } from "./city-map-data.ts";
import { CITY_UNIT } from "./city-map-format.ts";
import type { MapLandmark } from "./city-landmark-types.ts";
import { room } from "./city-map-rooms.ts";
import { LOUVRE_LOOK as LOOK } from "./skin-paris-landmarks.ts";
import type { Point2, Point3 } from "./street-path-types.ts";
import type { StreetRoom } from "./street-scene.ts";

const metres = (m: number): number => m / CITY_UNIT;
const WING_CORNICE = metres(21);
const MANSARD_TOP = metres(26.5);
const PAVILION_CORNICE = metres(25.5);
const PAVILION_TOP = metres(33.5);
const LOUVRE_MAX_TOP = 38 / CITY_UNIT;
const PYRAMID_TOP = metres(21.64);
const PYRAMID_MAX_TOP = 23 / CITY_UNIT;

const piecesOf = (map: CityMap, b: MapBuilding): MapBuilding[] =>
  b.parts?.length ? b.parts.map((i) => map.buildings[i]!).filter(Boolean) : [b];

// Edges of one ring with normals guaranteed to point outside `rings` (out of the solid building into street or court).
function footprintEdges(ring: readonly Point2[], rings: readonly (readonly Point2[])[], shortest = .05): Edge[] {
  const edges: Edge[] = [];
  ring.forEach((a, i) => {
    const b = ring[(i + 1) % ring.length]!, length = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (length < shortest) return;
    const u: Point2 = [(b[0] - a[0]) / length, (b[1] - a[1]) / length], mid: Point2 = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    let n: Point2 = [u[1], -u[0]];
    if (inFootprint([mid[0] + n[0] * .05, mid[1] + n[1] * .05], rings)) n = [-n[0], -n[1]];
    edges.push({ a, b, length, u, n });
  });
  return edges;
}

// Classical Louvre facade dress: plinth, intermediate string course, cornice, pilasters, Renaissance windows.
function dressLouvreFacade(m: CitySolids, e: Edge, from: number, to: number, seed: number): void {
  if (e.length < 1.1) return;
  if (from < .5) band(m, e, 0, metres(1.1), .1, LOOK.trim);
  if (from < metres(10) && to > metres(11)) band(m, e, metres(9.6), metres(.32), .12, LOOK.trim);
  band(m, e, to - .24, .24, .2, LOOK.trim);
  if (e.length < 2.2) return;
  const bays = Math.max(1, Math.round(e.length / metres(6.8)));
  const step = e.length / bays;
  for (let i = 0; i <= bays; i++) {
    pilaster(m, e, i * step, Math.max(from, metres(1.1)), to - Math.max(from, metres(1.1)) - .24, .22, .08, LOOK.trim);
  }
  const rows: readonly [number, number, "round" | "square"][] = [
    [metres(1.8), metres(5.8), "round"],
    [metres(11.2), metres(15.2), "square"],
    [metres(16.4), metres(19.6), "square"],
    [metres(21.6), metres(24.4), "round"],
  ];
  for (let i = 0; i < bays; i++) {
    for (const [row, [sill, head, kind]] of rows.entries()) {
      if (sill < from + .15 || head > to - .3) continue;
      opening(m, e, {
        at: (i + .5) * step, y: sill, width: Math.min(step * .46, .78), height: head - sill, head: kind,
        glass: illuminated(LOOK.glass, (i * 5 + row * 3 + seed) % 6 === 0), frame: LOOK.trim, mullions: 1, transoms: 1,
      });
    }
  }
}

// Classify whether a mapped Louvre part is a pavilion (corner/central) or a regular wing/gallery block.
function isPavilion(piece: MapBuilding): boolean {
  if (piece.roof === "mansard" || piece.roof === "dome" || piece.top > 5.2) return true;
  const { lo, hi } = orientedBox(piece.rings[0] ?? []);
  const len = hi[0] - lo[0], wid = Math.max(.5, hi[1] - lo[1]), area = ringArea(piece.rings[0] ?? []);
  return area >= 70 && area <= 220 && len / wid < 2.6;
}

// Lift underspecified OSM Louvre heights to realistic 21 m wings and 30-35 m pavilions.
function liftedLouvrePart(piece: MapBuilding): MapBuilding {
  if (piece.roof === "dome") return { ...piece, base: PAVILION_TOP - 1.5, top: metres(36.5) };
  if (isPavilion(piece)) {
    const extra = piece.top > 5.2 ? metres(35.5) : PAVILION_TOP;
    return { ...piece, base: 0, top: extra, roof: piece.roof === "unknown" ? "hipped" : piece.roof };
  }
  return { ...piece, base: 0, top: MANSARD_TOP, roof: piece.roof === "unknown" ? "hipped" : piece.roof };
}

const louvrePartStyle: MassStyle = {
  roof: (piece): PartRoof => {
    const eave = piece.top > MANSARD_TOP + .5 ? PAVILION_CORNICE : WING_CORNICE;
    if (piece.roof === "dome") return { kind: "pyramid", rise: Math.max(.5, piece.top - piece.base) };
    return { kind: piece.roof === "pyramidal" ? "pyramid" : "hip", rise: Math.max(1.2, piece.top - eave) };
  },
  wall: () => LOOK.stone,
  roofColor: () => LOOK.slate,
  ridge: LOOK.gold,
  dress: (m, e, from, to, piece) => dressLouvreFacade(m, e, from, to, piece.index),
};

function drawLouvre(m: CitySolids, map: CityMap, b: MapBuilding): number {
  // 1. Draw the full U-shaped and Cour Carree wing shell across all 7 rings (outer + 6 courtyards).
  for (const [ringIdx, ring] of b.rings.entries()) {
    for (const [edgeIdx, e] of footprintEdges(ring, b.rings).entries()) {
      m.face([[e.a[0], 0, e.a[1]], [e.b[0], 0, e.b[1]], [e.b[0], WING_CORNICE, e.b[1]], [e.a[0], WING_CORNICE, e.a[1]]],
        LOOK.stone, facing(e.n));
      dressLouvreFacade(m, e, 0, WING_CORNICE, ringIdx * 17 + edgeIdx);
      // Steep dark Angers slate mansard roof skirt sloping inward where wing thickness permits.
      if (e.length >= 2.2) {
        const inset = inFootprint(onEdge(e, e.length / 2, -1.5), b.rings) ? 1.4
          : inFootprint(onEdge(e, e.length / 2, -.9), b.rings) ? .75 : 0;
        if (inset > 0) {
          const [ia, iz] = onEdge(e, 0, -inset), [ib, jz] = onEdge(e, e.length, -inset);
          m.face([[e.a[0], WING_CORNICE, e.a[1]], [e.b[0], WING_CORNICE, e.b[1]], [ib, MANSARD_TOP, jz], [ia, MANSARD_TOP, iz]],
            LOOK.slate, facing(e.n) + .05);
          m.face([[ia, MANSARD_TOP, iz], [ib, MANSARD_TOP, jz], [ib, MANSARD_TOP + .14, jz], [ia, MANSARD_TOP + .14, iz]],
            LOOK.gold, 1);
        }
      }
    }
  }
  // Cap solid wing roof deck at cornice height.
  for (const [a, c, d] of earClip(keyhole(b.rings))) {
    m.face([[a[0], WING_CORNICE, a[1]], [c[0], WING_CORNICE, c[1]], [d[0], WING_CORNICE, d[1]]], LOOK.slate, .92);
  }
  // 2. Draw the 26 mapped parts lifted to Louvre wing/pavilion heights.
  const parts = piecesOf(map, b).filter((p) => p !== b && ringArea(p.rings[0] ?? []) >= .5).map(liftedLouvrePart);
  if (parts.length) {
    drawMass(m, parts.filter((p) => p.roof !== "dome"), louvrePartStyle);
    for (const dome of parts.filter((p) => p.roof === "dome")) {
      const [dx, dz] = centreOf(dome.rings[0] ?? []);
      lathe(m, dx, dz, [[.95, dome.base], [.9, dome.base + .8], [.55, dome.top - .4], [0, dome.top]], 8, LOOK.lead);
      lathe(m, dx, dz, [[.12, dome.top], [.12, dome.top + .25], [0, dome.top + .7]], 6, LOOK.gold);
    }
  }
  return LOUVRE_MAX_TOP;
}

// Draw the Louvre Pyramid: reflecting pool border, corner pyramidions, warm core glow, glass faces, steel diagrid.
function drawPyramide(m: CitySolids, _map: CityMap, b: MapBuilding): number {
  const ring = b.rings[0] ?? [];
  const { u, v, lo, hi } = orientedBox(ring);
  const cx = u[0] * (lo[0] + hi[0]) / 2 + v[0] * (lo[1] + hi[1]) / 2;
  const cz = u[1] * (lo[0] + hi[0]) / 2 + v[1] * (lo[1] + hi[1]) / 2;
  const half = Math.min(hi[0] - lo[0], hi[1] - lo[1]) * .46;
  const corner = (su: number, sv: number): Point2 => [cx + u[0] * su * half + v[0] * sv * half, cz + u[1] * su * half + v[1] * sv * half];

  // Surrounding reflective water pool border and limestone rim inside b.rings[0].
  prism(m, ring, 0, .14, LOOK.stone, "#1e2d38");
  const poolSquare: Point2[] = [corner(-1, -1), corner(1, -1), corner(1, 1), corner(-1, 1)];
  for (const [i, p] of poolSquare.entries()) {
    const q = poolSquare[(i + 1) % 4]!;
    m.face([[p[0], .16, p[1]], [q[0], .16, q[1]], [q[0], .26, q[1]], [p[0], .26, p[1]]], LOOK.trim, .9);
  }
  // Small corner pyramidions (5 m = 2.08 units) tucked inside the pool border corners.
  const minHalf = half * .98;
  for (const [su, sv] of [[-.82, -.82], [.82, -.82], [.82, .82]] as const) {
    const px = cx + u[0] * su * minHalf + v[0] * sv * minHalf;
    const pz = cz + u[1] * su * minHalf + v[1] * sv * minHalf;
    lathe(m, px, pz, [[1.05, .16], [0, metres(5)]], 4, illuminated("#c9d9e6", true), Math.atan2(u[1], u[0]) + Math.PI / 4);
  }
  // Warm golden-amber interior core glow (Hall Napoleon lantern effect at night).
  const coreHalf = half * .55;
  const core: Point2[] = [
    [cx - u[0] * coreHalf - v[0] * coreHalf, cz - u[1] * coreHalf - v[1] * coreHalf],
    [cx + u[0] * coreHalf - v[0] * coreHalf, cz + u[1] * coreHalf - v[1] * coreHalf],
    [cx + u[0] * coreHalf + v[0] * coreHalf, cz + u[1] * coreHalf + v[1] * coreHalf],
    [cx - u[0] * coreHalf + v[0] * coreHalf, cz - u[1] * coreHalf + v[1] * coreHalf],
  ];
  const coreApex: Point3 = [cx, PYRAMID_TOP * .58, cz];
  for (let i = 0; i < 4; i++) {
    const p = core[i]!, q = core[(i + 1) % 4]!;
    m.face([[p[0], .18, p[1]], [q[0], .18, q[1]], coreApex], illuminated(LOOK.lamp, true), .95);
  }
  // Main 21.64 m low-iron glass Pyramid slopes and brushed-steel tension diagrid ribs.
  const glassBase = half * .88;
  const basePts: Point2[] = [
    [cx - u[0] * glassBase - v[0] * glassBase, cz - u[1] * glassBase - v[1] * glassBase],
    [cx + u[0] * glassBase - v[0] * glassBase, cz + u[1] * glassBase - v[1] * glassBase],
    [cx + u[0] * glassBase + v[0] * glassBase, cz + u[1] * glassBase + v[1] * glassBase],
    [cx - u[0] * glassBase + v[0] * glassBase, cz - u[1] * glassBase + v[1] * glassBase],
  ];
  const apex: Point3 = [cx, PYRAMID_TOP, cz];
  const lerp3 = (a: Point3, b: Point3, t: number): Point3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
  for (let i = 0; i < 4; i++) {
    const p: Point3 = [basePts[i]![0], .22, basePts[i]![1]], q: Point3 = [basePts[(i + 1) % 4]![0], .22, basePts[(i + 1) % 4]![1]];
    m.face([p, q, apex], illuminated("#c9d9e6", true), .86 + .04 * (i % 2));
    // Slender brushed-steel hip rib along corner edge.
    const ribOff = .06;
    const pOut: Point3 = [p[0] + (p[0] - cx) * .01, p[1], p[2] + (p[2] - cz) * .01];
    const pSide: Point3 = [pOut[0] + (q[0] - p[0]) * .02, pOut[1], pOut[2] + (q[2] - p[2]) * .02];
    m.face([pOut, pSide, [apex[0] + ribOff * .3, apex[1] + .04, apex[2] + ribOff * .3]], LOOK.pipes, .95);
    // Horizontal steel ring mullions stepping up each glass face.
    for (const t of [.2, .4, .6, .8]) {
      const a0 = lerp3(p, apex, t), b0 = lerp3(q, apex, t);
      const a1 = lerp3(p, apex, t + .018), b1 = lerp3(q, apex, t + .018);
      m.face([a0, b0, b1, a1], LOOK.pipes, .92);
    }
  }
  return PYRAMID_MAX_TOP;
}

const cycle = (names: readonly (readonly [string, string])[]) => (_floor: number, slot: number): StreetRoom =>
  room(...names[slot % names.length]!);

const renamed = (rooms: readonly (readonly StreetRoom[])[], names: Readonly<Record<string, string>>): StreetRoom[] =>
  rooms.flat().map((r) => names[r.type ?? ""] && !r.name.startsWith(names[r.type ?? ""]!) ? { ...r, name: names[r.type ?? ""]! } : r);

const LOUVRE_ROOMS: readonly (readonly (readonly [string, string])[])[] = [
  [["hall", "Cour Marly"], ["hall", "Cour Puget"], ["archive", "Greek Antiquities"], ["archive", "Egyptian Antiquities"], ["storage", "Medieval Louvre"]],
  [["hall", "Grande Galerie"], ["meeting", "Salle des Etats"], ["hall", "Galerie d'Apollon"], ["reception", "Daru Staircase"]],
  [["meeting", "Upper galleries"], ["archive", "Curatorial archives"], ["spare-office", "Conservation studio"]],
];

function louvreFixtures(frame: PlaceFrame): FloorFixtures[] {
  const inside = (x: number, z: number): boolean => inFootprint([x, z], frame.rings);
  const [x0, x1] = frame.layout.hallRun, [z0, z1] = frame.layout.hall, mid = (z0 + z1) / 2;
  const f0 = citySolids(), f1 = citySolids(), f2 = citySolids();
  const l0: FloorFixtures["labels"] = [], l1: FloorFixtures["labels"] = [], l2: FloorFixtures["labels"] = [];
  const cx = (x0 + x1) / 2;

  // Floor 0: Sculpture courts (Cour Marly, Cour Puget, Antiquities) along valid interior spots.
  for (let i = 0; i < 6; i++) {
    const sx = x0 + (i + 1) * (x1 - x0) / 7;
    for (const sz of [mid - 1.5, mid + 1.5]) {
      if (!inside(sx, sz)) continue;
      f0.box(sx, .14, sz, .6, .55, .6, LOOK.marble);
      lathe(f0, sx, sz, [[.18, .69], [.2, 1.15], [.1, 1.35], [0, 1.45]], 6, LOOK.trim);
    }
  }
  for (const [name, atX] of [["Cour Marly", x0 + (x1 - x0) * .25], ["Cour Puget", cx], ["Antiquities", x0 + (x1 - x0) * .75]] as const) {
    if (inside(atX, mid)) l0.push({ name, at: [atX, 1.6, mid] });
  }

  // Floor 1: Grande Galerie, Salle des Etats with gold-framed Mona Lisa portrait, Galerie d'Apollon.
  for (let x = x0 + 2; x < x1 - 2; x += 4.5) {
    if (inside(x, mid)) f1.box(x, .14, mid, 2.8, .02, 2.2, LOOK.oak);
  }
  const monaX = cx + 1.2, monaZ = mid - 1.2;
  if (inside(monaX, monaZ)) {
    f1.box(monaX, .14, monaZ, 1.8, 2.1, .28, LOOK.paint[0]!);
    f1.box(monaX, .85, monaZ + .16, .62, .8, .06, LOOK.gold);
    f1.box(monaX, .95, monaZ + .2, .44, .6, .03, "#3a4838");
    l1.push({ name: "Salle des Etats", at: [monaX, 2.4, monaZ + .6] });
    l1.push({ name: "Mona Lisa", at: [monaX, 1.8, monaZ + .3] });
  }
  if (inside(x0 + (x1 - x0) * .25, mid)) l1.push({ name: "Grande Galerie", at: [x0 + (x1 - x0) * .25, 1.5, mid] });
  if (inside(x0 + (x1 - x0) * .75, mid)) {
    f1.box(x0 + (x1 - x0) * .75, .14, mid, 1.4, .65, .7, LOOK.gold);
    l1.push({ name: "Galerie d'Apollon", at: [x0 + (x1 - x0) * .75, 1.5, mid] });
  }

  // Floor 2: Upper galleries & Curatorial archives.
  if (inside(cx, mid)) {
    f2.box(cx, .14, mid, 1.8, .55, .9, LOOK.oak);
    l2.push({ name: "Upper galleries", at: [cx, 1.4, mid] });
  }
  if (inside(x0 + (x1 - x0) * .75, mid)) l2.push({ name: "Curatorial archives", at: [x0 + (x1 - x0) * .75, 1.4, mid] });

  const filterIn = (faces: FloorFixtures["faces"]): FloorFixtures["faces"] =>
    faces.filter((f) => f.points.every(([x = 0, , z = 0]) => inside(x, z)));
  return [
    { faces: filterIn(f0.faces), labels: l0 },
    { faces: filterIn(f1.faces), labels: l1 },
    { faces: filterIn(f2.faces), labels: l2 },
  ];
}

function pyramideFixtures(frame: PlaceFrame): FloorFixtures[] {
  const inside = (x: number, z: number): boolean => inFootprint([x, z], frame.rings);
  const [x0, x1] = frame.layout.hallRun, [z0, z1] = frame.layout.hall, mid = (z0 + z1) / 2, cx = (x0 + x1) / 2;
  const m = citySolids(), labels: FloorFixtures["labels"] = [];
  if (inside(cx, mid)) {
    m.oval(cx, .15, mid, 1.3, 1.3, LOOK.slabs[0]!, 16);
    m.box(cx, .16, mid, 1.4, .48, 1.4, LOOK.oak);
    m.box(cx, .64, mid, 1.5, .08, 1.5, LOOK.gold);
    labels.push({ name: "Hall Napoleon", at: [cx, 1.4, mid] });
    labels.push({ name: "Ticket desk", at: [cx, .9, mid + .9] });
  }
  for (const [name, dx, dz] of [["Bookshop", -2.4, 0], ["Richelieu portal", 0, -2.5], ["Denon portal", 0, 2.5], ["Sully portal", 2.4, 0]] as const) {
    const px = cx + dx, pz = mid + dz;
    if (!inside(px, pz)) continue;
    m.box(px, .15, pz, .9, .5, .7, LOOK.trim);
    labels.push({ name, at: [px, 1.2, pz] });
  }
  return [{ faces: m.faces, labels }];
}

export const LOUVRE: MapLandmark = {
  top: LOUVRE_MAX_TOP,
  draw: drawLouvre,
  plan(_map, b, own) {
    const outer = b.rings[0] ?? [];
    const { u } = orientedBox(outer);
    return {
      floors: [
        renamed(own, { reception: "Cour Marly", "spare-office": "Antiquities" }),
        [room("hall", "Grande Galerie", 3), room("meeting", "Salle des Etats", 2), room("hall", "Galerie d'Apollon", 2)],
        [room("meeting", "Upper galleries", 2), room("archive", "Curatorial archives", 2)],
      ],
      spare: (floor, slot) => cycle(LOUVRE_ROOMS[Math.min(floor, 2)]!)(floor, slot),
      storeys: 3,
      eave: WING_CORNICE,
      axis: u,
      hall: { width: 8, through: b.centre },
      finish: LOOK.finish,
      what: "Palais du Louvre, former royal palace and national art museum",
      fixtures: louvreFixtures,
    };
  },
};

export const PYRAMIDE: MapLandmark = {
  top: PYRAMID_MAX_TOP,
  draw: drawPyramide,
  plan(_map, b) {
    const ring = b.rings[0] ?? [];
    const { u } = orientedBox(ring);
    return {
      floors: [[room("ticket-hall", "Hall Napoleon", 3), room("reception", "Ticket desk", 2), room("shop-floor", "Bookshop", 2)]],
      spare: cycle([["passage", "Richelieu portal"], ["passage", "Sully portal"], ["passage", "Denon portal"]]),
      storeys: 1,
      eave: metres(10),
      axis: u,
      hall: { width: 8, through: centreOf(ring) },
      finish: LOOK.finish,
      what: "Pyramide du Louvre, Pei's glass-and-steel entrance over Hall Napoleon",
      fixtures: pyramideFixtures,
    };
  },
};
