// Rebuilt Amphitheatre of Pompeii (II.6.1, c. 70 BC, AD 79 state):
// True-scale 135 x 104 m elliptical monument with sunken 66.8 x 35.1 m arena, 2.18 m painted podium,
// 35 grey-tuff seating rows (5 ima + 12 media + 18 summa), two praecinctiones, radial scalae,
// 60-bay blind-arched retaining wall + city-wall agger, 4 external projecting staircases on open arches
// (P-LOD space-87..92), 3 walkable vaulted entrance tunnels, upper gallery boxes and velarium masts.
import { citySolids, inFootprint, type CitySolids, type FloorFixtures, type PlaceFrame } from "../../../shared/layout/index.ts";
import { boxOf, type CityMap, type MapBuilding } from "./city-map-data.ts";
import { drawAmphitheatreCavea } from "./pompeii-amphitheatre-cavea.ts";
import { drawAmphitheatreDoors } from "./pompeii-amphitheatre-doors.ts";
import { drawWallFoot } from "./pompeii-amphitheatre-outside.ts";
import { drawAmphitheatreExterior } from "./pompeii-amphitheatre-exterior.ts";
import {
  AMPHITHEATRE_PLAN as P, AMPH_MAT as MAT, TAU, amphitheatreFrame, mToU,
} from "./pompeii-amphitheatre-plan.ts";
import { AMPHITHEATRE_RECORDS } from "./pompeii-amphitheatre-records.ts";
import { theatreNotes } from "./pompeii-theatre-notes.ts";
import { AMPHITHEATRE, POMPEII_VENUE_DATA } from "./pompeii-venue-schedule.ts";
import type { Point2 } from "./street-path-types.ts";

export {
  AMPHITHEATRE_LANDINGS, AMPHITHEATRE_PLAN, AMPHITHEATRE_STAIRS, OPEN_LANDING_BAYS, VOMITORIUM_BAYS,
  WALKER_GROUND_Y, amphitheatreAccessRoutes, amphitheatreFrame, stairAxes,
} from "./pompeii-amphitheatre-plan.ts";

/** Peak height in scene units above exterior datum (parapet + velarium masts). */
export const AMPHITHEATRE_TOP = 6.6;

/** Draws the complete AD 79 Amphitheatre of Pompeii seated on the excavated arena plateau and surrounding DEM. */
export function drawAmphitheatre(m: CitySolids, map: CityMap, b: MapBuilding): number {
  const f = amphitheatreFrame(map, b);
  drawAmphitheatreCavea(m, f);
  drawAmphitheatreExterior(m, f);
  drawAmphitheatreDoors(m, f);
  drawWallFoot(m, map, f);
  return f.extY + mToU(P.summaParapetTopAboveExtM + 3.0);
}

/**
 * Arena-edge entry at the inner mouth of the West passage (porta Libitinensis, u = 0, v = 17.55 m):
 * pins the walk curb onto the sunken arena network so residents from the Forum/north enter through the
 * North vaulted tunnel across the arena, while visitors from Palaestra Grande walk past the WSW stairs
 * and down the sloped West passage into the arena.
 */
export function amphitheatreEntry(map: CityMap, b: MapBuilding): Point2 {
  return amphitheatreFrame(map, b).at(0, P.arenaMinorM / 2);
}

/** World AABB covering the surveyed 135 x 104 m ellipse, all 4 external staircases and tunnel street approaches. */
export function amphitheatreBounds(map: CityMap, b: MapBuilding): readonly [number, number, number, number] {
  const f = amphitheatreFrame(map, b);
  const pts: Point2[] = [...(b.rings[0] ?? [])];
  for (let i = 0; i < 16; i++) {
    pts.push(f.ringAt(36.0, (i / 16) * TAU));
  }
  const extras: readonly (readonly [number, number])[] = [
    [-75, 0], [56, 44], [0, 58], [-70, 28], [-56, 44], [-46, 50], [-7, 56], [23, 56], [-64, -44], [70, 38],
  ];
  for (const [u, v] of extras) pts.push(f.at(u, v));
  return boxOf(pts);
}

/** Cutaway interior fixtures matching the surveyed elliptical arena, painted podium, cavea rings and 3 tunnel gates. */
export function amphitheatreFixtures(frame: PlaceFrame): FloorFixtures[] {
  const m = citySolids(), labels: FloorFixtures["labels"] = [];
  const outer = frame.rings[0] ?? [];
  let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity;
  for (const [u, v] of outer) { u0 = Math.min(u0, u); u1 = Math.max(u1, u); v0 = Math.min(v0, v); v1 = Math.max(v1, v); }
  const mu = Number.isFinite(u0) ? (u0 + u1) / 2 : 0;
  const mv = Number.isFinite(v0) ? (v0 + v1) / 2 : 0;
  const du = Number.isFinite(u0) ? u1 - u0 : 40;
  const dv = Number.isFinite(v0) ? v1 - v0 : 32;
  const y = 0.05;
  const inside = (u: number, v: number): boolean => inFootprint([u, v], frame.rings);

  if (inside(mu, mv)) {
    const ru = Math.min(mToU(P.arenaMajorM / 2), du * 0.28);
    const rv = Math.min(mToU(P.arenaMinorM / 2), dv * 0.24);
    m.oval(mu, y + 0.04, mv, ru * 1.38, rv * 1.38, MAT.greyTuff!, 28);
    m.oval(mu, y + 0.08, mv, ru * 1.08, rv * 1.08, MAT.podiumRed!, 28);
    m.oval(mu, y + 0.11, mv, ru, rv, MAT.arenaSand!, 28);
    labels.push({ name: "Arena Floor (66.8 x 35.1 m)", at: [mu, 1.2, mv] });
    if (inside(mu - ru * 1.15, mv)) labels.push({ name: "North Entrance Tunnel", at: [mu - ru * 1.15, 1.0, mv] });
    if (inside(mu + ru * 1.15, mv)) labels.push({ name: "South Dogleg Tunnel", at: [mu + ru * 1.15, 1.0, mv] });
    if (inside(mu, mv + rv * 1.18)) labels.push({ name: "Porta Libitinensis", at: [mu, 1.0, mv + rv * 1.18] });
    // What is inferred about the people, and a line for each entry of the schedule, one above another over the sand.
    theatreNotes(AMPHITHEATRE, POMPEII_VENUE_DATA, AMPHITHEATRE_RECORDS).forEach((name, i) => labels.push({ name, at: [mu, 2.6 + i * 1.2, mv] }));
  }
  return [{ faces: m.faces, labels }];
}
