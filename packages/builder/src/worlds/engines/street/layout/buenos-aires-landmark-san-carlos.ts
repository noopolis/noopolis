// Basílica de María Auxiliadora y San Carlos (Hipólito Yrigoyen and Quintino Bocayuva, the Salesian Ernesto Vespignani,
// 1900 to 1910), where Pope Francis was baptised: a Lombard neo-Romanesque nave of red brick with pale stone dressings
// under a slate roof. Its one bell tower stands in the middle of the front over the portico and carries the spire and
// cross to 64 m; over the crossing an octagonal drum and dome rise to 45 m, the lantern crowned by María Auxiliadora.
import { illuminated, type CitySolids } from "../../../shared/layout/index.ts";
import { edgesOf, landmarkFrame, lathe, opening, polygon, ridgeRoof, walls, band, onEdge, type Edge } from "./city-landmark-kit.ts";
import type { MapLandmark } from "./city-landmark-types.ts";
import type { CityMap, MapBuilding } from "./city-map-data.ts";
import { room } from "./city-map-rooms.ts";
import { churchFixtures, cross, metres, roseWindow, streetDistance } from "./buenos-aires-landmark-kit.ts";
import { spareProgram } from "./landmark-program.ts";
import { ALMAGRO_PALETTE as P, SAN_CARLOS_FINISH } from "./skin-buenos-aires-landmarks.ts";
import type { Point2 } from "./street-path-types.ts";

const EAVE = metres(17), RISE = metres(7);
const TOWER = metres(8), TOWER_TOP = metres(40), BELFRY = metres(31), SPIRE_TOP = metres(60.5);
export const SAN_CARLOS_TOP = metres(64);
const DRUM_BASE = EAVE + RISE - metres(1), DRUM_TOP = metres(31.5), DOME_TOP = metres(38), LANTERN_TOP = metres(40.5);
const STATUE_TOP = metres(45);
const FRONT_STREETS = ["Avenida Hipólito Yrigoyen", "Hipólito Yrigoyen"];

/** Which end of a church's long axis faces its front street: +1 or -1 along its frame's `u`. */
export function frontSide(map: CityMap, ring: readonly Point2[], streets: readonly string[]): 1 | -1 {
  const f = landmarkFrame(ring);
  return streetDistance(map, f.at(f.halfU, 0), streets) <= streetDistance(map, f.at(-f.halfU, 0), streets) ? 1 : -1;
}

// A square tower's four faces about (x, z), turned to the frame.
function towerFaces(x: number, z: number, half: number, u: Point2, v: Point2): Edge[] {
  const at = (a: number, b: number): Point2 => [x + u[0] * a + v[0] * b, z + u[1] * a + v[1] * b];
  return edgesOf([at(-half, -half), at(half, -half), at(half, half), at(-half, half)]);
}

export function drawSanCarlos(m: CitySolids, map: CityMap, b: MapBuilding): number {
  const outer = b.rings[0] ?? [];
  if (outer.length < 3) return b.top;
  const f = landmarkFrame(outer), s = frontSide(map, outer, FRONT_STREETS), yaw = f.yaw;
  const out: Point2 = [f.u[0] * s, f.u[1] * s];
  // 1. The brick nave under its slate roof, stone string courses, two tiers of round-arched windows.
  walls(m, outer, 0, EAVE, P.brick);
  ridgeRoof(m, outer, EAVE, RISE, P.roof, P.brickDark);
  for (const e of edgesOf(outer, 0.4)) {
    band(m, e, metres(1.2), 0.12, 0.08, P.dressing);
    band(m, e, metres(9.5), 0.14, 0.1, P.dressing);
    band(m, e, EAVE - 0.28, 0.28, 0.22, P.dressing);
  }
  for (const e of edgesOf(outer, 4)) {
    const bays = Math.max(1, Math.floor(e.length / 3.4));
    for (let i = 0; i < bays; i++) {
      const at = ((i + 0.5) * e.length) / bays;
      opening(m, e, { at, y: metres(3), width: 0.95, height: metres(5.2), head: "round", glass: illuminated(P.glass, i % 2 === 0), frame: P.dressing, mullions: 1 });
      opening(m, e, { at, y: metres(10.8), width: 0.8, height: metres(4.4), head: "round", glass: illuminated(P.glass, true), frame: P.dressing, mullions: 1 });
      if (i) { const [px, pz] = onEdge(e, (i * e.length) / bays, 0.18); m.box(px, 0, pz, 0.5, EAVE - 0.3, 0.36, P.brickDark, Math.atan2(e.u[1], e.u[0])); }
    }
  }
  // 2. The front: a stone-dressed gable wall across the nave, three portals and the rose window over the middle one.
  const [fx, fz] = f.at(s * (f.halfU + 0.25), 0), width = f.halfV * 2;
  m.box(fx, 0, fz, 0.5, EAVE + metres(2.4), width, P.brick, yaw);
  const front = edgesOf([f.at(s * (f.halfU + 0.5), -f.halfV * s), f.at(s * (f.halfU + 0.5), f.halfV * s),
    f.at(s * (f.halfU - 1), f.halfV * s), f.at(s * (f.halfU - 1), -f.halfV * s)])[0]!;
  const mid = front.length / 2;
  for (const [off, w, h] of [[-width * 0.33, 1.1, metres(6.5)], [width * 0.33, 1.1, metres(6.5)]] as const) {
    opening(m, front, { at: mid + off, y: 0.05, width: w + 0.5, height: h + 0.4, head: "round", glass: P.dressing });
    opening(m, front, { at: mid + off, y: 0.05, width: w, height: h, head: "round", glass: illuminated(P.warmGlass, true), frame: P.brickDark, mullions: 1 });
  }
  for (const off of [-width * 0.33, width * 0.33]) roseWindow(m, front, mid + off, metres(12.5), 0.85, P.dressing, illuminated(P.violet, true));
  // 3. The bell tower in the middle of the front: brick shaft, stone belfry of paired arches, corner pinnacles, spire.
  const [tx, tz] = f.at(s * (f.halfU - TOWER / 2 + 0.6), 0);
  m.box(tx, 0, tz, TOWER, TOWER_TOP, TOWER, P.brick, yaw);
  for (const y of [metres(9.8), metres(21), BELFRY - 0.15, TOWER_TOP - 0.3]) m.box(tx, y, tz, TOWER + 0.25, 0.3, TOWER + 0.25, P.dressing, yaw);
  for (const e of towerFaces(tx, tz, TOWER / 2, f.u, f.v)) {
    opening(m, e, { at: e.length / 2, y: metres(22.5), width: 1, height: metres(5.5), head: "round", glass: illuminated(P.glass, true), frame: P.dressing, mullions: 1 });
    for (const side of [-1, 1])
      opening(m, e, { at: e.length / 2 + side * 0.9, y: BELFRY + metres(1), width: 0.7, height: metres(6.5), head: "round", glass: P.ink, frame: P.dressing });
  }
  // The tower's front is the portico: the great portal under its rose window.
  const porch = towerFaces(tx, tz, TOWER / 2, f.u, f.v).find((e) => e.n[0] * out[0] + e.n[1] * out[1] > 0.7)!;
  opening(m, porch, { at: TOWER / 2, y: 0.05, width: 2.2, height: metres(9.4), head: "round", glass: P.dressing });
  opening(m, porch, { at: TOWER / 2, y: 0.05, width: 1.7, height: metres(9), head: "round", glass: illuminated(P.warmGlass, true), frame: P.brickDark, mullions: 1 });
  roseWindow(m, porch, TOWER / 2, metres(15.5), 1.05, P.dressing, illuminated(P.violet, true));
  for (const [a, c] of [[-1, -1], [-1, 1], [1, -1], [1, 1]] as const) {
    const px = tx + f.u[0] * a * (TOWER / 2 - 0.25) + f.v[0] * c * (TOWER / 2 - 0.25), pz = tz + f.u[1] * a * (TOWER / 2 - 0.25) + f.v[1] * c * (TOWER / 2 - 0.25);
    lathe(m, px, pz, [[0.32, TOWER_TOP], [0.24, TOWER_TOP + metres(2.5)], [0, TOWER_TOP + metres(5)]], 4, P.dressing, Math.PI / 4 + yaw);
  }
  lathe(m, tx, tz, [[TOWER * 0.46, TOWER_TOP], [TOWER * 0.42, TOWER_TOP + metres(3)], [TOWER * 0.18, SPIRE_TOP - metres(6)], [0.12, SPIRE_TOP]], 8, P.dome, Math.PI / 8 + yaw);
  cross(m, tx, SPIRE_TOP, tz, SAN_CARLOS_TOP - SPIRE_TOP, yaw + Math.PI / 2, P.gold);
  // 4. Over the crossing, toward the apse: the octagonal drum, its windows, the zinc dome, lantern and the statue.
  const [dx, dz] = f.at(-s * f.halfU * 0.3, 0), r = Math.min(f.halfV * 0.62, metres(7));
  const drum = polygon(dx, dz, r, 8, yaw + Math.PI / 8);
  walls(m, drum, DRUM_BASE, DRUM_TOP, P.brick);
  for (const e of edgesOf(drum)) {
    opening(m, e, { at: e.length / 2, y: DRUM_BASE + metres(1.4), width: e.length * 0.36, height: metres(4), head: "round", glass: illuminated(P.glass, true), frame: P.dressing });
    band(m, e, DRUM_TOP - 0.25, 0.25, 0.18, P.dressing);
  }
  lathe(m, dx, dz, [[r + 0.1, DRUM_TOP], [r * 0.95, DRUM_TOP + metres(2.4)], [r * 0.74, DRUM_TOP + metres(4.6)], [r * 0.38, DOME_TOP - metres(0.4)], [r * 0.2, DOME_TOP]], 8, P.dome, yaw + Math.PI / 8);
  walls(m, polygon(dx, dz, r * 0.2, 8, yaw), DOME_TOP, LANTERN_TOP - metres(0.8), P.dressing);
  lathe(m, dx, dz, [[r * 0.26, LANTERN_TOP - metres(0.8)], [r * 0.12, LANTERN_TOP], [0.16, LANTERN_TOP]], 8, P.dome, yaw);
  // María Auxiliadora, five metres of gilded figure: her robe flaring to the shoulders, her crowned head.
  lathe(m, dx, dz, [[0.34, LANTERN_TOP], [0.26, LANTERN_TOP + metres(2.6)], [0.16, LANTERN_TOP + metres(3.6)], [0.13, LANTERN_TOP + metres(4)],
    [0.13, LANTERN_TOP + metres(4.6)], [0.05, STATUE_TOP]], 8, P.gold);
  return SAN_CARLOS_TOP;
}

const SAN_CARLOS_SPARE = spareProgram([
  [["chapel", "Chapel of Don Bosco"], ["storage", "Sacristy"], ["office", "Parish office"]],
  [["gallery", "Crypt museum"], ["storage", "Bell ringers' room"]],
]);

export const SAN_CARLOS: MapLandmark = {
  top: SAN_CARLOS_TOP,
  noRoofName: true,
  draw: drawSanCarlos,
  plan(map, b, own) {
    const f = landmarkFrame(b.rings[0] ?? []), s = frontSide(map, b.rings[0] ?? [], FRONT_STREETS);
    return {
      floors: [[room("chapel", "Nave", 3), room("lobby", "Portico", 2), ...own.flat()], [room("gallery", "Choir loft", 2)]],
      spare: SAN_CARLOS_SPARE, storeys: 2, eave: metres(12), axis: [f.u[0] * -s, f.u[1] * -s], hall: { width: 5, through: b.centre },
      finish: SAN_CARLOS_FINISH, what: "Basílica de María Auxiliadora y San Carlos, Vespignani's Salesian basilica (1910)",
      fixtures: churchFixtures("High altar", "Organ"),
    };
  },
};
