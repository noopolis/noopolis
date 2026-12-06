// Conciergerie / Palais de la Cite: weathered medieval limestone wings with dark slate roofs along
// the Quai de l'Horloge, the three cylindrical riverside towers (Tour Bonbec, Tour d'Argent, Tour Cesar)
// with conical slate witch-hat roofs, and the 47 m Tour de l'Horloge with its gilded blue-and-gold clock.
import { citySolids, illuminated, type CitySolids } from "../../../shared/layout/city-solids.ts";
import { inFootprint, orientedBox, ringArea } from "../../../shared/layout/footprint-geometry.ts";
import type { FloorFixtures, PlaceFrame } from "../../../shared/layout/place-frame.ts";
import {
  band, cap, centreOf, clock, colonnade, edgesOf, facing, hipRoof, lathe, onEdge, opening, pilaster, polygon, prism, pyramid, ridgeRoof, type Edge,
} from "./amsterdam-landmark-kit.ts";
import { mappedRoof, type MassStyle } from "./amsterdam-landmark-mass.ts";
import type { MapLandmark } from "./city-landmark-types.ts";
import type { CityMap, MapBuilding } from "./city-map-data.ts";
import { CITY_UNIT } from "./city-map-format.ts";
import { room } from "./city-map-rooms.ts";
import { CONCIERGERIE_LOOK as LOOK } from "./skin-paris-landmarks.ts";
import type { Point2, Point3 } from "./street-path-types.ts";
import type { StreetRoom } from "./street-scene.ts";

const metres = (m: number): number => m / CITY_UNIT;
const TOWER_TOP = metres(36), HORLOGE_TOP = metres(47), FLOOR_Y = 0.136;
const CLOCK_BLUE = "#1e3768", CLOCK_GOLD = "#d8b24c", CLOCK_DIAL = "#f7ecc8";

// Selects the 3 cylindrical riverside towers and the NE Tour de l'Horloge from the north Quai de l'Horloge edge.
function findNorthTowers(pieces: readonly MapBuilding[], b: MapBuilding): {
  roundTowers: Point2[];
  horloge: { centre: Point2; yaw: number; side: number };
  skip: Set<number>;
} {
  const northLimit = b.box[2] + 32, eastCorner = b.box[1] - 12;
  const skip = new Set<number>();

  // Cylindrical towers along Quai de l'Horloge: compact high-vertex parts near the north riverfront edge.
  const roundCandidates = pieces
    .filter((p) => {
      const ring = p.rings[0] ?? [], area = ringArea(ring), c = centreOf(ring);
      return c[1] < northLimit && c[0] < eastCorner && ring.length >= 14 && area >= 5 && area <= 22 && p.top >= 8;
    })
    .sort((a, c) => centreOf(a.rings[0] ?? [])[0] - centreOf(c.rings[0] ?? [])[0]);

  const roundTowers: Point2[] = [];
  for (const p of roundCandidates) {
    const c = centreOf(p.rings[0] ?? []);
    if (roundTowers.some((t) => Math.hypot(t[0] - c[0], t[1] - c[1]) < 6)) {
      skip.add(p.index);
      continue;
    }
    roundTowers.push(c);
    skip.add(p.index);
    if (roundTowers.length === 3) break;
  }

  // Tour de l'Horloge at the NE corner: tallest tower cluster near eastCorner & northLimit.
  const horlogeParts = pieces.filter((p) => {
    const c = centreOf(p.rings[0] ?? []);
    return c[0] >= eastCorner && c[1] < northLimit + 5 && p.top >= 12 && ringArea(p.rings[0] ?? []) < 25;
  });
  for (const p of horlogeParts) skip.add(p.index);
  const basePart = horlogeParts.sort((a, c) => ringArea(c.rings[0] ?? []) - ringArea(a.rings[0] ?? []))[0];
  const ob = basePart ? orientedBox(basePart.rings[0] ?? []) : null;
  const horloge = {
    centre: basePart ? centreOf(basePart.rings[0] ?? []) : ([b.box[1] - 2.4, b.box[2] + 28] as Point2),
    yaw: ob ? Math.atan2(ob.u[1], ob.u[0]) : 0.44,
    side: ob ? Math.max(3.6, Math.min(4.6, (ob.hi[0] - ob.lo[0] + ob.hi[1] - ob.lo[1]) / 2)) : 4.2,
  };
  return { roundTowers, horloge, skip };
}

// Draws the 3 cylindrical riverside towers (Tour Bonbec, Tour d'Argent, Tour Cesar) with conical witch-hat roofs.
function drawRoundTower(m: CitySolids, [x, z]: Point2): void {
  const r = metres(4.8), eave = metres(25.2);
  lathe(m, x, z, [[r * 1.04, 0], [r, 0.8], [r, eave - 0.5]], 14, LOOK.stone);
  for (const y of [metres(10), metres(18)]) {
    lathe(m, x, z, [[r * 1.04, y], [r * 1.04, y + 0.18], [r, y + 0.22]], 14, LOOK.trim);
  }
  lathe(m, x, z, [[r, eave - 0.5], [r * 1.1, eave - 0.25], [r * 1.1, eave], [r * 0.96, eave + 0.1]], 14, LOOK.trim);
  lathe(m, x, z, [[r * 1.08, eave], [r * 0.65, eave + (TOWER_TOP - eave) * 0.48], [0.1, TOWER_TOP - 0.5]], 14, LOOK.slate);
  lathe(m, x, z, [[0.14, TOWER_TOP - 0.55], [0.16, TOWER_TOP - 0.3], [0.02, TOWER_TOP]], 6, LOOK.gold);
  // North-facing slit windows overlooking the Seine.
  for (const y of [metres(7), metres(14), metres(20)]) {
    m.face(
      [[x - 0.14, y, z - r - 0.03], [x + 0.14, y, z - r - 0.03], [x + 0.14, y + 0.85, z - r - 0.03], [x - 0.14, y + 0.85, z - r - 0.03]],
      LOOK.glass,
      0.7,
    );
  }
}

// Draws the 47 m square Tour de l'Horloge with its gilded blue-and-gold clock face.
function drawTourDeLHorloge(m: CitySolids, centre: Point2, yaw: number, side: number): void {
  const [x, z] = centre, r = side / Math.SQRT2, shaftTop = metres(33), roofTop = metres(44);
  const square = polygon(x, z, r, 4, yaw + Math.PI / 4);
  prism(m, square, 0, shaftTop, LOOK.stone, LOOK.slate);
  for (const e of edgesOf(square)) {
    for (const at of [0.16, e.length - 0.16]) pilaster(m, e, at, 0, shaftTop, 0.28, 0.08, LOOK.trim);
    for (const y of [metres(11), metres(23)]) band(m, e, y, 0.16, 0.1, LOOK.trim);
    band(m, e, shaftTop - 0.28, 0.28, 0.2, LOOK.trim);
    opening(m, e, { at: e.length / 2, y: metres(25.5), width: e.length * 0.38, height: metres(4.5), head: "pointed", glass: "#242a32", frame: LOOK.trim });
    // Signature blue-and-gold public clock on the north and east public faces.
    if (e.n[0] > 0.25 || e.n[1] < -0.25) {
      const [cx, cz] = onEdge(e, e.length / 2), cy = metres(17.5);
      const s: Point2 = [-e.n[1], e.n[0]];
      const pt = (a: number, b: number, out: number): Point3 => [cx + s[0] * a + e.n[0] * out, cy + b, cz + s[1] * a + e.n[1] * out];
      const hw = 0.88, hh = 1.05;
      m.face([pt(-hw, -hh, 0.02), pt(hw, -hh, 0.02), pt(hw, hh, 0.02), pt(-hw, hh, 0.02)], CLOCK_BLUE, facing(e.n));
      m.face([pt(-hw - 0.08, -hh - 0.08, 0.015), pt(hw + 0.08, -hh - 0.08, 0.015), pt(hw + 0.08, hh + 0.08, 0.015), pt(-hw - 0.08, hh + 0.08, 0.015)], CLOCK_GOLD, 1.0);
      clock(m, cx + e.n[0] * 0.03, cy, cz + e.n[1] * 0.03, e.n, 0.62, illuminated(CLOCK_DIAL), CLOCK_GOLD);
    }
  }
  const lantern = polygon(x, z, r * 0.64, 4, yaw + Math.PI / 4);
  prism(m, lantern, shaftTop, shaftTop + metres(4), LOOK.stone, LOOK.slate);
  colonnade(m, x, z, r * 0.48, 8, shaftTop + metres(4), metres(2.5), 0.12, LOOK.trim, Math.PI / 8);
  pyramid(m, lantern, shaftTop + metres(4), roofTop, LOOK.slate, centre);
  lathe(m, x, z, [[0.14, roofTop - 0.2], [0.18, roofTop + 0.25], [0.02, HORLOGE_TOP]], 6, CLOCK_GOLD);
}

// Fast AABB-filtered mass builder so the 267-part Palais de Justice stays well under 50 ms.
function drawFastMass(m: CitySolids, pieces: readonly MapBuilding[], style: MassStyle): void {
  const eaves = new Map(pieces.map((p) => [p, Math.max(p.base, p.top - style.roof(p).rise)]));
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
    const ring = piece.rings[0] ?? [], area = ringArea(ring);
    const eave = eaves.get(piece)!, roof = style.roof(piece), wall = style.wall(piece);
    const major = area >= 20;
    for (const e of edgesOf(ring, 0.1)) {
      const mid: Point2 = [(e.a[0] + e.b[0]) / 2 + e.n[0] * 0.15, (e.a[1] + e.b[1]) / 2 + e.n[1] * 0.15];
      const from = Math.max(piece.base, against(mid, piece));
      if (from >= eave - 1e-3) continue;
      m.face([[e.a[0], from, e.a[1]], [e.b[0], from, e.b[1]], [e.b[0], eave, e.b[1]], [e.a[0], eave, e.a[1]]], wall, facing(e.n));
      if (major && e.length > 3 && eave - from > 2.2) style.dress?.(m, e, from, eave, piece, false);
    }
    const color = style.roofColor(piece);
    if (roof.kind === "ridge") ridgeRoof(m, ring, eave, roof.rise, color, wall, style.ridge);
    else if (roof.kind === "hip") hipRoof(m, ring, eave, roof.rise, color);
    else if (roof.kind === "pyramid") pyramid(m, ring, eave, eave + roof.rise, color);
    else cap(m, ring, eave, color);
  }
}

function dressWing(m: CitySolids, e: Edge, from: number, to: number, piece: MapBuilding): void {
  const step = metres(4.5), bays = Math.max(1, Math.round(e.length / step)), bay = e.length / bays;
  band(m, e, to - 0.2, 0.2, 0.18, LOOK.trim);
  if (to > metres(8) && from < metres(6)) band(m, e, metres(7.2), 0.12, 0.1, LOOK.trim);
  for (let i = 0; i < bays; i++) {
    for (const [sill, head] of [[metres(1.8), metres(5.0)], [metres(8.5), metres(12.2)]] as const) {
      if (sill < from + 0.2 || head > to - 0.3) continue;
      opening(m, e, {
        at: (i + 0.5) * bay,
        y: sill,
        width: Math.min(bay * 0.42, 0.65),
        height: head - sill,
        head: "pointed",
        glass: illuminated(LOOK.glass, (i + piece.index) % 5 === 0),
        frame: LOOK.trim,
        mullions: 1,
      });
    }
  }
}

function drawConciergerie(m: CitySolids, map: CityMap, b: MapBuilding): number {
  const raw = b.parts?.length ? b.parts.map((i) => map.buildings[i]!).filter(Boolean) : [b];
  const { roundTowers, horloge, skip } = findNorthTowers(raw, b);
  const wings = raw.filter((p) => !skip.has(p.index) && ringArea(p.rings[0] ?? []) >= 2);
  const style: MassStyle = {
    roof: (p) => (p.roof === "unknown" || p.roof === "flat" ? { kind: "flat", rise: 0 } : mappedRoof(p, 0.75, 2.2)),
    wall: () => LOOK.stone,
    roofColor: () => LOOK.slate,
    dress: dressWing,
  };
  drawFastMass(m, wings, style);
  for (const tower of roundTowers) drawRoundTower(m, tower);
  drawTourDeLHorloge(m, horloge.centre, horloge.yaw, horloge.side);
  return HORLOGE_TOP;
}

const cycle = (names: readonly (readonly [string, string])[]) => (_floor: number, slot: number): StreetRoom =>
  room(...names[slot % names.length]!);

const CONCIERGERIE_SPARE: readonly (readonly (readonly [string, string])[])[] = [
  [["archive", "Galerie révolutionnaire"], ["chapel", "Cellule de Marie-Antoinette"], ["workshop", "Cuisines médiévales"], ["reception", "Cour des Femmes"]],
  [["tribunal", "Cour d'Assises"], ["meeting", "Chambres du Palais"], ["archive", "Archives judiciaires"], ["spare-office", "Greffe"]],
];

function conciergerieFixtures(frame: PlaceFrame): FloorFixtures[] {
  const { layout } = frame, [z0, z1] = layout.hall, mid = (z0 + z1) / 2, [x0, x1] = layout.hallRun;
  const inside = (x: number, z: number): boolean => inFootprint([x, z], frame.rings);
  const centre = (x0 + x1) / 2;

  // Floor 0: four-aisled rib-vaulted Salle des Gens d'Armes with rows of stone piers and Gothic arches.
  const f0 = citySolids();
  const h0 = (frame.levels[1] ?? 3) - (frame.levels[0] ?? 0);
  const spring = Math.min(h0 * 0.56, 2.5), crown = Math.min(h0 - 0.25, spring + 0.9);
  for (let x = x0 + 0.4, ix = 0; x < x1 - 0.6; x += 1.4, ix++) {
    for (let z = z0 + 0.2, iz = 0; z < z1 - 0.2; z += 1.4, iz++) {
      const xb = Math.min(x1 - 0.4, x + 1.36), zb = Math.min(z1 - 0.2, z + 1.36);
      if (inside((x + xb) / 2, (z + zb) / 2)) {
        f0.face([[x, FLOOR_Y, z], [xb, FLOOR_Y, z], [xb, FLOOR_Y, zb], [x, FLOOR_Y, zb]], LOOK.slabs[(ix + iz) % LOOK.slabs.length]!);
      }
    }
  }
  const halfSpan = (z1 - z0) / 2;
  const rowsZ = [-halfSpan * 0.52, 0, halfSpan * 0.52];
  for (let x = x0 + 2; x < x1 - 1.5; x += 3.2) {
    for (const dz of rowsZ) {
      const pz = mid + dz;
      if (!inside(x, pz) || !inside(x - 0.36, pz - 0.36) || !inside(x + 0.36, pz + 0.36)) continue;
      lathe(f0, x, pz, [[0.34, FLOOR_Y], [0.34, FLOOR_Y + 0.3], [0.22, FLOOR_Y + 0.42], [0.22, spring - 0.25], [0.34, spring]], 8, LOOK.stone);
    }
    if (inside(x, mid - halfSpan * 0.9) && inside(x, mid + halfSpan * 0.9)) {
      const steps = 6;
      for (let i = 0; i < steps; i++) {
        const a0 = (i / steps) * Math.PI, a1 = ((i + 1) / steps) * Math.PI;
        const za = mid - Math.cos(a0) * halfSpan * 0.9, ya = spring + Math.sin(a0) * (crown - spring);
        const zb = mid - Math.cos(a1) * halfSpan * 0.9, yb = spring + Math.sin(a1) * (crown - spring);
        if (inside(x, za) && inside(x, zb)) {
          f0.face([[x - 0.07, ya, za], [x + 0.07, ya, za], [x + 0.07, yb, zb], [x - 0.07, yb, zb]], LOOK.vault, 0.9);
        }
      }
    }
  }

  // Floor 1: Salle des Pas Perdus & Cour d'Assises bench fixtures.
  const f1 = citySolids();
  for (let x = x0 + 2; x < x1 - 2; x += 4) {
    for (const side of [-1, 1]) {
      const bz = mid + side * 1.1;
      if (inside(x - 1.1, bz) && inside(x + 1.1, bz)) f1.box(x, FLOOR_Y, bz, 2.2, 0.45, 0.55, LOOK.oak);
    }
  }

  return [
    {
      faces: f0.faces,
      labels: [
        { name: "Cuisines médiévales", at: [x0 + 2.5, 0.6, mid] },
        { name: "Salle des Gens d'Armes", at: [centre, 0.8, mid] },
        { name: "Galerie révolutionnaire", at: [x1 - 2.5, 0.6, mid] },
      ],
    },
    {
      faces: f1.faces,
      labels: [
        { name: "Salle des Pas Perdus", at: [centre, 0.7, mid] },
        { name: "Cour d'Assises", at: [x1 - 3, 0.7, mid] },
      ],
    },
  ];
}

export const CONCIERGERIE: MapLandmark = {
  draw: drawConciergerie,
  top: 48 / CITY_UNIT,
  plan(map, b) {
    const raw = b.parts?.length ? b.parts.map((i) => map.buildings[i]!).filter(Boolean) : [b];
    const northWing = raw.find((p) => centreOf(p.rings[0] ?? [])[1] < b.box[2] + 15 && ringArea(p.rings[0] ?? []) > 100);
    const axis = orientedBox(northWing?.rings[0] ?? b.rings[0] ?? []).u;
    const through: Point2 = northWing ? centreOf(northWing.rings[0] ?? []) : [-133, -147];
    return {
      floors: [
        [
          room("council", "Salle des Gens d'Armes", 5),
          room("workshop", "Cuisines médiévales", 3),
          room("archive", "Galerie révolutionnaire", 3),
          room("chapel", "Cellule de Marie-Antoinette", 2),
        ],
        [
          room("council", "Salle des Pas Perdus", 5),
          room("tribunal", "Cour d'Assises", 4),
          room("meeting", "Chambres du Palais", 3),
        ],
      ],
      spare: (floor, slot) => cycle(CONCIERGERIE_SPARE[Math.min(floor, 1)]!)(floor, slot),
      storeys: 2,
      eave: 16 / CITY_UNIT,
      axis,
      hall: { width: 6, through },
      finish: LOOK.finish,
      what: "Medieval royal palace and Revolutionary prison along Quai de l'Horloge",
      fixtures: conciergerieFixtures,
    };
  },
};
