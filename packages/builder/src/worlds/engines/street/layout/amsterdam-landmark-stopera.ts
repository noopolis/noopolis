// The Stopera (Stadhuis-Muziektheater Amsterdam, Wilhelm Holzbauer & Cees Dam, 1986) on the Amstel bend
// at Waterlooplein: sweeping white-marble and ribbon-glass curved Amstel foyer with river terraces,
// red-orange brick civic wing and elevated zinc-clad stagehouse fly tower.
// Inside: curved white-marble Amstelfoyer at river level, horseshoe Raadzaal (Council Chamber) with
// acoustic timber slats and public lectern on floor 1, and committee rooms / press gallery above.
import { citySolids, illuminated, type CitySolids } from "../../../shared/layout/city-solids.ts";
import { inFootprint, orientedBox, ringArea } from "../../../shared/layout/footprint-geometry.ts";
import type { FloorFixtures, PlaceFrame } from "../../../shared/layout/place-frame.ts";
import { band, cap, edgesOf, lathe, onEdge, opening, pilaster, walls } from "./amsterdam-landmark-kit.ts";
import type { MapLandmark } from "./city-landmark-types.ts";
import type { CityMap, MapBuilding } from "./city-map-data.ts";
import { CITY_UNIT } from "./city-map-format.ts";
import { room } from "./city-map-rooms.ts";
import { STOPERA_LOOK as L } from "./skin-amsterdam-landmarks.ts";
import type { Point2 } from "./street-path-types.ts";
import type { StreetRoom } from "./street-scene.ts";

const metres = (m: number): number => m / CITY_UNIT;
const FLOOR_Y = 0.136;

export const STOPERA_TOP = metres(26);

const piecesOf = (map: CityMap, b: MapBuilding): MapBuilding[] =>
  b.parts?.length ? b.parts.map((i) => map.buildings[i]!).filter(Boolean) : [b];

// Determines whether a part faces the Amstel riverfront (south-west curved marble foyer) vs city/stagehouse.
function isRiverPart(part: MapBuilding, b: MapBuilding): boolean {
  return part.centre[0] < b.centre[0] + 4 && part.centre[1] > b.centre[1] - 2;
}

// Dresses the white-marble curved Amstelfoyer with continuous horizontal glass ribbons and slender mullions.
function dressMarbleFoyer(m: CitySolids, part: MapBuilding, y0: number, y1: number): void {
  const ring = part.rings[0] ?? [];
  walls(m, ring, y0, y1, L.marble);
  cap(m, ring, y1, L.trim, 0.92);
  for (const e of edgesOf(ring, 0.6)) {
    band(m, e, y0 + 0.08, 0.18, 0.08, L.trim);
    band(m, e, y1 - 0.16, 0.18, 0.14, L.marble);
    const span = y1 - y0;
    const bands = span > 3.2 ? [y0 + 0.55, y0 + span * 0.54] : [y0 + 0.5];
    for (const [row, wy] of bands.entries()) {
      const h = Math.min(1.15, span * 0.34);
      if (wy + h > y1 - 0.25) continue;
      const bays = Math.max(1, Math.round(e.length / 2.2));
      for (let i = 0; i < bays; i++) {
        const at = ((i + 0.5) * e.length) / bays;
        const w = Math.min(1.85, (e.length / bays) * 0.84);
        opening(m, e, {
          at,
          y: wy,
          width: w,
          height: h,
          head: "flat",
          glass: illuminated(L.glass, (i + row + part.index) % 2 === 0),
          frame: L.lead,
          mullions: 1,
        });
      }
    }
  }
}

// Dresses the red-orange brick municipal wing and dark corrugated-zinc opera fly tower.
function dressCivicVolume(m: CitySolids, part: MapBuilding, y0: number, y1: number, flyTower: boolean): void {
  const ring = part.rings[0] ?? [];
  const wallColor = flyTower ? L.slate : L.brick;
  const roofColor = flyTower ? L.lead : L.slate;
  walls(m, ring, y0, y1, wallColor);
  cap(m, ring, y1, roofColor, 0.86);
  for (const e of edgesOf(ring, 0.8)) {
    band(m, e, y1 - 0.18, 0.2, 0.1, L.trim);
    if (flyTower) {
      // Ribbed zinc cladding pilasters and high clerestory slot on the stagehouse fly tower.
      const ribs = Math.max(2, Math.round(e.length / 1.8));
      for (let i = 0; i < ribs; i++) {
        pilaster(m, e, ((i + 0.5) * e.length) / ribs, y0, y1 - y0 - 0.2, 0.12, 0.08, L.lead);
      }
      if (e.length > 3.5 && y1 - y0 > 2.5) {
        opening(m, e, {
          at: e.length / 2,
          y: y1 - 1.25,
          width: Math.min(e.length * 0.68, 6.5),
          height: 0.55,
          head: "flat",
          glass: illuminated(L.glass, false),
          frame: L.trim,
        });
      }
      continue;
    }
    // Horizontal stone stringcourses and regular municipal office/committee window bays.
    const tiers = Math.max(1, Math.floor((y1 - y0) / 1.6));
    for (let t = 0; t < tiers; t++) {
      const wy = y0 + 0.45 + t * ((y1 - y0 - 0.55) / tiers);
      band(m, e, wy - 0.14, 0.09, 0.05, L.trim);
      const bays = Math.max(1, Math.round(e.length / 2.4));
      for (let i = 0; i < bays; i++) {
        const at = ((i + 0.5) * e.length) / bays;
        const w = Math.min(1.4, (e.length / bays) * 0.62);
        opening(m, e, {
          at,
          y: wy,
          width: w,
          height: 0.95,
          head: "flat",
          glass: illuminated(L.glass, (i + t + part.index) % 3 === 0),
          frame: L.trim,
          mullions: 1,
        });
      }
    }
  }
}

export function drawStopera(m: CitySolids, map: CityMap, b: MapBuilding): number {
  const parts = piecesOf(map, b);
  let top = 0;
  for (const part of parts) {
    const ring = part.rings[0] ?? [];
    if (ring.length < 3) continue;
    // Scale OSM part heights smoothly to the real Stopera profile (river foyer ~12-16m, fly tower ~24m).
    const y0 = part.base * 1.05;
    const y1 = Math.max(y0 + 1.4, part.top * 1.08);
    const flyTower = part.top >= 7.2;
    const river = !flyTower && isRiverPart(part, b);
    if (river) dressMarbleFoyer(m, part, y0, y1);
    else dressCivicVolume(m, part, y0, y1, flyTower);
    top = Math.max(top, y1);
  }
  // White marble riverfront terrace balustrade along the outer edge of the lower curved Amstel wing.
  const foyer = parts.find((p) => isRiverPart(p, b) && ringArea(p.rings[0] ?? []) > 400);
  if (foyer) {
    const ty = foyer.top * 1.08;
    for (const e of edgesOf(foyer.rings[0] ?? [], 1.0)) {
      if (e.n[1] > 0.15 || e.n[0] < -0.15) {
        const [mx, mz] = onEdge(e, e.length / 2, -0.08);
        const yaw = Math.atan2(e.u[1], e.u[0]);
        m.box(mx, ty, mz, e.length, 0.34, 0.14, L.marble, yaw);
        m.box(mx, ty + 0.34, mz, e.length, 0.06, 0.18, L.trim, yaw);
      }
    }
    top = Math.max(top, ty + 0.45);
  }
  return top;
}

// Inside the Stopera: marble Amstelfoyer on floor 0, semicircular wooden Raadzaal (Council Chamber) with
// speaker's lectern and acoustic timber walls on floor 1, and upper committee & press gallery on floor 2.
function stoperaFixtures(frame: PlaceFrame): FloorFixtures[] {
  const { layout } = frame;
  const [z0, z1] = layout.hall;
  const mid = (z0 + z1) / 2;
  const [x0, x1] = layout.hallRun;
  const cx = (x0 + x1) / 2;
  const spanX = Math.max(2, x1 - x0);
  const spanZ = Math.max(2, z1 - z0);
  const inside = (x: number, z: number): boolean => inFootprint([x, z], frame.rings);

  // Floor 0: Amstelfoyer marble paving, slender white marble columns, public hearing registration desk & benches.
  const f0 = citySolids();
  for (let x = x0 + 0.3; x < x1 - 0.3; x += 1.4) {
    for (let z = z0 + 0.15, k = 0; z < z1 - 0.15; z += 1.4, k++) {
      const xb = Math.min(x1 - 0.2, x + 1.36);
      const zb = Math.min(z1 - 0.15, z + 1.36);
      if (inside((x + xb) / 2, (z + zb) / 2)) {
        f0.face([[x, FLOOR_Y, z], [xb, FLOOR_Y, z], [xb, FLOOR_Y, zb], [x, FLOOR_Y, zb]], L.slabs[(k + Math.round(Math.abs(x))) % 2]!);
      }
    }
  }
  for (let x = x0 + 2.0; x < x1 - 1.6; x += 3.2) {
    for (const dz of [-spanZ * 0.34, spanZ * 0.34]) {
      if (inside(x, mid + dz)) lathe(f0, x, mid + dz, [[0.22, FLOOR_Y], [0.2, FLOOR_Y + 2.3], [0.25, FLOOR_Y + 2.4]], 8, L.marble);
    }
  }
  if (inside(cx, mid)) {
    f0.box(cx - Math.min(2.8, spanX * 0.16), FLOOR_Y, mid, 2.2, 0.55, 0.72, L.oak);
    f0.box(cx - Math.min(2.8, spanX * 0.16), FLOOR_Y + 0.55, mid, 2.3, 0.08, 0.8, L.marble);
  }
  for (const offset of [-1.2, 1.8, 4.6]) {
    if (cx + offset < x1 - 1.2 && inside(cx + offset, mid)) {
      f0.box(cx + offset, FLOOR_Y, mid, 1.5, 0.28, 0.52, L.bench);
      f0.box(cx + offset, FLOOR_Y + 0.26, mid, 1.54, 0.06, 0.56, L.oak);
    }
  }

  // Floor 1: Raadzaal (Council Chamber) - warm oak horseshoe council seating, presiding dais & speaker lectern.
  const f1 = citySolids();
  const rOuter = Math.min(spanZ * 0.42, spanX * 0.26, 4.2);
  const rInner = rOuter * 0.56;
  const daisX = cx - rOuter * 0.72;
  if (inside(cx, mid)) {
    f1.oval(cx, FLOOR_Y + 0.006, mid, rOuter + 0.5, rOuter + 0.5, L.finish.floors!["council"]!, 24);
  }
  // Semicircular tiered council benches facing the presiding dais and public hearing lectern.
  for (const [tier, r] of [[0, rInner], [1, (rInner + rOuter) * 0.52], [2, rOuter * 0.94]] as const) {
    const steps = 9 + tier * 2;
    for (let i = 0; i <= steps; i++) {
      const a = -Math.PI * 0.62 + (Math.PI * 1.24 * i) / steps;
      const bx = cx + Math.cos(a) * r;
      const bz = mid + Math.sin(a) * r;
      if (!inside(bx, bz)) continue;
      const elev = FLOOR_Y + tier * 0.12;
      f1.box(bx, elev, bz, 0.56, 0.42, 0.34, L.oak, -a);
      f1.box(bx, elev + 0.42, bz, 0.6, 0.06, 0.38, L.plaster, -a);
      f1.box(bx + Math.cos(a) * 0.26, elev, bz + Math.sin(a) * 0.26, 0.34, 0.32, 0.28, L.bench, -a);
    }
  }
  // Presiding dais (Mayor & Council Clerk) and central public speaker's lectern.
  if (inside(daisX, mid)) {
    f1.box(daisX, FLOOR_Y, mid, 1.35, 0.24, Math.min(3.4, spanZ * 0.48), L.oak);
    f1.box(daisX + 0.18, FLOOR_Y + 0.24, mid, 0.72, 0.52, Math.min(2.8, spanZ * 0.4), L.oak);
    f1.box(daisX + 0.18, FLOOR_Y + 0.76, mid, 0.78, 0.07, Math.min(2.88, spanZ * 0.42), L.marble);
  }
  const lecternX = cx - rOuter * 0.16;
  if (inside(lecternX, mid)) {
    f1.box(lecternX, FLOOR_Y, mid, 0.46, 0.76, 0.52, L.oak);
    f1.box(lecternX, FLOOR_Y + 0.76, mid, 0.54, 0.07, 0.6, L.gold);
  }
  // Acoustic timber wall ribs along the council chamber edges.
  for (let x = x0 + 1.0; x < x1 - 0.8; x += 1.4) {
    for (const z of [z0 + 0.14, z1 - 0.14]) {
      if (inside(x, z)) f1.box(x, FLOOR_Y, z, 0.22, 2.2, 0.14, L.oak);
    }
  }

  // Floor 2: Upper press gallery & committee overlooking balustrade.
  const f2 = citySolids();
  for (let x = x0 + 1.4; x < x1 - 1.4; x += 2.6) {
    if (inside(x, mid)) {
      f2.box(x, FLOOR_Y, mid, 1.6, 0.44, 0.65, L.oak);
      f2.box(x, FLOOR_Y + 0.44, mid, 1.68, 0.06, 0.7, L.plaster);
    }
  }

  return [
    { faces: f0.faces, labels: [{ name: "Amstelfoyer", at: [cx, 0.6, mid] }] },
    {
      faces: f1.faces,
      labels: [
        { name: "Raadzaal (Council Chamber)", at: [cx, 0.9, mid + rOuter * 0.6] },
        { name: "Public Lectern", at: [lecternX, 1.1, mid] },
      ],
    },
    { faces: f2.faces, labels: [{ name: "Press & Committee Gallery", at: [cx, 0.7, mid] }] },
  ];
}

const STOPERA_SPARE: readonly (readonly (readonly [string, string])[])[] = [
  [
    ["reception", "Burgerloket (Public Desk)"],
    ["lobby", "Amstelfoyer"],
    ["meeting", "Hearing Registration"],
    ["cafe", "Foyer Espresso Bar"],
    ["archive", "Public Dossier Desk"],
  ],
  [
    ["meeting", "Committee Room Amstel"],
    ["meeting", "Committee Room Waterlooplein"],
    ["office", "Council Secretariat"],
    ["meeting", "Heritage & Canals Panel"],
    ["meeting", "Bridges & Transit Panel"],
  ],
  [
    ["meeting", "Press Briefing Room"],
    ["archive", "Municipal Archive"],
    ["office", "Clerk's Chambers"],
    ["breakroom", "Amstel Terrace Lounge"],
  ],
];

const cycle = (names: readonly (readonly [string, string])[]) => (_floor: number, slot: number): StreetRoom =>
  room(...names[slot % names.length]!);

const PANEL_NAMES = [
  "Committee Room Amstel",
  "Committee Room Waterlooplein",
  "Committee Room Blauwbrug",
  "Committee Room Zwanenburgwal",
  "Council Secretariat",
  "Heritage & Canals Panel",
  "Bridges & Transit Panel",
  "Municipal Clerks",
];

function placeOwnRooms(own: readonly (readonly StreetRoom[])[]): { ground: StreetRoom[]; council: StreetRoom[]; upper: StreetRoom[] } {
  const populated = own.flat().filter((r) => r.people.length > 0);
  const named = populated.map((r, i) => ({
    ...r,
    type: r.type === "office" ? "meeting" : r.type,
    name: PANEL_NAMES[i % PANEL_NAMES.length]!,
  }));
  const mid = Math.ceil(named.length * 0.55);
  return {
    ground: [room("lobby", "Amstelfoyer", 2), room("reception", "Public Hearing Reception"), room("cafe", "Foyer Cafe")],
    council: [room("council", "Raadzaal (Council Chamber)", 3), ...named.slice(0, mid)],
    upper: [room("meeting", "Press Gallery", 2), room("archive", "Municipal Archive"), ...named.slice(mid)],
  };
}

export const STOPERA: MapLandmark = {
  top: STOPERA_TOP,
  noRoofName: true,
  draw: drawStopera,
  plan(_map, b, own) {
    const { u, lo, hi } = orientedBox(b.rings[0] ?? []);
    const axis: Point2 = u;
    const width = Math.max(4, hi[1] - lo[1]);
    const { ground, council, upper } = placeOwnRooms(own);
    return {
      floors: [ground, council, upper],
      spare: (floor, slot) => cycle(STOPERA_SPARE[Math.min(floor, 2)]!)(floor, slot),
      storeys: 3,
      eave: metres(18),
      axis,
      hall: { width: Math.min(11, width * 0.28), through: b.centre },
      finish: L.finish,
      what: "Stopera: Amsterdam City Hall and Dutch National Opera on the Amstel",
      fixtures: stoperaFixtures,
    };
  },
};
