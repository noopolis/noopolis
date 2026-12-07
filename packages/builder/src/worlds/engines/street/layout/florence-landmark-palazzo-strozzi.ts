// Palazzo Strozzi, Florence (Benedetto da Maiano, Giuliano da Sangallo & Simone del Pollaiolo "il Cronaca",
// 1489-1538): free-standing High Renaissance cubic palazzo in graduated warm pietra forte rustication
// (heavy bossed ground floor with panca di via stone street bench, smoother upper ashlar), rhythmic arched
// bifore mullioned windows, wrought-iron corner fanali lanterns, Cronaca's monumental projecting cornicione,
// and terracotta hipped roof around an open pietra serena arcaded Cortile courtyard.
// Inside: pietra serena Cortile & prototyping workshop on floor 0, Piano Nobile studios (Development Studio,
// Design Research Atelier, Critique Gallery) arranged around the courtyard on floor 1, library & archive above.
import { citySolids, illuminated, type CitySolids } from "../../../shared/layout/city-solids.ts";
import { inFootprint, keyhole, orientedBox } from "../../../shared/layout/footprint-geometry.ts";
import { toPlan, type FloorFixtures, type PlaceFrame } from "../../../shared/layout/place-frame.ts";
import {
  band, cap, centreOf, edgesOf, facing, lathe, onEdge, opening, pilaster, walls, type Edge,
} from "./amsterdam-landmark-kit.ts";
import type { MapLandmark } from "./city-landmark-types.ts";
import type { CityMap, MapBuilding } from "./city-map-data.ts";
import { CITY_UNIT } from "./city-map-format.ts";
import { room } from "./city-map-rooms.ts";
import { roomFor, spareProgram, type RoomName } from "./landmark-program.ts";
import { PALAZZO_STROZZI_LOOK as L } from "./skin-florence-landmarks.ts";
import type { Point2 } from "./street-path-types.ts";

const metres = (m: number): number => m / CITY_UNIT;
const FLOOR_Y = 0.136;

export const PALAZZO_STROZZI_TOP = metres(34.5);
const GROUND_TOP = metres(10.0);
const NOBILE_TOP = metres(19.8);
const UPPER_TOP = metres(29.0);
const CORNICE_TOP = metres(31.2);
const ROOF_PEAK = metres(33.2);
// The loggia's width beside the Cortile, in units.
const LOGGIA = metres(4.4);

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
        head: "square",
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
        opening(m, flipped, { at, y: NOBILE_TOP + 0.6, width: w * 0.68, height: 1.65, head: "square", glass: illuminated(L.glass, i % 2 === 0), frame: L.trim, mullions: 1 });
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

// Inside Palazzo Strozzi the hall is the loggia along the Cortile's long side, so the rooms fill the four wings round
// the open courtyard. Floor 0 paves the Cortile in pietra serena under its arcade with the cafe's tables and sets stone
// benches along the loggia; the piano nobile hangs the loggia with critique pin-up boards over a parapet on the void;
// the top floor shelves its library along it. Fixtures are in the plan frame about its origin; `court` is the
// courtyard ring in the world.
function palazzoStrozziFixtures(frame: PlaceFrame, court: readonly Point2[]): FloorFixtures[] {
  const ring = court.map((p): Point2 => {
    const [x, , z] = toPlan(frame, [p[0], 0, p[1]]);
    return [x - frame.x, z - frame.z];
  });
  const [h0, h1] = frame.layout.hall, [r0, r1] = frame.layout.hallRun;
  const xs = ring.map((p) => p[0]), zs = ring.map((p) => p[1]);
  const [c0, c1, d0, d1] = ring.length ? [Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs)] : [-2, 2, h0 - 3, h0];
  const cx = (c0 + c1) / 2, cz = (d0 + d1) / 2;
  const inside = (x: number, z: number): boolean => inFootprint([x, z], frame.rings);
  // The loggia's wall: the side of the hall away from the Cortile.
  const wall = Math.abs(h0 - cz) > Math.abs(h1 - cz) ? h0 : h1, inward = wall === h0 ? 1 : -1;
  const loggia = (step: number, each: (x: number) => void): void => {
    for (let x = r0 + step * 0.6; x < r1 - step * 0.5; x += step) each(x);
  };
  const perimeter = (step: number, inset: number, each: (x: number, z: number) => void): void => {
    for (let x = c0 + inset; x <= c1 - inset + 1e-6; x += (c1 - c0 - 2 * inset) / Math.max(1, Math.round((c1 - c0 - 2 * inset) / step)))
      for (const z of [d0 + inset, d1 - inset]) each(x, z);
    for (let z = d0 + inset + step; z < d1 - inset - step * 0.5; z += step) for (const x of [c0 + inset, c1 - inset]) each(x, z);
  };
  const parapet = (m: CitySolids): void => {
    for (const [a, b] of ring.map((p, i) => [p, ring[(i + 1) % ring.length]!] as const)) {
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (len > 0.1) m.box((a[0] + b[0]) / 2, FLOOR_Y, (a[1] + b[1]) / 2, len, 0.62, 0.12, L.trim, Math.atan2(b[1] - a[1], b[0] - a[0]));
    }
  };

  // Floor 0: the Cortile paved in grey pietra serena squares, its arcade of columns, the cafe's tables under the sky,
  // and stone benches (panche) along the loggia.
  const f0 = citySolids();
  for (let x = c0; x < c1 - 0.05; x += 1.2) for (let z = d0, k = 0; z < d1 - 0.05; z += 1.2, k++) {
    const xb = Math.min(c1, x + 1.18), zb = Math.min(d1, z + 1.18);
    f0.face([[x, FLOOR_Y, z], [xb, FLOOR_Y, z], [xb, FLOOR_Y, zb], [x, FLOOR_Y, zb]], (k + Math.round(Math.abs(x - c0) / 1.2)) % 2 ? L.slabs[0]! : L.slabs[2]!);
  }
  perimeter(1.5, 0.3, (x, z) => {
    lathe(f0, x, z, [[0.2, FLOOR_Y], [0.2, FLOOR_Y + 0.2], [0.13, FLOOR_Y + 0.26], [0.11, FLOOR_Y + 2.4], [0.2, FLOOR_Y + 2.62]], 8, L.trim);
  });
  for (const [dx, dz] of [[-0.25, -0.22], [0.25, 0.22], [0.25, -0.22], [-0.25, 0.22]] as const) {
    const tx = cx + dx * (c1 - c0), tz = cz + dz * (d1 - d0);
    lathe(f0, tx, tz, [[0.06, FLOOR_Y], [0.06, FLOOR_Y + 0.5], [0.34, FLOOR_Y + 0.5], [0.34, FLOOR_Y + 0.56], [0, FLOOR_Y + 0.56]], 10, L.marble);
    for (const a of [0, Math.PI / 2, Math.PI, Math.PI * 1.5]) f0.box(tx + Math.cos(a) * 0.55, FLOOR_Y, tz + Math.sin(a) * 0.55, 0.3, 0.34, 0.3, L.shutter, a);
  }
  loggia(2.6, (x) => {
    if (!inside(x, wall + inward * 0.3)) return;
    f0.box(x, FLOOR_Y, wall + inward * 0.3, 1.5, 0.3, 0.4, L.stoneDark);
    f0.box(x, FLOOR_Y + 0.3, wall + inward * 0.3, 1.56, 0.06, 0.46, L.trim);
  });

  // Floor 1: the piano nobile's loggia hung with critique pin-up boards, a parapet round the Cortile's void.
  const f1 = citySolids();
  parapet(f1);
  loggia(1.8, (x) => {
    if (!inside(x, wall + inward * 0.1)) return;
    f1.box(x, FLOOR_Y, wall + inward * 0.1, 1.4, 1.3, 0.08, L.timber);
    f1.box(x, FLOOR_Y + 0.28, wall + inward * 0.15, 1.2, 0.86, 0.04, (Math.round(x) & 1) ? L.plaster : "#c4d6cc");
  });

  // Floor 2: the library's shelves along the loggia.
  const f2 = citySolids();
  parapet(f2);
  loggia(1.6, (x) => {
    if (inside(x, wall + inward * 0.2)) f2.box(x, FLOOR_Y, wall + inward * 0.2, 1.4, 1.7, 0.3, L.timber);
  });

  const mid = (h0 + h1) / 2;
  return [
    { faces: f0.faces, labels: [{ name: "Cortile di Palazzo Strozzi", at: [cx, 0.7, cz] }] },
    { faces: f1.faces, labels: [{ name: "Piano Nobile Studios", at: [cx, 0.8, mid] }] },
    { faces: f2.faces, labels: [{ name: "Upper Atelier & Library", at: [cx, 0.7, mid] }] },
  ];
}

const STROZZI_SPARE: readonly (readonly RoomName[])[] = [
  [["office", "Prototype Workshop"], ["storage", "Model Store"], ["meeting", "Exhibition Room"]],
  [["office", "Prototype Studio"], ["meeting", "Critique Gallery"], ["office", "Engineering Wing"]],
  [["office", "Drafting Studio"], ["archive", "Studio Archive"], ["meeting", "Sprint Planning Room"]],
];


const STUDIO_NAMES: readonly (readonly [RegExp, string])[] = [
  [/develop|engineer/i, "Development Studio"], [/design|research/i, "Design Research Atelier"], [/proto/i, "Prototype Studio"],
];

export const PALAZZO_STROZZI: MapLandmark = {
  top: PALAZZO_STROZZI_TOP,
  noRoofName: true,
  draw: drawPalazzoStrozzi,
  plan(_map, b, own) {
    // The hall is the loggia along the Cortile's long side, running the palazzo's length beside the courtyard.
    const court = b.rings[1] ?? [];
    const box = court.length ? orientedBox(court) : orientedBox(b.rings[0] ?? []);
    const width = LOGGIA;
    const centre = court.length ? centreOf(court) : b.centre, edge = court.length ? (box.hi[1] - box.lo[1]) / 2 + width / 2 : 0;
    const through: Point2 = [centre[0] - box.u[1] * edge, centre[1] + box.u[0] * edge];
    const populated = own
      .flat()
      .filter((r) => r.people.length > 0)
      .map((r, i) => ({ ...r, name: roomFor(r, STUDIO_NAMES, i) }));
    const studios = populated.length ? populated : [room("office", "Development Studio", 2), room("meeting", "Design Research Atelier", 2)];
    return {
      floors: [
        [room("reception", "Androne Entrance"), room("office", "Prototype Workshop"), room("cafe", "Cortile Espresso Bar")],
        [...studios, room("meeting", "Critique Gallery", 2)],
        [room("archive", "Research Library"), room("meeting", "Sprint Planning Room"), room("breakroom", "Loggia Lounge")],
      ],
      spare: spareProgram(STROZZI_SPARE),
      storeys: 3,
      eave: UPPER_TOP,
      axis: box.u,
      hall: { width, through },
      finish: L.finish,
      what: "Palazzo Strozzi: High Renaissance courtyard palazzo housing studios around the Cortile",
      fixtures: (frame) => palazzoStrozziFixtures(frame, court),
    };
  },
};
