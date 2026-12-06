// James-Simon-Galerie (David Chipperfield Architects, 2019): pale Kunststein waterfront plinth along the
// Kupfergraben, monumental wide outdoor stone staircase, continuous slender 9m colonnade wrapping recessed
// floor-to-ceiling glass pavilions, and minimalist entrance foyer and auditorium inside.
import { citySolids, illuminated, type CitySolids } from "../../../shared/layout/city-solids.ts";
import { earClip, keyhole, orientedBox } from "../../../shared/layout/footprint-geometry.ts";
import type { FloorFixtures, PlaceFrame } from "../../../shared/layout/place-frame.ts";
import { edgesOf, onEdge, opening, walls } from "./amsterdam-landmark-kit.ts";
import { metres } from "./berlin-landmark-civic.ts";
import { FLOOR_Y, hallBoxOf, hallSlabs, insidePlan, roomCycle } from "./berlin-landmark-helpers.ts";
import type { MapLandmark } from "./city-landmark-types.ts";
import type { CityMap, MapBuilding } from "./city-map-data.ts";
import { CITY_UNIT } from "./city-map-format.ts";
import { room } from "./city-map-rooms.ts";
import { BERLIN_PALETTE as P, JAMES_SIMON_FINISH } from "./skin-berlin-landmarks.ts";
import type { Point2, Point3 } from "./street-path-types.ts";

export const JAMES_SIMON_HEIGHT = metres(16.2);

/** James-Simon-Galerie exterior: tall Kunststein plinth, monumental Kupfergraben stair and slender white colonnade. */
export function drawJamesSimonGalerie(m: CitySolids, _map: CityMap, b: MapBuilding): number {
  const outer = b.rings[0] ?? [];
  const { u, v, lo, hi } = orientedBox(outer);
  const canalOut: Point2 = v[0] < 0 ? v : [-v[0], -v[1]];
  const canalSign = v[0] < 0 ? 1 : -1;
  const canalV = canalSign > 0 ? hi[1] : lo[1];
  const midU = (lo[0] + hi[0]) / 2, spanU = hi[0] - lo[0], spanV = hi[1] - lo[1];
  const midV = (lo[1] + hi[1]) / 2;
  const toWorld = (s: number, t: number): Point2 => [u[0] * s + v[0] * t, u[1] * s + v[1] * t];
  const yaw = Math.atan2(u[1], u[0]);

  const plinthH = metres(6.6), colTop = metres(15.2), roofTop = JAMES_SIMON_HEIGHT;

  // Solid pale Kunststein waterfront plinth (0..6.6m) covering the real footprint.
  walls(m, outer, 0, plinthH, P.kunststein);
  for (const tri of earClip(keyhole(b.rings))) m.face(tri.map(([x, z]): Point3 => [x, plinthH, z]), P.kunststein, 0.94);

  // Large crisp recessed openings cut into the plinth wall along the Kupfergraben.
  for (const e of edgesOf(outer, 3.0)) {
    const bays = Math.max(1, Math.floor(e.length / metres(18)));
    for (let i = 0; i < bays; i++) {
      opening(m, e, {
        at: (i + 0.5) * e.length / bays, y: metres(2.0), width: Math.min(e.length * 0.24, metres(5.5)), height: metres(3.4),
        head: "square", glass: illuminated(P.glass, i % 2 === 0), frame: P.limestone, mullions: 2,
      });
    }
  }

  // Monumental wide outdoor stone staircase climbing the southern half of the Kupfergraben waterfront to the upper terrace.
  const stairLen = spanU * 0.34, stairStartU = midU + spanU * 0.08, stairW = metres(5.5), steps = 10;
  for (let i = 0; i < steps; i++) {
    const t = (i + 1) / steps;
    const s = stairStartU + (i / steps) * stairLen;
    const [sx, sz] = toWorld(s, canalV + canalSign * (stairW * 0.32));
    m.box(sx, 0, sz, stairLen / steps + 0.08, plinthH * (1 - t * 0.92), stairW, P.kunststein, yaw);
  }

  // Recessed floor-to-ceiling dark glass foyer pavilion sitting back behind the slender upper colonnade.
  const glassW = spanU * 0.84, glassD = Math.max(metres(10), spanV - metres(6.5));
  const [gx, gz] = toWorld(midU, midV - canalSign * metres(1.2));
  m.box(gx, plinthH, gz, glassW, colTop - plinthH, glassD, illuminated(P.glass, true), yaw);
  // Subtle interior glowing foyer core behind the glass facade for dusk/night warmth.
  m.box(gx, plinthH + metres(0.4), gz, glassW - metres(1.2), metres(0.5), glassD - metres(1.2), illuminated(P.lampWarm, true), yaw);

  // Chipperfield's signature continuous slender colonnade: crisp pale rectangular columns around the upper terrace.
  const colThick = metres(0.44);
  const colSpacing = metres(2.35);
  for (const e of edgesOf(outer, 2.0)) {
    const count = Math.max(2, Math.round(e.length / colSpacing));
    for (let i = 0; i <= count; i++) {
      const [cx, cz] = onEdge(e, (i * e.length) / count, -metres(0.55));
      m.box(cx, plinthH, cz, colThick, colTop - plinthH, colThick, P.kunststein, Math.atan2(e.u[1], e.u[0]));
    }
    // Minimal thin metal safety balustrade rail along the terrace edge between columns.
    const [rx, rz] = onEdge(e, e.length / 2, -metres(0.22));
    m.box(rx, plinthH + metres(1.05), rz, e.length, 0.08, 0.08, P.steel, Math.atan2(e.u[1], e.u[0]));
  }
  // Crisp razor-thin continuous pale Kunststein entablature and flat roof slab uniting the colonnade.
  walls(m, outer, colTop, roofTop, P.kunststein);
  for (const tri of earClip(keyhole(b.rings))) m.face(tri.map(([x, z]): Point3 => [x, roofTop, z]), P.limestoneLight, 0.96);

  void canalOut;
  return roofTop;
}

/** James-Simon-Galerie interior: lower auditorium and ticket hall; upper sunlit colonnade foyer and terrace cafe. */
export function jamesSimonFixtures(frame: PlaceFrame): FloorFixtures[] {
  const { x0, x1, midX, midZ, spanX, spanZ } = hallBoxOf(frame);

  // Floor 0: Lower Promenade, cloakroom, ticket desk and terraced Auditorium.
  const lower = citySolids();
  hallSlabs(lower, frame, P.kunststein, P.limestoneLight, 1.4);
  if (insidePlan(frame, x0 + spanX * 0.25, midZ, 0.5)) {
    lower.box(x0 + spanX * 0.25, FLOOR_Y, midZ, 1.2, 0.92, Math.min(3.4, spanZ * 0.52), P.oak);
  }
  // Tiered auditorium rows at the northern end.
  const audX = x1 - spanX * 0.24;
  for (let r = 0; r < 5; r++) {
    const rx = audX - 1.4 + r * 0.55;
    if (insidePlan(frame, rx, midZ, 0.4)) {
      lower.box(rx, FLOOR_Y, midZ, 0.42, 0.26 + r * 0.12, Math.min(3.6, spanZ * 0.58), P.oak);
    }
  }

  // Floor 1: Upper Colonnade Foyer, slender perimeter piers, museum bookshop and terrace cafe tables.
  const upper = citySolids();
  hallSlabs(upper, frame, P.kunststein, P.marble, 1.5);
  for (let x = x0 + 1.2; x <= x1 - 1.2; x += 1.4) {
    for (const side of [-1, 1]) {
      const pz = midZ + side * Math.min(2.4, spanZ * 0.42);
      if (insidePlan(frame, x, pz, 0.22)) upper.box(x, FLOOR_Y, pz, 0.2, 2.7, 0.2, P.kunststein);
    }
  }
  const cafeX = x1 - spanX * 0.22;
  for (const offset of [-1.0, 0, 1.0]) {
    if (insidePlan(frame, cafeX + offset, midZ, 0.35)) {
      upper.box(cafeX + offset, FLOOR_Y, midZ, 0.55, 0.68, 0.55, P.marble);
    }
  }

  return [
    {
      faces: lower.faces,
      labels: [
        { name: "Archäologische Promenade", at: [x0 + spanX * 0.25, 1.2, midZ] },
        { name: "Auditorium", at: [audX, 1.1, midZ] },
      ],
    },
    {
      faces: upper.faces,
      labels: [
        { name: "Kolonnaden-Foyer", at: [midX, 1.0, midZ] },
        { name: "Terrassen-Café", at: [cafeX, 1.0, midZ] },
      ],
    },
  ];
}

export const JAMES_SIMON_LANDMARK: MapLandmark = {
  top: 17 / CITY_UNIT,
  draw: drawJamesSimonGalerie,
  plan(_map, b) {
    const { u } = orientedBox(b.rings[0] ?? []);
    return {
      floors: [
        [room("reception", "Kassenhalle", 2), room("theater", "Auditorium", 3), room("gallery", "Archäologische Promenade", 2)],
        [room("gallery", "Foyer", 3), room("cafe", "Terrassen-Café", 2)],
      ],
      spare: roomCycle([["gallery", "Sonderausstellung"], ["reception", "Museumsshop"], ["cafe", "Lounge"]]),
      storeys: 2,
      eave: metres(15.2),
      axis: u,
      hall: { width: 8.0, through: b.centre },
      finish: JAMES_SIMON_FINISH,
      what: "David Chipperfield's pale stone colonnade entrance pavilion along the Kupfergraben",
      fixtures: jamesSimonFixtures,
    };
  },
};
