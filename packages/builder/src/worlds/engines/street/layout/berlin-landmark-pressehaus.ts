// Haus des Berliner Verlags / Pressehaus am Alexanderplatz (Karl-Ernst Swora, 1970-1973,
// heritage restoration by gmp Architekten): 17-storey Socialist Modernist high-rise newspaper slab
// articulated by projecting white anodized aluminum vertical brise-soleil fins over a dark blue-grey
// curtain wall, glazed southwest stairwell hinge tower, and cantilevered 2-storey Pressecafe pavilion
// wrapped in Willi Neubert's colorful enamel-tile frieze ("Die Presse als Organisator").
// Inside: Pressecafe & print staging bay on floor 0, open-plan Redaktionssaal (Central Newsroom) with
// horseshoe editor's desk and breaking-news wire board on floor 1, layout studio & Pressearchiv above.
import { citySolids, illuminated, type CitySolids } from "../../../shared/layout/city-solids.ts";
import { inFootprint, orientedBox } from "../../../shared/layout/footprint-geometry.ts";
import type { FloorFixtures, PlaceFrame } from "../../../shared/layout/place-frame.ts";
import { band, cap, edgesOf, onEdge, opening, pilaster, walls } from "./amsterdam-landmark-kit.ts";
import type { MapLandmark } from "./city-landmark-types.ts";
import type { CityMap, MapBuilding } from "./city-map-data.ts";
import { CITY_UNIT } from "./city-map-format.ts";
import { room } from "./city-map-rooms.ts";
import { BERLIN_PALETTE as P, PRESSEHAUS_FINISH } from "./skin-berlin-landmarks.ts";
import type { Point2 } from "./street-path-types.ts";
import type { StreetRoom } from "./street-scene.ts";

const metres = (m: number): number => m / CITY_UNIT;
const FLOOR_Y = 0.136;

export const PRESSEHAUS_TOP = metres(55);
const SLAB_TOP = metres(52.2);
const CROWN_TOP = metres(54.0);
const CAFE_H = metres(7.8);

const ALUMINUM = "#eaedf0";
const ALUMINUM_SHADE = "#cfd5dc";
const CURTAIN_GLASS = "#2a3c4a";
const MURAL_TILES = ["#c24234", "#d9a238", "#2d608e", "#e5dfd0", "#4b7b5c", "#b85c38"];

// Finds the overlapping New Podium / Pressecafe neighbor beside Pressehaus to avoid Z-fighting.
function podiumNeighbor(map: CityMap, b: MapBuilding): MapBuilding | undefined {
  return map.buildings.find(
    (other) =>
      other.index !== b.index &&
      !other.hidden &&
      other.partOf === undefined &&
      other.name === "New Podium" &&
      Math.hypot(other.centre[0] - b.centre[0], other.centre[1] - b.centre[1]) < 20,
  );
}

// Draws the 2-storey cantilevered Pressecafe pavilion on the Karl-Liebknecht-Strasse plaza frontage,
// complete with floor-to-ceiling ground glazing and Willi Neubert's colorful enamel-tile frieze.
function drawPressecafe(m: CitySolids, b: MapBuilding): void {
  const outer = b.rings[0] ?? [];
  const { u, v, lo, hi } = orientedBox(outer);
  // Project a clean low cantilevered pavilion along the southwest front (facing Alexanderplatz / street).
  const midU = (lo[0] + hi[0]) / 2;
  const halfU = Math.min(10.5, (hi[0] - lo[0]) * 0.28);
  const frontV = lo[1];
  const depthV = 4.6;
  const pt = (su: number, sv: number): Point2 => [u[0] * su + v[0] * sv, u[1] * su + v[1] * sv];
  const baseRing: Point2[] = [
    pt(midU - halfU, frontV - depthV),
    pt(midU + halfU, frontV - depthV),
    pt(midU + halfU, frontV + 0.3),
    pt(midU - halfU, frontV + 0.3),
  ];
  const friezeY = metres(4.3);
  // Recessed transparent ground-floor cafe glazing under the cantilevered upper frieze box.
  const groundRing: Point2[] = [
    pt(midU - halfU + 0.45, frontV - depthV + 0.45),
    pt(midU + halfU - 0.45, frontV - depthV + 0.45),
    pt(midU + halfU - 0.45, frontV + 0.3),
    pt(midU - halfU + 0.45, frontV + 0.3),
  ];
  walls(m, groundRing, 0, friezeY, illuminated(CURTAIN_GLASS, true));
  for (const e of edgesOf(groundRing, 0.8)) {
    const cols = Math.max(2, Math.round(e.length / 2.2));
    for (let i = 0; i <= cols; i++) {
      pilaster(m, e, (e.length * i) / cols, 0, friezeY, 0.14, 0.08, P.steelDark);
    }
  }
  // Upper cantilevered box carrying Willi Neubert's colorful mosaic frieze ("Die Presse als Organisator").
  walls(m, baseRing, friezeY, CAFE_H, ALUMINUM_SHADE);
  cap(m, baseRing, CAFE_H, P.zinc, 0.9);
  for (const e of edgesOf(baseRing, 0.8)) {
    band(m, e, friezeY, 0.16, 0.08, ALUMINUM);
    band(m, e, CAFE_H - 0.18, 0.18, 0.08, ALUMINUM);
    const tiles = Math.max(3, Math.round(e.length / 1.15));
    const yaw = Math.atan2(e.u[1], e.u[0]);
    for (let i = 0; i < tiles; i++) {
      const [tx, tz] = onEdge(e, ((i + 0.5) * e.length) / tiles, 0.06);
      const tileW = (e.length / tiles) * 0.92;
      const color = MURAL_TILES[(i * 5 + Math.round(e.length)) % MURAL_TILES.length]!;
      m.box(tx, friezeY + 0.24, tz, tileW, CAFE_H - friezeY - 0.48, 0.07, color, yaw);
    }
  }
}

export function drawPressehaus(m: CitySolids, _map: CityMap, b: MapBuilding): number {
  const outer = b.rings[0] ?? [];
  if (outer.length < 3) return b.top;

  // 1. Main 17-storey Socialist Modernist slab: glazed dark curtain wall behind crisp white aluminum grid.
  const podiumY = metres(4.5);
  walls(m, outer, 0, podiumY, P.concrete);
  walls(m, outer, podiumY, SLAB_TOP, CURTAIN_GLASS);
  cap(m, outer, SLAB_TOP, P.zinc, 0.9);

  // Articulated vertical white anodized aluminum brise-soleil fins and horizontal floor spandrels.
  const storeys = 15;
  const stepY = (SLAB_TOP - podiumY) / storeys;
  for (const e of edgesOf(outer, 0.7)) {
    band(m, e, podiumY - 0.14, 0.22, 0.14, ALUMINUM);
    band(m, e, SLAB_TOP - 0.22, 0.28, 0.18, ALUMINUM);
    const bays = Math.max(1, Math.round(e.length / 1.45));
    // Projecting vertical white aluminum brise-soleil fins every bay (the signature facade texture).
    for (let i = 0; i <= bays; i++) {
      const at = (i * e.length) / bays;
      pilaster(m, e, at, podiumY, SLAB_TOP - podiumY, 0.12, 0.22, ALUMINUM);
    }
    // Horizontal aluminum spandrel bands and illuminated newsroom window strips.
    for (let s = 0; s < storeys; s++) {
      const sy = podiumY + s * stepY;
      band(m, e, sy, 0.2, 0.1, ALUMINUM_SHADE);
      if (e.length > 4 && (s === 2 || s === 6 || s === 10 || s === 13)) {
        const litBays = Math.max(1, Math.min(bays, 6));
        for (let k = 0; k < litBays; k++) {
          const at = ((k + 0.5) * e.length) / litBays;
          opening(m, e, {
            at,
            y: sy + 0.24,
            width: Math.min(1.6, (e.length / litBays) * 0.65),
            height: stepY - 0.34,
            head: "flat",
            glass: illuminated(CURTAIN_GLASS, (k + s) % 2 === 0),
            frame: ALUMINUM_SHADE,
          });
        }
      }
    }
    // Ground-floor dark glass colonnade entrances.
    if (e.length > 3) {
      const doors = Math.max(1, Math.round(e.length / 3.8));
      for (let i = 0; i < doors; i++) {
        opening(m, e, {
          at: ((i + 0.5) * e.length) / doors,
          y: 0.14,
          width: Math.min(2.4, (e.length / doors) * 0.68),
          height: podiumY - 0.45,
          head: "flat",
          glass: illuminated(CURTAIN_GLASS, i % 2 === 0),
          frame: P.steelDark,
          mullions: 1,
        });
      }
    }
  }

  // 2. Modernist rooftop mechanical penthouse & rooftop editorial sign bar (54 m total height).
  const { u, v, lo, hi } = orientedBox(outer);
  const midU = (lo[0] + hi[0]) / 2;
  const midV = (lo[1] + hi[1]) / 2;
  const [rx, rz] = [u[0] * midU + v[0] * midV, u[1] * midU + v[1] * midV];
  const yaw = Math.atan2(u[1], u[0]);
  const spanU = (hi[0] - lo[0]) * 0.56;
  const spanV = (hi[1] - lo[1]) * 0.46;
  m.box(rx, SLAB_TOP, rz, spanU, CROWN_TOP - SLAB_TOP, spanV, ALUMINUM_SHADE, yaw);
  m.box(rx, CROWN_TOP - 0.14, rz, spanU + 0.2, 0.14, spanV + 0.2, ALUMINUM, yaw);

  // 3. Cantilevered 2-storey Pressecafe pavilion with Willi Neubert's colorful enamel frieze.
  drawPressecafe(m, b);
  return CROWN_TOP;
}

// Inside Haus des Berliner Verlags: Pressecafe on floor 0, open-plan Redaktionssaal (Central Newsroom)
// with horseshoe editor's desk and illuminated wire ticker on floor 1, layout light tables & archive on floor 2.
function pressehausFixtures(frame: PlaceFrame): FloorFixtures[] {
  const { layout } = frame;
  const [z0, z1] = layout.hall;
  const mid = (z0 + z1) / 2;
  const [x0, x1] = layout.hallRun;
  const cx = (x0 + x1) / 2;
  const spanX = Math.max(2, x1 - x0);
  const inside = (x: number, z: number): boolean => inFootprint([x, z], frame.rings);

  // Floor 0: Pressecafe terrazzo tiles, round cafe tables & colorful Willi Neubert lobby mural strip.
  const f0 = citySolids();
  for (let x = x0 + 0.6; x < x1 - 0.6; x += 2.6) {
    if (inside(x, mid)) {
      f0.box(x, FLOOR_Y, mid, 0.24, 0.46, 0.24, P.steelDark);
      f0.oval(x, FLOOR_Y + 0.48, mid, 0.68, 0.68, P.marble, 12);
    }
  }
  // Miniature Willi Neubert mural band along one lobby wall.
  for (let i = 0; i < 6; i++) {
    const mx = cx - 2.5 + i * 1.0;
    const mz = z0 + 0.14;
    if (inside(mx, mz)) {
      f0.box(mx, FLOOR_Y + 0.45, mz, 0.88, 0.72, 0.08, MURAL_TILES[i % MURAL_TILES.length]!);
    }
  }

  // Floor 1: Redaktionssaal (Main Newsroom) - central editor's horseshoe desk, wire ticker & reporter pods.
  const f1 = citySolids();
  if (inside(cx, mid)) {
    const deskLen = Math.min(4.2, spanX * 0.28);
    f1.box(cx, FLOOR_Y, mid, deskLen, 0.48, 1.15, P.oak);
    f1.box(cx, FLOOR_Y + 0.48, mid, deskLen + 0.1, 0.06, 1.22, P.marble);
    // Glowing editorial wire ticker screen facing the reporter pods.
    f1.box(cx, FLOOR_Y + 0.54, mid - 0.36, deskLen * 0.78, 0.44, 0.08, P.steelDark);
    f1.box(cx, FLOOR_Y + 0.58, mid - 0.31, deskLen * 0.72, 0.32, 0.03, illuminated("#6aa8c8", true));
  }
  for (const side of [-1, 1]) {
    const px = cx + side * Math.min(4.8, spanX * 0.24);
    if (inside(px, mid)) {
      f1.box(px, FLOOR_Y, mid, 2.1, 0.46, 1.0, P.steel);
      f1.box(px, FLOOR_Y + 0.46, mid, 2.16, 0.06, 1.06, "#ebe8df");
      f1.box(px - 0.55, FLOOR_Y + 0.52, mid, 0.42, 0.28, 0.08, P.steelDark);
      f1.box(px + 0.55, FLOOR_Y + 0.52, mid, 0.42, 0.28, 0.08, P.steelDark);
    }
  }

  // Floor 2: Layout & Typesetting light tables and Pressearchiv metal filing cabinets.
  const f2 = citySolids();
  for (let x = x0 + 1.8; x < x1 - 1.8; x += 3.2) {
    if (inside(x, mid)) {
      f2.box(x, FLOOR_Y, mid, 1.7, 0.5, 0.95, P.steelDark);
      f2.box(x, FLOOR_Y + 0.5, mid, 1.56, 0.05, 0.82, illuminated("#e9f0f4", true));
    }
  }

  return [
    { faces: f0.faces, labels: [{ name: "Pressecafe", at: [cx, 0.7, mid] }] },
    { faces: f1.faces, labels: [{ name: "Redaktionssaal (Newsroom)", at: [cx, 0.8, mid] }] },
    { faces: f2.faces, labels: [{ name: "Satz & Umbruch (Layout)", at: [cx, 0.8, mid] }] },
  ];
}

const PRESSEHAUS_SPARE: readonly (readonly (readonly [string, string])[])[] = [
  [["cafe", "Pressecafe"], ["reception", "Press Reception"], ["ops", "Print Staging Bay"], ["office", "Wire Dispatch"]],
  [["office", "Redaktion (Newsroom)"], ["meeting", "Konferenzraum"], ["office", "Schlussredaktion (Copy Desk)"], ["office", "Reporter Beat Desk"]],
  [["ops", "Satz & Umbruch (Layout)"], ["archive", "Pressearchiv (Morgue)"], ["meeting", "Fact-Check Desk"], ["breakroom", "Late-Edition Lounge"]],
];

const cycle = (names: readonly (readonly [string, string])[]) => (_floor: number, slot: number): StreetRoom =>
  room(...names[slot % names.length]!);

const DESK_NAMES = [
  "Editorial Desk (Redaktion)",
  "Reporting Pool (Beats)",
  "Review & Fact-Check Desk",
  "Layout & Staging Desk",
];

export const PRESSEHAUS: MapLandmark = {
  top: PRESSEHAUS_TOP,
  noRoofName: true,
  draw: drawPressehaus,
  skip(map, b) {
    const podium = podiumNeighbor(map, b);
    return podium ? [podium.index, ...(podium.parts ?? [])] : [];
  },
  plan(_map, b, own) {
    const { u, lo, hi } = orientedBox(b.rings[0] ?? []);
    const width = Math.max(3, hi[1] - lo[1]);
    const populated = own
      .flat()
      .filter((r) => r.people.length > 0)
      .map((r, i) => ({ ...r, name: DESK_NAMES[i % DESK_NAMES.length]! }));
    const mainStaff = populated.length ? populated : [room("office", "Redaktion (Newsroom)", 2)];
    return {
      floors: [
        [room("cafe", "Pressecafe", 2), room("reception", "Press Reception"), room("ops", "Print Staging Bay")],
        [...mainStaff, room("meeting", "Konferenzraum (Editorial Conference)", 2)],
        [room("ops", "Satz & Umbruch (Layout Studio)"), room("archive", "Pressearchiv (Morgue)"), room("breakroom", "Late-Edition Lounge")],
      ],
      spare: (floor, slot) => cycle(PRESSEHAUS_SPARE[Math.min(floor, 2)]!)(floor, slot),
      storeys: 3,
      eave: metres(14),
      axis: u,
      hall: { width: Math.min(4.6, width * 0.42), through: b.centre },
      finish: PRESSEHAUS_FINISH,
      what: "Haus des Berliner Verlags (Pressehaus am Alexanderplatz, 1973)",
      fixtures: pressehausFixtures,
    };
  },
};
