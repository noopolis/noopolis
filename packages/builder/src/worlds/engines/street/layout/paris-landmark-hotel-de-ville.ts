// Hotel de Ville de Paris: Neo-Renaissance municipal palace rebuilt 1874-1882 around inner courtyards.
// Cream-grey Lutetian limestone facades with main cornice at 19 m, tall steep blue-grey slate mansard and
// hipped pavilion roofs to 34 m with gilded cresting, regular arched windows and pilasters, and the central
// 50 m clock campanile belfry with illuminated clock dial, colonnaded lantern and gilded finial.
import { citySolids, illuminated, type CitySolids } from "../../../shared/layout/city-solids.ts";
import { inFootprint, orientedBox, ringArea } from "../../../shared/layout/footprint-geometry.ts";
import type { FloorFixtures, PlaceFrame } from "../../../shared/layout/place-frame.ts";
import {
  band, cap, centreOf, clock, colonnade, edgesOf, facing, hipRoof, lathe, onEdge, opening, pilaster, polygon, prism, ridgeRoof, type Edge,
} from "./amsterdam-landmark-kit.ts";
import type { PartRoof } from "./amsterdam-landmark-mass.ts";
import type { MapLandmark } from "./city-landmark-types.ts";
import type { CityMap, MapBuilding } from "./city-map-data.ts";
import { CITY_UNIT } from "./city-map-format.ts";
import { room } from "./city-map-rooms.ts";
import { HOTEL_DE_VILLE_LOOK as LOOK } from "./skin-paris-landmarks.ts";
import type { Point2 } from "./street-path-types.ts";
import type { StreetRoom } from "./street-scene.ts";

const metres = (m: number): number => m / CITY_UNIT;
const CORNICE = metres(19), WING_TOP = metres(29), PAVILION_TOP = metres(34), CAMPANILE_TOP = metres(50);
const BAY = metres(6.2), FLOOR_Y = 0.136;

const ROWS: readonly [sill: number, head: number, tall: boolean][] = [
  [metres(1.8), metres(5.3), true],
  [metres(7.2), metres(11.4), true],
  [metres(13.0), metres(16.8), false],
];

const isLowCourt = (piece: MapBuilding): boolean => piece.roof === "flat" && piece.top < 3;
const isPavilion = (piece: MapBuilding): boolean =>
  piece.top >= 8.0 || (piece.roof === "hipped" && ringArea(piece.rings[0] ?? []) < 45);

const roofOf = (piece: MapBuilding): PartRoof => {
  if (isLowCourt(piece)) return { kind: "flat", rise: 0 };
  const top = isPavilion(piece) ? PAVILION_TOP : WING_TOP;
  const ring = piece.rings[0] ?? [];
  return { kind: ring.length <= 6 ? "hip" : "ridge", rise: Math.max(0.6, top - CORNICE) };
};

// Lifts main wing eaves to the unified 19 m cornice while leaving low courtyard skylights flat.
function normalizedPieces(map: CityMap, b: MapBuilding): MapBuilding[] {
  const raw = b.parts?.length ? b.parts.map((i) => map.buildings[i]!).filter(Boolean) : [b];
  return raw.map((piece) => {
    if (isLowCourt(piece)) return piece;
    const top = isPavilion(piece) ? PAVILION_TOP : WING_TOP;
    return { ...piece, top: Math.max(piece.top, top) };
  });
}

function dressFacade(m: CitySolids, e: Edge, from: number, to: number, seed: number): void {
  if (e.length < 1.8 || to - from < 2) return;
  const bays = Math.max(1, Math.round(e.length / BAY)), step = e.length / bays;
  if (from < 0.5) band(m, e, 0, metres(1.2), 0.12, LOOK.trim);
  if (to > metres(7)) band(m, e, metres(6.2), 0.14, 0.12, LOOK.trim);
  if (to > metres(13)) band(m, e, metres(12.2), 0.14, 0.12, LOOK.trim);
  if (to > CORNICE - 0.5) band(m, e, to - 0.28, 0.28, 0.3, LOOK.trim);
  for (let i = 0; i <= bays; i++) {
    pilaster(m, e, i * step, from, to - from - 0.28, 0.24, 0.08, LOOK.trim);
  }
  for (let i = 0; i < bays; i++) {
    ROWS.forEach(([sill, head], row) => {
      if (sill < from + 0.15 || head > to - 0.35) return;
      opening(m, e, {
        at: (i + 0.5) * step,
        y: sill,
        width: Math.min(step * 0.44, 0.84),
        height: head - sill,
        head: "round",
        glass: illuminated(LOOK.glass, (i * 5 + row * 3 + seed) % 4 === 0),
        frame: LOOK.trim,
      });
    });
  }
}

// Gilded roof cresting along the top ridge of rectangular hipped pavilion roofs.
function drawCresting(m: CitySolids, pieces: readonly MapBuilding[]): void {
  for (const piece of pieces) {
    if (isLowCourt(piece)) continue;
    const ring = piece.rings[0] ?? [];
    if (ring.length > 6 || ringArea(ring) < 25) continue;
    const { u, v, lo, hi } = orientedBox(ring);
    const half = (hi[1] - lo[1]) / 2, mid = (lo[1] + hi[1]) / 2;
    const inset = Math.min(half, (hi[0] - lo[0]) / 2);
    const rLen = Math.max(0.4, hi[0] - lo[0] - 2 * inset);
    const rx = u[0] * ((lo[0] + hi[0]) / 2) + v[0] * mid, rz = u[1] * ((lo[0] + hi[0]) / 2) + v[1] * mid;
    const y = isPavilion(piece) ? PAVILION_TOP : WING_TOP;
    m.box(rx, y, rz, rLen, 0.18, 0.1, LOOK.gold, Math.atan2(u[1], u[0]));
  }
}

// Arcade piers under courtyard bridges whose mapped underside starts above ground.
function drawArcadePiers(m: CitySolids, pieces: readonly MapBuilding[]): void {
  for (const piece of pieces) {
    if (piece.base < 0.5) continue;
    for (const e of edgesOf(piece.rings[0] ?? [], 1.5)) {
      const [px, pz] = onEdge(e, e.length / 2, -0.2);
      m.box(px, 0, pz, 0.28, piece.base, 0.28, LOOK.stone);
    }
  }
}

// Finds the central west facade facing Place de l'Hotel de Ville and draws the 50 m clock campanile belfry.
function drawCampanile(m: CitySolids, b: MapBuilding): void {
  const outer = b.rings[0] ?? [], ob = orientedBox(outer);
  const midU = (ob.lo[0] + ob.hi[0]) / 2;
  const westEdges = edgesOf(outer, 2).filter((e) => e.n[0] < -0.5);
  const central = westEdges.sort((a, c) => {
    const am = onEdge(a, a.length / 2), cm = onEdge(c, c.length / 2);
    const da = Math.abs(am[0] * ob.u[0] + am[1] * ob.u[1] - midU);
    const dc = Math.abs(cm[0] * ob.u[0] + cm[1] * ob.u[1] - midU);
    return da - dc;
  })[0];
  const front = central ? onEdge(central, central.length / 2) : b.centre;
  const n: Point2 = central ? central.n : [-0.94, -0.34];
  const yaw = Math.atan2(n[1], n[0]);
  const cx = front[0] - n[0] * 1.9, cz = front[1] - n[1] * 1.9;
  const side = metres(7.2), r = side / Math.SQRT2;

  // Frontispiece dormer gable & illuminated circular clock facing the plaza.
  const frontSq = polygon(front[0] - n[0] * 1.1, front[1] - n[1] * 1.1, r * 0.95, 4, yaw + Math.PI / 4);
  prism(m, frontSq, CORNICE, metres(28), LOOK.stone, LOOK.slate);
  for (const e of edgesOf(frontSq)) {
    if (e.n[0] * n[0] + e.n[1] * n[1] > 0.5) {
      const [dx, dz] = onEdge(e, e.length / 2);
      clock(m, dx, metres(23.5), dz, e.n, metres(1.6), illuminated(LOOK.dial), LOOK.gold);
      band(m, e, metres(27.6), 0.25, 0.22, LOOK.gold);
    }
  }

  // Main square belfry stage rising above the central roof (28 m to 37 m).
  const belfry = polygon(cx, cz, r, 4, yaw + Math.PI / 4);
  prism(m, belfry, metres(27.5), metres(37), LOOK.stone, LOOK.slate);
  for (const e of edgesOf(belfry)) {
    for (const at of [0.22, e.length - 0.22]) pilaster(m, e, at, metres(27.5), metres(9.2), 0.24, 0.14, LOOK.trim);
    opening(m, e, {
      at: e.length / 2,
      y: metres(29),
      width: e.length * 0.44,
      height: metres(6),
      head: "round",
      glass: "#262d35",
      frame: LOOK.trim,
    });
    band(m, e, metres(36.7), 0.28, 0.22, LOOK.trim);
  }

  // Colonnaded octagonal lantern (37 m to 44 m), slate/copper dome, and gilded finial to 50 m.
  const rLantern = r * 0.68;
  colonnade(m, cx, cz, rLantern, 8, metres(37), metres(5.5), 0.16, LOOK.trim, Math.PI / 8);
  lathe(m, cx, cz, [[rLantern * 0.48, metres(37)], [rLantern * 0.48, metres(42.5)]], 8, "#2a3038", Math.PI / 8);
  lathe(
    m,
    cx,
    cz,
    [
      [rLantern * 1.05, metres(42.3)],
      [rLantern * 1.05, metres(42.6)],
      [rLantern * 0.82, metres(44.2)],
      [rLantern * 0.38, metres(45.8)],
      [0.14, metres(46.5)],
    ],
    8,
    LOOK.slate,
    Math.PI / 8,
  );
  lathe(
    m,
    cx,
    cz,
    [
      [0.24, metres(46.4)],
      [0.28, metres(47.0)],
      [0.14, metres(47.4)],
      [0.05, metres(49.2)],
      [0.01, CAMPANILE_TOP],
    ],
    8,
    LOOK.gold,
  );
}

// Fast AABB-filtered mass draw for Hotel de Ville's multi-vertex wings.
function drawHotelMass(m: CitySolids, pieces: readonly MapBuilding[]): void {
  const eaves = new Map(pieces.map((p) => {
    const r = roofOf(p);
    return [p, Math.max(p.base, p.top - r.rise)];
  }));
  const against = (p: Point2, self: MapBuilding): number => {
    let max = 0;
    for (const other of pieces) {
      if (other === self || other.base > self.base + 0.3) continue;
      if (p[0] < other.box[0] || p[0] > other.box[1] || p[1] < other.box[2] || p[1] > other.box[3]) continue;
      const e = eaves.get(other)!;
      if (e > max && inFootprint(p, other.rings)) max = e;
    }
    return max;
  };
  for (const piece of pieces) {
    const ring = piece.rings[0] ?? [], eave = eaves.get(piece)!, roof = roofOf(piece);
    for (const e of edgesOf(ring, 0.15)) {
      const mid: Point2 = [(e.a[0] + e.b[0]) / 2 + e.n[0] * 0.15, (e.a[1] + e.b[1]) / 2 + e.n[1] * 0.15];
      const from = Math.max(piece.base, against(mid, piece));
      if (from >= eave - 1e-3) continue;
      m.face([[e.a[0], from, e.a[1]], [e.b[0], from, e.b[1]], [e.b[0], eave, e.b[1]], [e.a[0], eave, e.a[1]]], LOOK.stone, facing(e.n));
      dressFacade(m, e, from, eave, piece.index);
    }
    const color = isLowCourt(piece) ? LOOK.glass : LOOK.slate;
    if (roof.kind === "ridge") ridgeRoof(m, ring, eave, roof.rise, color, LOOK.stone, LOOK.gold);
    else if (roof.kind === "hip") hipRoof(m, ring, eave, roof.rise, color);
    else cap(m, ring, eave, color);
  }
}

function drawHotelDeVille(m: CitySolids, map: CityMap, b: MapBuilding): number {
  const pieces = normalizedPieces(map, b);
  drawHotelMass(m, pieces);
  drawArcadePiers(m, pieces);
  drawCresting(m, pieces);
  drawCampanile(m, b);
  return CAMPANILE_TOP;
}

const cycle = (names: readonly (readonly [string, string])[]) => (_floor: number, slot: number): StreetRoom =>
  room(...names[slot % names.length]!);

const renamed = (rooms: readonly (readonly StreetRoom[])[], names: Readonly<Record<string, string>>): StreetRoom[] =>
  rooms.flat().map((r) => (names[r.type ?? ""] ? { ...r, name: names[r.type ?? ""]! } : r));

const HDV_SPARE: readonly (readonly (readonly [string, string])[])[] = [
  [
    ["spare-office", "Bureaux municipaux"], ["meeting", "Salle Saint-Jean"], ["reception", "Galerie d'Accueil"],
    ["archive", "Greffe"], ["meeting", "Salon Bertrand"], ["meeting", "Salon des Cariatides"],
    ["spare-office", "État civil"], ["archive", "Bibliothèque du Conseil"], ["meeting", "Salon Lobau"],
    ["reception", "Galerie des Tapisseries"], ["spare-office", "Secrétariat général"], ["meeting", "Salle Prévost"],
  ],
  [
    ["meeting", "Salon des Arcades"], ["council", "Salle du Conseil"], ["spare-office", "Cabinet du Maire"],
    ["meeting", "Salon des Sciences"], ["meeting", "Salon des Lettres"], ["meeting", "Salon des Arts"],
    ["meeting", "Salon Jean-Paul Laurens"], ["meeting", "Salle des Commissions"], ["archive", "Archives municipales"],
    ["spare-office", "Galerie de la Presse"], ["meeting", "Salon des Métiers"], ["storage", "Réserves"],
  ],
];

function hotelDeVilleFixtures(frame: PlaceFrame): FloorFixtures[] {
  const { layout } = frame, [z0, z1] = layout.hall, mid = (z0 + z1) / 2, [x0, x1] = layout.hallRun;
  const inside = (x: number, z: number): boolean => inFootprint([x, z], frame.rings);
  const centre = (x0 + x1) / 2;

  // Floor 0: Grand Vestibule checkerboard marble floor & entrance podium.
  const f0 = citySolids();
  for (let x = x0 + 0.4, ix = 0; x < x1 - 0.6; x += 2.4, ix++) {
    for (let z = z0 + 0.2, iz = 0; z < z1 - 0.2; z += 2.4, iz++) {
      const xb = Math.min(x1 - 0.4, x + 2.34), zb = Math.min(z1 - 0.2, z + 2.34);
      if (inside((x + xb) / 2, (z + zb) / 2)) {
        f0.face([[x, FLOOR_Y, z], [xb, FLOOR_Y, z], [xb, FLOOR_Y, zb], [x, FLOOR_Y, zb]], LOOK.slabs[(ix + iz) % 2]!);
      }
    }
  }

  // Floor 1 (Etage de Reception): Salle des Fetes with parquet, colonnade and gilded chandeliers.
  const f1 = citySolids();
  const h1 = (frame.levels[2] ?? 4) - (frame.levels[1] ?? 2);
  for (let x = x0 + 0.4; x < x1 - 0.6; x += 2.6) {
    for (let z = z0 + 0.2, k = 0; z < z1 - 0.2; z += 2.0, k++) {
      const xb = Math.min(x1 - 0.4, x + 2.54), zb = Math.min(z1 - 0.2, z + 1.94);
      if (inside((x + xb) / 2, (z + zb) / 2)) {
        f1.face([[x, FLOOR_Y, z], [xb, FLOOR_Y, z], [xb, FLOOR_Y, zb], [x, FLOOR_Y, zb]], k % 2 ? LOOK.oak : "#a8784a");
      }
    }
  }
  const colH = Math.min(h1 - 0.25, 2.8);
  for (let x = x0 + 2.2; x < x1 - 2.0; x += 3.2) {
    for (const z of [z0 + 0.45, z1 - 0.45]) {
      if (!inside(x, z)) continue;
      f1.box(x, FLOOR_Y, z, 0.32, colH, 0.32, LOOK.marble);
      f1.box(x, FLOOR_Y + colH, z, 0.4, 0.14, 0.4, LOOK.gold);
    }
    if (inside(x, mid)) {
      const cy = Math.max(FLOOR_Y + 1.5, h1 - 0.7);
      lathe(f1, x, mid, [[0.03, cy + 0.55], [0.03, cy + 0.15], [0.42, cy], [0.18, cy - 0.18], [0, cy - 0.22]], 8, LOOK.gold);
      f1.oval(x, cy, mid, 0.28, 0.28, illuminated(LOOK.lamp), 8);
    }
  }

  return [
    {
      faces: f0.faces,
      labels: [
        { name: "Grand Vestibule", at: [x0 + (x1 - x0) * 0.28, 0.6, mid] },
        { name: "Salle Saint-Jean", at: [centre, 0.6, mid] },
      ],
    },
    {
      faces: f1.faces,
      labels: [
        { name: "Salle des Fêtes", at: [centre, 0.8, mid] },
        { name: "Salle du Conseil de Paris", at: [x0 + (x1 - x0) * 0.78, 0.8, mid] },
      ],
    },
    {
      faces: [],
      labels: [{ name: "Archives municipales", at: [centre, 0.6, mid] }],
    },
  ];
}

export const HOTEL_DE_VILLE: MapLandmark = {
  draw: drawHotelDeVille,
  top: 52 / CITY_UNIT,
  plan(_map, b, own) {
    // Great hall runs east-west between the two main inner courtyards (area > 50).
    const courts = b.rings.slice(1).filter((r) => ringArea(r) > 50);
    const c1 = centreOf(courts[0] ?? b.rings[1] ?? b.rings[0] ?? []);
    const c2 = centreOf(courts[1] ?? b.rings[2] ?? b.rings[0] ?? []);
    const d = Math.hypot(c2[0] - c1[0], c2[1] - c1[1]) || 1;
    const axis: Point2 = [-(c2[1] - c1[1]) / d, (c2[0] - c1[0]) / d];
    const across: Point2 = [(c2[0] - c1[0]) / d, (c2[1] - c1[1]) / d];
    const middle: Point2 = [(c1[0] + c2[0]) / 2, (c1[1] + c2[1]) / 2];
    const reach = (ring: readonly Point2[]): number =>
      Math.min(...ring.map(([x, z]) => Math.abs((x - middle[0]) * across[0] + (z - middle[1]) * across[1])));
    const gap = courts.length >= 2 ? Math.max(3.6, Math.min(reach(courts[0]!), reach(courts[1]!)) * 2 - 0.3) : 5;
    const f0 = [
      room("reception", "Grand Vestibule", 3),
      room("meeting", "Salle Saint-Jean", 4),
      ...renamed(own, { office: "Bureaux municipaux", "spare-office": "Bureaux municipaux", reception: "Accueil", meeting: "Salle des Commissions" }),
    ];
    return {
      floors: [
        f0,
        [room("council", "Salle des Fêtes", 5), room("council", "Salle du Conseil de Paris", 4), room("spare-office", "Cabinet du Maire", 2)],
      ],
      spare: (floor, slot) => cycle(HDV_SPARE[Math.min(floor, 1)]!)(floor, slot),
      storeys: 2,
      eave: 19 / CITY_UNIT,
      axis,
      hall: { width: gap, through: middle },
      finish: LOOK.finish,
      what: "The Neo-Renaissance Paris City Hall, rebuilt in 1882 around inner courtyards",
      fixtures: hotelDeVilleFixtures,
    };
  },
};
