// Centre Georges Pompidou (Renzo Piano & Richard Rogers, 1977): inside-out high-tech exoskeleton over a
// 168 m x 66 m footprint up to 42 m, with glazed curtain wall core, stark white structural steel frame and
// diagonal cross-bracing on all four facades, colour-coded exposed service ducts (blue HVAC, green water,
// yellow electrical) along Rue Beaubourg and the roof, and the red diagonal caterpillar escalator on the Piazza.
import { citySolids, illuminated, type CitySolids, type Material } from "../../../shared/layout/city-solids.ts";
import { inFootprint, orientedBox } from "../../../shared/layout/footprint-geometry.ts";
import type { FloorFixtures, PlaceFrame } from "../../../shared/layout/place-frame.ts";
import { band, cap, edgesOf, lathe, onEdge, walls } from "./amsterdam-landmark-kit.ts";
import type { MapLandmark } from "./city-landmark-types.ts";
import type { CityMap, MapBuilding } from "./city-map-data.ts";
import { CITY_UNIT } from "./city-map-format.ts";
import { room } from "./city-map-rooms.ts";
import { POMPIDOU_LOOK as LOOK } from "./skin-paris-landmarks.ts";
import type { Point2, Point3 } from "./street-path-types.ts";
import type { StreetRoom } from "./street-scene.ts";

const metres = (m: number): number => m / CITY_UNIT;
const TOP = metres(42), FLOOR_Y = 0.136;
const WHITE = "#eceef0", CORE = "#3a4854", BLUE = "#1d64a8", GREEN = "#2f8a4e", YELLOW = "#e0b422", RED = "#c92b28";

interface Frame2 {
  u: Point2;
  v: Point2;
  lo: Point2;
  hi: Point2;
  centre: Point2;
  at: (su: number, sv: number, y: number) => Point3;
}

// Builds an oriented frame with +u pointing south and +v pointing west (Piazza side).
function pompidouFrame(ring: readonly Point2[]): Frame2 {
  const ob = orientedBox(ring);
  const u: Point2 = ob.u[1] >= 0 ? ob.u : [-ob.u[0], -ob.u[1]];
  const vRaw: Point2 = [-u[1], u[0]];
  const v: Point2 = vRaw[0] <= 0 ? vRaw : [-vRaw[0], -vRaw[1]];
  const lo: Point2 = [Infinity, Infinity], hi: Point2 = [-Infinity, -Infinity];
  for (const [x, z] of ring) {
    const a = x * u[0] + z * u[1], b = x * v[0] + z * v[1];
    lo[0] = Math.min(lo[0], a);
    hi[0] = Math.max(hi[0], a);
    lo[1] = Math.min(lo[1], b);
    hi[1] = Math.max(hi[1], b);
  }
  const mu = (lo[0] + hi[0]) / 2, mv = (lo[1] + hi[1]) / 2;
  const centre: Point2 = [u[0] * mu + v[0] * mv, u[1] * mu + v[1] * mv];
  const at = (su: number, sv: number, y: number): Point3 => [u[0] * su + v[0] * sv, y, u[1] * su + v[1] * sv];
  return { u, v, lo, hi, centre, at };
}

// Draws a slender 3D structural strut between two 3D points.
function strut(m: CitySolids, a: Point3, b: Point3, half: number, color: Material): void {
  const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2], len = Math.hypot(dx, dy, dz);
  if (len < 1e-4) return;
  const horiz = Math.hypot(dx, dz) || 1;
  const rx = (-dz / horiz) * half, rz = (dx / horiz) * half;
  const p = (pt: Point3, ox: number, oy: number, oz: number): Point3 => [pt[0] + ox, pt[1] + oy, pt[2] + oz];
  m.face([p(a, rx, half, rz), p(b, rx, half, rz), p(b, -rx, half, -rz), p(a, -rx, half, -rz)], color, 0.95);
  m.face([p(a, rx, -half, rz), p(b, rx, -half, rz), p(b, rx, half, rz), p(a, rx, half, rz)], color, 0.85);
  m.face([p(a, -rx, -half, -rz), p(a, -rx, half, -rz), p(b, -rx, half, -rz), p(b, -rx, -half, -rz)], color, 0.78);
}

// Draws the white steel exoskeleton (columns, floor trusses, and diagonal X-bracing) along all major facade edges.
function drawExoskeleton(m: CitySolids, outer: readonly Point2[]): void {
  const levels = [0.2, metres(7), metres(14), metres(21), metres(28), metres(35), TOP];
  for (const e of edgesOf(outer, 2.0)) {
    const bays = Math.max(1, Math.round(e.length / 5.3));
    const node = (i: number, out: number, y: number): Point3 => {
      const [px, pz] = onEdge(e, (e.length * i) / bays, out);
      return [px, y, pz];
    };
    for (let i = 0; i <= bays; i++) {
      const [cx, cz] = onEdge(e, (e.length * i) / bays, -0.05);
      m.box(cx, 0, cz, 0.18, TOP + 0.4, 0.18, WHITE);
      for (const y of levels.slice(1)) strut(m, node(i, -0.05, y), node(i, -0.58, y), 0.08, WHITE);
    }
    for (const y of levels) strut(m, node(0, -0.05, y), node(bays, -0.05, y), 0.11, WHITE);
    for (let i = 0; i < bays; i++) {
      for (let l = 0; l + 1 < levels.length; l++) {
        if ((i + l) % 2 === 1) continue;
        const ya = levels[l]!, yb = levels[l + 1]!;
        strut(m, node(i, -0.05, ya), node(i + 1, -0.05, yb), 0.06, WHITE);
        strut(m, node(i + 1, -0.05, ya), node(i, -0.05, yb), 0.06, WHITE);
      }
    }
  }
}

// Draws colour-coded exposed service ducts along the east Rue Beaubourg facade and across the roof.
function drawServiceDucts(m: CitySolids, f: Frame2): void {
  const { lo, hi, at } = f, east = lo[1] + 0.35, yaw = Math.atan2(f.u[1], f.u[0]);
  const spanU = hi[0] - lo[0];

  // Vertical blue HVAC, green water, yellow electrical, and red circulation risers on the east facade.
  const risers: readonly [frac: number, color: string, width: number][] = [
    [0.12, BLUE, 0.36],
    [0.2, GREEN, 0.22],
    [0.27, YELLOW, 0.18],
    [0.35, BLUE, 0.36],
    [0.44, RED, 0.28],
    [0.52, GREEN, 0.22],
    [0.6, BLUE, 0.36],
    [0.69, YELLOW, 0.18],
    [0.77, BLUE, 0.36],
    [0.86, GREEN, 0.22],
  ];
  for (const [frac, color, width] of risers) {
    const [rx, , rz] = at(lo[0] + spanU * frac, east, 0);
    m.box(rx, 0.4, rz, width, TOP + 0.5, width, color, yaw);
  }
  // Horizontal manifold ducts along the east facade.
  for (const [y, color, h] of [[metres(16), GREEN, 0.3], [metres(24), YELLOW, 0.26], [metres(36), BLUE, 0.52]] as const) {
    const [mx, , mz] = at((lo[0] + hi[0]) / 2, east - 0.12, 0);
    m.box(mx, y, mz, spanU - 2, h, 0.32, color, yaw);
  }

  // Rooftop mechanical plant: blue HVAC tunnels & exhausts, green/yellow manifolds, red lift blocks.
  const midV = (lo[1] + hi[1]) / 2;
  for (const offset of [-3.5, 1.5]) {
    const [bx, , bz] = at((lo[0] + hi[0]) / 2, midV + offset, 0);
    m.box(bx, TOP, bz, spanU * 0.72, 0.72, 0.85, BLUE, yaw);
  }
  for (let k = 0; k < 5; k++) {
    const su = lo[0] + spanU * (0.16 + k * 0.17);
    const [fx, , fz] = at(su, east + 2.2, 0);
    lathe(m, fx, fz, [[0.45, TOP], [0.45, TOP + 1.15], [0.55, TOP + 1.38], [0.25, TOP + 1.38]], 8, BLUE);
  }
  for (const [suFrac, svOff, color, w, h] of [
    [0.25, -4, RED, 4.2, 1.25],
    [0.72, 3, RED, 4.2, 1.25],
    [0.48, -1.5, GREEN, spanU * 0.58, 0.45],
    [0.5, 4.5, YELLOW, spanU * 0.5, 0.38],
  ] as const) {
    const [px, , pz] = at(lo[0] + spanU * suFrac, midV + svOff, 0);
    m.box(px, TOP, pz, w, h, 0.7, color, yaw);
  }
}

// Draws the iconic red diagonal glazed caterpillar escalator tube climbing the west Piazza facade.
function drawCaterpillar(m: CitySolids, f: Frame2): void {
  const { lo, hi, at } = f, west = hi[1] - 0.65, yaw = Math.atan2(f.u[1], f.u[0]);
  const uBot = hi[0] - 9, uTop = lo[0] + 14, yBot = 0.8, yTop = TOP - 1.0;

  // Red structural spine under the tube and glowing glazed passenger tunnel above it.
  strut(m, at(uBot, west, yBot - 0.35), at(uTop, west, yTop - 0.35), 0.22, RED);
  strut(m, at(uBot, west, yBot + 0.15), at(uTop, west, yTop + 0.15), 0.42, LOOK.glass);
  strut(m, at(uBot, west + 0.15, yBot + 0.15), at(uTop, west + 0.15, yTop + 0.15), 0.12, illuminated(LOOK.lamp));

  // Intermediate horizontal red landing pods connecting back to the curtain wall at each gallery level.
  for (let i = 1; i <= 5; i++) {
    const t = i / 6, su = uBot + (uTop - uBot) * t, y = yBot + (yTop - yBot) * t;
    const [px, , pz] = at(su, west - 0.3, 0);
    m.box(px, y - 0.3, pz, 2.2, 0.85, 0.9, RED, yaw);
    m.box(px, y - 0.15, pz, 1.8, 0.55, 1.0, illuminated(LOOK.lamp), yaw);
  }
}

function drawPompidou(m: CitySolids, _map: CityMap, b: MapBuilding): number {
  const outer = b.rings[0] ?? [], f = pompidouFrame(outer);
  const coreRing: Point2[] = outer.map(([x, z]) => {
    const du = (x - f.centre[0]) * f.u[0] + (z - f.centre[1]) * f.u[1];
    const dv = (x - f.centre[0]) * f.v[0] + (z - f.centre[1]) * f.v[1];
    const cu = du * 0.98, cv = dv * 0.945;
    return [f.centre[0] + f.u[0] * cu + f.v[0] * cv, f.centre[1] + f.u[1] * cu + f.v[1] * cv];
  });

  // Glazed curtain wall core with illuminated horizontal gallery bands.
  walls(m, coreRing, 0, TOP, CORE);
  cap(m, coreRing, TOP, LOOK.slate);
  for (const e of edgesOf(coreRing, 1.5)) {
    for (let floor = 0; floor < 6; floor++) {
      const y = metres(1.2 + floor * 7);
      band(m, e, y, metres(2.6), 0.05, illuminated("#6e879c", floor % 2 === 0));
    }
  }

  drawExoskeleton(m, outer);
  drawServiceDucts(m, f);
  drawCaterpillar(m, f);
  return TOP + 1.4;
}

const cycle = (names: readonly (readonly [string, string])[]) => (_floor: number, slot: number): StreetRoom =>
  room(...names[slot % names.length]!);

const renamed = (rooms: readonly (readonly StreetRoom[])[], names: Readonly<Record<string, string>>): StreetRoom[] =>
  rooms.flat().map((r) => (names[r.type ?? ""] ? { ...r, name: names[r.type ?? ""]! } : r));

const POMPIDOU_SPARE: readonly (readonly (readonly [string, string])[])[] = [
  [
    ["reception", "Forum"], ["shop-floor", "Librairie Flammarion"], ["cinema", "Grande Salle"],
    ["cinema", "Cinéma 1"], ["cinema", "Cinéma 2"], ["meeting", "Galerie Sud"],
    ["meeting", "Atelier des Enfants"], ["reception", "Billetterie"], ["shop-floor", "Boutique Design"],
    ["meeting", "Mezzanine"], ["reception", "Foyer"], ["storage", "Vestiaire"],
  ],
  [
    ["meeting", "BPI Salle de Lecture"], ["archive", "BPI Rayonnages"], ["spare-office", "BPI Postes d'Étude"],
    ["meeting", "BPI Langues"], ["archive", "BPI Philosophie"], ["meeting", "BPI Histoire"],
  ],
  [
    ["meeting", "BPI Sciences & Arts"], ["archive", "BPI Périodiques"], ["spare-office", "BPI Médiathèque"],
    ["meeting", "BPI Musique"], ["archive", "BPI Presse"], ["meeting", "BPI Cinéma"],
  ],
  [
    ["council", "Musée d'Art Moderne"], ["meeting", "Galerie Contemporaine"], ["reception", "Terrasse Panorama"],
    ["meeting", "Salle Cubisme"], ["meeting", "Salle Surréalisme"], ["meeting", "Galerie Photographie"],
  ],
];

function pompidouFixtures(frame: PlaceFrame): FloorFixtures[] {
  const { layout } = frame, [z0, z1] = layout.hall, mid = (z0 + z1) / 2, [x0, x1] = layout.hallRun;
  const inside = (x: number, z: number): boolean => inFootprint([x, z], frame.rings);
  const centre = (x0 + x1) / 2;

  // Floor 0: Forum reception desk & bookshop display tables.
  const f0 = citySolids();
  if (inside(centre, mid)) {
    f0.box(centre, FLOOR_Y, mid, 3.2, 0.72, 1.1, LOOK.stone);
    f0.box(centre, FLOOR_Y + 0.72, mid, 3.3, 0.08, 1.2, RED);
  }
  for (let x = x0 + 5; x < x1 - 5; x += 7) {
    if (Math.abs(x - centre) > 3 && inside(x, mid)) f0.box(x, FLOOR_Y, mid, 2.2, 0.56, 1.0, LOOK.oak);
  }

  // Floors 1-2: BPI public reference library reading tables and coloured bookshelf banks.
  const libFloor = (idx: number): FloorFixtures => {
    const m = citySolids();
    for (let x = x0 + 3; x < x1 - 3; x += 4.5) {
      if (inside(x, mid)) {
        m.box(x, FLOOR_Y, mid, 2.8, 0.54, 1.0, LOOK.oak);
        m.box(x, FLOOR_Y + 0.54, mid, 0.25, 0.22, 0.25, illuminated(LOOK.lamp));
      }
      for (const side of [-1, 1]) {
        const sz = mid + side * 1.8;
        if (inside(x, sz)) {
          m.box(x, FLOOR_Y, sz, 2.4, 1.4, 0.42, LOOK.inlay);
          m.box(x, FLOOR_Y + 0.5, sz, 2.2, 0.7, 0.44, LOOK.paint[(Math.abs(Math.round(x)) + idx) % LOOK.paint.length]!);
        }
      }
    }
    return { faces: m.faces, labels: [{ name: idx === 1 ? "BPI Bibliothèque (Niveau 1)" : "BPI Bibliothèque (Niveau 2)", at: [centre, 0.8, mid] }] };
  };

  // Floor 3: Musee National d'Art Moderne modular white partitions and sculpture pedestals.
  const f3 = citySolids();
  for (let x = x0 + 4, k = 0; x < x1 - 4; x += 6, k++) {
    const pz = mid + (k % 2 ? 1.4 : -1.4);
    if (inside(x, pz)) f3.box(x, FLOOR_Y, pz, 0.16, 2.2, 2.0, LOOK.trim);
    if (inside(x, mid)) {
      f3.box(x, FLOOR_Y, mid, 0.9, 0.7, 0.9, LOOK.stone);
      lathe(f3, x, mid, [[0.25, FLOOR_Y + 0.7], [0.32, FLOOR_Y + 1.15], [0.15, FLOOR_Y + 1.55], [0.02, FLOOR_Y + 1.7]], 6, LOOK.paint[k % LOOK.paint.length]!);
    }
  }

  return [
    { faces: f0.faces, labels: [{ name: "Forum", at: [centre, 0.8, mid] }] },
    libFloor(1),
    libFloor(2),
    { faces: f3.faces, labels: [{ name: "Musée National d'Art Moderne", at: [centre, 0.8, mid] }] },
  ];
}

export const CENTRE_POMPIDOU: MapLandmark = {
  draw: drawPompidou,
  top: 46 / CITY_UNIT,
  plan(_map, b, own) {
    const f = pompidouFrame(b.rings[0] ?? []);
    const f0 = [
      room("reception", "Forum", 4),
      room("shop-floor", "Librairie Flammarion", 3),
      room("cinema", "Cinéma", 2),
      ...renamed(own, { office: "Administration", "spare-office": "Accueil", meeting: "Atelier", reception: "Forum" }),
    ];
    return {
      floors: [
        f0,
        [room("meeting", "BPI Salle de Lecture", 4), room("archive", "BPI Rayonnages", 3), room("spare-office", "BPI Étude", 2)],
        [room("meeting", "BPI Sciences", 4), room("archive", "BPI Périodiques", 3), room("spare-office", "BPI Médias", 2)],
        [room("council", "Musée National d'Art Moderne", 5), room("meeting", "Galerie d'Art Moderne", 4), room("reception", "Terrasse Panorama", 2)],
      ],
      spare: (floor, slot) => cycle(POMPIDOU_SPARE[Math.min(floor, 3)]!)(floor, slot),
      storeys: 4,
      eave: 40 / CITY_UNIT,
      axis: f.u,
      hall: { width: 5, through: f.centre },
      finish: LOOK.finish,
      what: "High-tech cultural centre with inside-out exoskeleton, BPI library, and modern art museum",
      fixtures: pompidouFixtures,
    };
  },
};
