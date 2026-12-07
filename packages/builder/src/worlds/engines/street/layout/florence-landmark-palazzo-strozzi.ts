// Palazzo Strozzi, Florence (Benedetto da Maiano, Giuliano da Sangallo & Simone del Pollaiolo "il Cronaca",
// 1489-1538): free-standing High Renaissance cubic palazzo in graduated warm pietra forte rustication
// (heavy bossed ground floor with panca di via stone street bench, smoother upper ashlar), rhythmic arched
// bifore mullioned windows, wrought-iron corner fanali lanterns, Cronaca's monumental projecting cornicione,
// and terracotta hipped roof around an open pietra serena arcaded Cortile courtyard.
// Inside: pietra serena Cortile & prototyping workshop on floor 0, Piano Nobile studios (Development Studio,
// Design Research Atelier, Critique Gallery) arranged around the courtyard on floor 1, library & archive above.
import { citySolids, illuminated, type CitySolids } from "../../../shared/layout/city-solids.ts";
import { inFootprint, keyhole, orientedBox } from "../../../shared/layout/footprint-geometry.ts";
import type { FloorFixtures, PlaceFrame } from "../../../shared/layout/place-frame.ts";
import {
  band, cap, centreOf, edgesOf, facing, lathe, onEdge, opening, pilaster, walls, type Edge,
} from "./amsterdam-landmark-kit.ts";
import type { MapLandmark } from "./city-landmark-types.ts";
import type { CityMap, MapBuilding } from "./city-map-data.ts";
import { CITY_UNIT } from "./city-map-format.ts";
import { room } from "./city-map-rooms.ts";
import { PALAZZO_STROZZI_LOOK as L } from "./skin-florence-landmarks.ts";
import type { Point2 } from "./street-path-types.ts";
import type { StreetRoom } from "./street-scene.ts";

const metres = (m: number): number => m / CITY_UNIT;
const FLOOR_Y = 0.136;

export const PALAZZO_STROZZI_TOP = metres(34.5);
const GROUND_TOP = metres(10.0);
const NOBILE_TOP = metres(19.8);
const UPPER_TOP = metres(29.0);
const CORNICE_TOP = metres(31.2);
const ROOF_PEAK = metres(33.2);

// Dresses one exterior facade of Palazzo Strozzi: panca di via bench, bossed rustication,
// centered arched portal, two tiers of arched bifore windows, wrought-iron corner lanterns,
// and Cronaca's monumental projecting cornicione cornice.
function dressStrozziFacade(m: CitySolids, e: Edge, seed: number): void {
  const yaw = Math.atan2(e.u[1], e.u[0]);
  // Continuous pietra forte street bench (panca di via) wrapping the ground plinth.
  const [bx, bz] = onEdge(e, e.length / 2, 0.14);
  m.box(bx, 0, bz, e.length, 0.28, 0.26, L.stoneDark, yaw);
  m.box(bx, 0.28, bz, e.length, 0.06, 0.3, L.trim, yaw);

  // Heavy rustication courses (bugnato forte) on ground floor, lighter courses above.
  for (let y = 0.7; y < GROUND_TOP - 0.3; y += 0.62) {
    band(m, e, y, 0.09, 0.08, L.stoneDark);
  }
  for (let y = GROUND_TOP + 0.8; y < UPPER_TOP - 0.5; y += 0.95) {
    band(m, e, y, 0.05, 0.03, L.stoneDark);
  }

  // Classical dentilled stringcourses dividing the three monumental Renaissance storeys.
  band(m, e, GROUND_TOP - 0.16, 0.22, 0.14, L.stoneDark);
  band(m, e, GROUND_TOP + 0.06, 0.12, 0.18, L.stone);
  band(m, e, NOBILE_TOP - 0.16, 0.22, 0.14, L.stoneDark);
  band(m, e, NOBILE_TOP + 0.06, 0.12, 0.18, L.stone);

  // Cronaca's monumental projecting classical cornicione (three stepped stone courses + brackets).
  band(m, e, UPPER_TOP - 0.15, 0.22, 0.16, L.stoneDark);
  band(m, e, UPPER_TOP + 0.07, 0.26, 0.3, L.stone);
  band(m, e, UPPER_TOP + 0.33, CORNICE_TOP - UPPER_TOP - 0.33, 0.52, L.stoneDark);
  const modillions = Math.max(4, Math.round(e.length / 0.85));
  for (let i = 0; i < modillions; i++) {
    pilaster(m, e, ((i + 0.5) * e.length) / modillions, UPPER_TOP - 0.15, 0.45, 0.12, 0.26, L.stoneDark);
  }

  // Rhythmic symmetrical bays: centered round-arched portal, square ground windows, arched bifore above.
  const bays = Math.max(3, Math.round(e.length / 2.6));
  const midBay = Math.floor(bays / 2);
  for (let i = 0; i < bays; i++) {
    const at = ((i + 0.5) * e.length) / bays;
    const cell = e.length / bays;
    if (i === midBay && e.length > 6) {
      opening(m, e, {
        at,
        y: 0.18,
        width: Math.min(1.65, cell * 0.64),
        height: metres(5.6),
        head: "round",
        glass: L.door,
        frame: L.stoneDark,
      });
    } else {
      opening(m, e, {
        at,
        y: metres(4.4),
        width: Math.min(0.88, cell * 0.38),
        height: metres(2.2),
        head: "flat",
        glass: illuminated(L.glass, false),
        frame: L.stoneDark,
      });
    }
    // Piano nobile and upper-floor arched bifora mullioned windows (divided by a slender colonnette).
    for (const [row, wy] of [[0, GROUND_TOP + metres(1.4)], [1, NOBILE_TOP + metres(1.3)]] as const) {
      opening(m, e, {
        at,
        y: wy,
        width: Math.min(1.18, cell * 0.48),
        height: metres(4.2),
        head: "round",
        glass: illuminated(L.glass, (i + row + seed) % 3 === 0),
        frame: L.stoneDark,
        mullions: 1,
      });
    }
  }

  // Wrought-iron corner lantern (fanale by Niccolo Grosso "il Caparra") near the start of each facade.
  if (e.length > 4) {
    const [fx, fz] = onEdge(e, 0.55, 0.32);
    m.box(fx, metres(4.0), fz, 0.12, 0.55, 0.12, L.shutter);
    m.box(fx, metres(4.55), fz, 0.24, 0.36, 0.24, illuminated(L.lamp, true));
    m.box(fx, metres(4.92), fz, 0.28, 0.1, 0.28, L.shutter);
  }
}

// Dresses the inner Renaissance Cortile with pietra serena ground arcades and upper loggia windows.
function dressCortile(m: CitySolids, holes: readonly (readonly Point2[])[]): void {
  for (const hole of holes) {
    for (const e of edgesOf(hole, 0.4)) {
      const inward: Point2 = [-e.n[0], -e.n[1]];
      const flipped: Edge = { a: e.b, b: e.a, length: e.length, u: [-e.u[0], -e.u[1]], n: inward };
      m.face(
        [
          [flipped.a[0], 0, flipped.a[1]],
          [flipped.b[0], 0, flipped.b[1]],
          [flipped.b[0], UPPER_TOP, flipped.b[1]],
          [flipped.a[0], UPPER_TOP, flipped.a[1]],
        ],
        L.plaster,
        facing(inward),
      );
      band(m, flipped, GROUND_TOP, 0.18, 0.1, L.trim);
      band(m, flipped, NOBILE_TOP, 0.16, 0.1, L.trim);
      band(m, flipped, UPPER_TOP - 0.14, 0.2, 0.12, L.trim);
      const bays = Math.max(2, Math.round(flipped.length / 1.9));
      for (let i = 0; i < bays; i++) {
        const at = ((i + 0.5) * flipped.length) / bays;
        const w = Math.min(1.2, (flipped.length / bays) * 0.62);
        // Ground-floor pietra serena Renaissance arcade arches.
        opening(m, flipped, { at, y: 0.12, width: w, height: GROUND_TOP - 1.1, head: "round", glass: "#262320", frame: L.trim });
        // Piano nobile and upper courtyard studio windows overlooking the Cortile.
        opening(m, flipped, { at, y: GROUND_TOP + 0.65, width: w * 0.72, height: 1.85, head: "round", glass: illuminated(L.glass, true), frame: L.trim, mullions: 1 });
        opening(m, flipped, { at, y: NOBILE_TOP + 0.6, width: w * 0.68, height: 1.65, head: "flat", glass: illuminated(L.glass, i % 2 === 0), frame: L.trim, mullions: 1 });
      }
    }
  }
}

export function drawPalazzoStrozzi(m: CitySolids, _map: CityMap, b: MapBuilding): number {
  const outer = b.rings[0] ?? [];
  if (outer.length < 3) return b.top;

  // Graduated rusticated stone walls: darker pietra forte base, warm golden pietra forte upper storeys.
  walls(m, outer, 0, GROUND_TOP, L.stoneDark);
  walls(m, outer, GROUND_TOP, UPPER_TOP, L.stone);
  for (const e of edgesOf(outer, 0.5)) dressStrozziFacade(m, e, b.index);

  // Inner square Renaissance Cortile facades.
  dressCortile(m, b.rings.slice(1));

  // Sloped terracotta roof deck wrapping the open square courtyard.
  const deck = keyhole(b.rings);
  cap(m, deck, CORNICE_TOP, L.roof, 0.92);
  // Subtle pitched terracotta ridge ring between the outer cornice and inner courtyard.
  const [cx, cz] = b.rings[1] ? centreOf(b.rings[1]) : b.centre;
  const ridgeRing: Point2[] = outer.map(([x, z]) => [cx + (x - cx) * 0.72, cz + (z - cz) * 0.72]);
  for (let i = 0; i < outer.length; i++) {
    const j = (i + 1) % outer.length;
    const a = outer[i]!, c = outer[j]!, ra = ridgeRing[i]!, rc = ridgeRing[j]!;
    m.face([[a[0], CORNICE_TOP, a[1]], [c[0], CORNICE_TOP, c[1]], [rc[0], ROOF_PEAK, rc[1]], [ra[0], ROOF_PEAK, ra[1]]], L.roof, 0.96);
  }
  if (b.rings[1]) {
    const hole = b.rings[1];
    const [hx, hz] = centreOf(hole);
    const innerRidge: Point2[] = hole.map(([x, z]) => [hx + (x - hx) * 1.45, hz + (z - hz) * 1.45]);
    for (let i = 0; i < hole.length; i++) {
      const j = (i + 1) % hole.length;
      const a = hole[i]!, c = hole[j]!, ra = innerRidge[i]!, rc = innerRidge[j]!;
      m.face([[ra[0], ROOF_PEAK, ra[1]], [rc[0], ROOF_PEAK, rc[1]], [c[0], CORNICE_TOP, c[1]], [a[0], CORNICE_TOP, a[1]]], L.roof, 0.88);
    }
  }
  return ROOF_PEAK;
}

// Inside Palazzo Strozzi: pietra serena arcaded Cortile on floor 0, Piano Nobile design & engineering
// studio loggia with critique pin-up boards and prototyping benches on floor 1, drafting library on floor 2.
function palazzoStrozziFixtures(frame: PlaceFrame): FloorFixtures[] {
  const { layout } = frame;
  const [z0, z1] = layout.hall;
  const mid = (z0 + z1) / 2;
  const [x0, x1] = layout.hallRun;
  const cx = (x0 + x1) / 2;
  const inside = (x: number, z: number): boolean => inFootprint([x, z], frame.rings);

  // Floor 0: Cortile stone paving, pietra serena loggia colonnade columns and carved courtyard stone benches.
  const f0 = citySolids();
  for (let x = x0 + 0.8; x < x1 - 0.6; x += 2.2) {
    for (const z of [z0 + 0.22, z1 - 0.22]) {
      if (inside(x, z)) {
        lathe(f0, x, z, [[0.24, FLOOR_Y], [0.16, FLOOR_Y + 0.22], [0.14, FLOOR_Y + 2.1], [0.24, FLOOR_Y + 2.3]], 8, L.trim);
      }
    }
  }
  for (const dx of [-1.8, 1.8]) {
    if (inside(cx + dx, mid)) {
      f0.box(cx + dx, FLOOR_Y, mid, 1.35, 0.34, 0.44, L.trim);
      f0.box(cx + dx, FLOOR_Y + 0.34, mid, 1.42, 0.06, 0.48, L.marble);
    }
  }

  // Floor 1: Piano Nobile Studios - long oak studio critique tables, pin-up prototype boards & drafting easels.
  const f1 = citySolids();
  for (const dx of [-2.8, 0, 2.8]) {
    if (inside(cx + dx, mid)) {
      f1.box(cx + dx, FLOOR_Y, mid, 1.75, 0.48, 0.92, L.timber);
      f1.box(cx + dx, FLOOR_Y + 0.48, mid, 1.82, 0.06, 0.98, L.marble);
      // Pin-up sketch cards / UI prototype boards resting on the studio table.
      f1.box(cx + dx - 0.35, FLOOR_Y + 0.54, mid, 0.46, 0.03, 0.32, "#f3ebd8");
      f1.box(cx + dx + 0.32, FLOOR_Y + 0.54, mid, 0.42, 0.03, 0.3, "#c4d6cc");
    }
  }
  // Vertical design critique pin-up panels flanking the gallery spine.
  for (let x = x0 + 1.4; x < x1 - 1.2; x += 3.0) {
    if (inside(x, z0 + 0.16)) {
      f1.box(x, FLOOR_Y, z0 + 0.16, 1.35, 1.25, 0.08, L.timber);
      f1.box(x, FLOOR_Y + 0.22, z0 + 0.21, 1.15, 0.86, 0.03, L.plaster);
    }
  }

  // Floor 2: Upper studio library shelving and calm research reading tables.
  const f2 = citySolids();
  for (const dx of [-2.2, 2.2]) {
    if (inside(cx + dx, mid)) {
      f2.box(cx + dx, FLOOR_Y, mid, 1.5, 0.48, 0.85, L.timber);
      f2.box(cx + dx, FLOOR_Y + 0.48, mid, 1.56, 0.06, 0.9, L.plaster);
    }
  }

  return [
    { faces: f0.faces, labels: [{ name: "Cortile di Palazzo Strozzi", at: [cx, 0.7, mid] }] },
    { faces: f1.faces, labels: [{ name: "Piano Nobile Studios", at: [cx, 0.8, mid] }] },
    { faces: f2.faces, labels: [{ name: "Upper Atelier & Library", at: [cx, 0.7, mid] }] },
  ];
}

const STROZZI_SPARE: readonly (readonly (readonly [string, string])[])[] = [
  [["reception", "Androne Entrance"], ["ops", "Prototype Workshop"], ["cafe", "Cortile Espresso Bar"], ["storage", "Model Store"]],
  [["office", "Development Studio"], ["meeting", "Design Research Atelier"], ["meeting", "Critique Gallery"], ["breakroom", "Loggia Lounge"]],
  [["archive", "Research Library"], ["meeting", "Sprint Planning Room"], ["office", "Drafting Studio"], ["archive", "Studio Archive"]],
];

const cycle = (names: readonly (readonly [string, string])[]) => (_floor: number, slot: number): StreetRoom =>
  room(...names[slot % names.length]!);

const STUDIO_NAMES = ["Development Studio", "Design Research Atelier", "Prototype Studio", "Engineering Wing"];

export const PALAZZO_STROZZI: MapLandmark = {
  top: PALAZZO_STROZZI_TOP,
  noRoofName: true,
  draw: drawPalazzoStrozzi,
  plan(_map, b, own) {
    const { u, lo, hi } = orientedBox(b.rings[0] ?? []);
    const width = Math.max(4, hi[1] - lo[1]);
    const populated = own
      .flat()
      .filter((r) => r.people.length > 0)
      .map((r, i) => ({ ...r, name: STUDIO_NAMES[i % STUDIO_NAMES.length]! }));
    const studios = populated.length ? populated : [room("office", "Development Studio", 2), room("meeting", "Design Research Atelier", 2)];
    return {
      floors: [
        [room("reception", "Androne Entrance"), room("ops", "Prototype Workshop"), room("cafe", "Cortile Espresso Bar")],
        [...studios, room("meeting", "Critique Gallery", 2)],
        [room("archive", "Research Library"), room("meeting", "Sprint Planning Room"), room("breakroom", "Loggia Lounge")],
      ],
      spare: (floor, slot) => cycle(STROZZI_SPARE[Math.min(floor, 2)]!)(floor, slot),
      storeys: 3,
      eave: UPPER_TOP,
      axis: u,
      hall: { width: Math.min(6.4, width * 0.34), through: b.centre },
      finish: L.finish,
      what: "Palazzo Strozzi: High Renaissance courtyard palazzo housing studios around the Cortile",
      fixtures: palazzoStrozziFixtures,
    };
  },
};
