// Bespoke landmarks of Trump National Doral Miami (2026 G20 Leaders' Summit venue):
// - Trump National Doral Miami Clubhouse: crisp white Florida Mediterranean stucco facade, arched
//   colonnaded verandas overlooking the Blue Monster 18th hole, grand entry porte-cochere, terracotta
//   barrel-tile hipped roof and central belvedere lantern.
// - Legends Ballroom: expansive Mediterranean
//   conference pavilion with tall arched ballroom windows, shaded motorcade arrival portico and multi-tier
//   terracotta hipped roof.
// - The Trump Spa at Doral: sunlit white stucco resort pavilion with terracotta hipped roof and courtyard pool.
import { illuminated, type CitySolids } from "../../../shared/layout/city-solids.ts";
import {
  band, cap, colonnade, edgesOf, facing, hipRoof, landmarkBaseY, landmarkFrame, lathe, opening,
  pilaster, polygon, prism, walls,
} from "./city-landmark-kit.ts";
import type { CityMap, MapBuilding } from "./city-map-data.ts";
import { CITY_UNIT } from "./city-map-format.ts";
import type { Point2 } from "./street-path-types.ts";

const m2u = (m: number): number => m / CITY_UNIT;

export const DORAL_RESORT_LOOK = {
  stucco: "#f5f1e7",
  base: "#e6dfd1",
  trim: "#ede7da",
  terracotta: "#bc5d3b",
  terracottaDeep: "#a34d2f",
  gold: "#d8b45c",
  glass: "#395264",
  pool: "#359cb8",
  interior: {
    floors: {
      living: "#e6dfd2",
      bedroom: "#cfb184",
      attic: "#bfa177",
      kitchen: "#ebe6dc",
      wc: "#f2eee6",
      bath: "#eae6dc",
      hall: "#ece6da",
    },
    planks: "#a18259",
    hall: ["#f4efe4", "#cfa95a"] as const,
    tiles: "#f6f2ea",
    beams: "#7b5c3e",
  },
} as const;

function insetRing(ring: readonly Point2[], cx: number, cz: number, factor: number): Point2[] {
  return ring.map(([x, z]): Point2 => [cx + (x - cx) * factor, cz + (z - cz) * factor]);
}

function drawTerracottaMansard(m: CitySolids, outer: readonly Point2[], cx: number, cz: number, eave: number, rise: number): void {
  const top = eave + rise;
  const inner = insetRing(outer, cx, cz, 0.72);
  for (let i = 0; i < outer.length; i++) {
    const j = (i + 1) % outer.length;
    const a = outer[i]!, c = outer[j]!, ia = inner[i]!, ic = inner[j]!;
    const dx = c[0] - a[0], dz = c[1] - a[1], len = Math.hypot(dx, dz) || 1;
    const n: Point2 = [dz / len, -dx / len];
    m.face([[a[0], eave, a[1]], [c[0], eave, c[1]], [ic[0], top, ic[1]], [ia[0], top, ia[1]]], DORAL_RESORT_LOOK.terracotta, facing(n));
  }
  cap(m, inner, top, DORAL_RESORT_LOOK.terracottaDeep, 0.92);
}

/** Draws Trump National Doral Miami Clubhouse overlooking the Blue Monster golf course. */
export function drawDoralClubhouse(m: CitySolids, map: CityMap, b: MapBuilding): number {
  const outer = b.rings[0] ?? [];
  if (outer.length < 3) return b.top;
  const y0 = landmarkBaseY(map, b);
  const frame = landmarkFrame(outer);
  const eave = y0 + m2u(13.8);
  const rise = m2u(5.2);

  walls(m, outer, y0, y0 + m2u(3.8), DORAL_RESORT_LOOK.base);
  walls(m, outer, y0 + m2u(3.8), eave, DORAL_RESORT_LOOK.stucco);
  hipRoof(m, outer, eave, rise, DORAL_RESORT_LOOK.terracotta);

  for (const [idx, e] of edgesOf(outer, 1.5).entries()) {
    band(m, e, y0 + m2u(4.0), 0.16, 0.22, DORAL_RESORT_LOOK.trim);
    band(m, e, y0 + m2u(8.8), 0.14, 0.22, DORAL_RESORT_LOOK.trim);
    band(m, e, eave - 0.26, 0.26, 0.36, DORAL_RESORT_LOOK.trim);
    const bays = Math.max(2, Math.round(e.length / m2u(5.0)));
    const step = e.length / bays;
    for (let i = 0; i <= bays; i++) {
      pilaster(m, e, i * step, y0 + 0.1, eave - y0 - 0.3, 0.22, 0.1, DORAL_RESORT_LOOK.trim);
    }
    for (let i = 0; i < bays; i++) {
      // Ground-floor arched loggia openings and upper Crystal Ballroom tall arched windows.
      opening(m, e, {
        at: (i + 0.5) * step,
        y: y0 + m2u(0.6),
        width: Math.min(step * 0.58, 1.15),
        height: m2u(3.2),
        head: "round",
        glass: illuminated(DORAL_RESORT_LOOK.glass, true),
        frame: DORAL_RESORT_LOOK.trim,
      });
      opening(m, e, {
        at: (i + 0.5) * step,
        y: y0 + m2u(5.0),
        width: Math.min(step * 0.5, 0.95),
        height: m2u(3.3),
        head: "round",
        glass: illuminated(DORAL_RESORT_LOOK.glass, (i + idx) % 2 === 0),
        frame: DORAL_RESORT_LOOK.trim,
      });
      opening(m, e, {
        at: (i + 0.5) * step,
        y: y0 + m2u(9.6),
        width: Math.min(step * 0.5, 0.95),
        height: m2u(3.2),
        head: "round",
        glass: illuminated(DORAL_RESORT_LOOK.glass, (i + idx + 1) % 2 === 0),
        frame: DORAL_RESORT_LOOK.trim,
      });
    }
  }

  // Central Mediterranean belvedere cupola crowning the clubhouse roof.
  const cupBase = eave + rise - 0.3;
  const cupR = m2u(4.0);
  const cupSq = polygon(frame.cx, frame.cz, cupR, 4, frame.yaw + Math.PI / 4);
  prism(m, cupSq, cupBase, cupBase + m2u(2.8), DORAL_RESORT_LOOK.stucco, DORAL_RESORT_LOOK.terracotta);
  colonnade(m, frame.cx, frame.cz, cupR * 0.85, 4, cupBase, m2u(2.6), 0.2, DORAL_RESORT_LOOK.trim, frame.yaw + Math.PI / 4);
  hipRoof(m, cupSq, cupBase + m2u(2.8), m2u(2.2), DORAL_RESORT_LOOK.terracotta);
  lathe(m, frame.cx, frame.cz, [[0.18, cupBase + m2u(5.0)], [0.03, cupBase + m2u(6.4)]], 6, DORAL_RESORT_LOOK.gold);

  return cupBase + m2u(6.4);
}

/** Draws Legends Ballroom (the G20 plenary hall) at Trump National Doral. */
export function drawDoralBallroom(m: CitySolids, map: CityMap, b: MapBuilding): number {
  const outer = b.rings[0] ?? [];
  if (outer.length < 3) return b.top;
  const y0 = landmarkBaseY(map, b);
  const frame = landmarkFrame(outer);
  const eave = y0 + m2u(13.2);
  const roofRise = m2u(4.6);

  walls(m, outer, y0, y0 + m2u(2.6), DORAL_RESORT_LOOK.base);
  walls(m, outer, y0 + m2u(2.6), eave, DORAL_RESORT_LOOK.stucco);
  drawTerracottaMansard(m, outer, frame.cx, frame.cz, eave, roofRise);

  for (const [idx, e] of edgesOf(outer, 2.0).entries()) {
    band(m, e, y0, m2u(0.9), 0.14, DORAL_RESORT_LOOK.base);
    band(m, e, y0 + m2u(6.8), 0.16, 0.18, DORAL_RESORT_LOOK.trim);
    band(m, e, eave - 0.3, 0.3, 0.4, DORAL_RESORT_LOOK.trim);
    const bays = Math.max(2, Math.round(e.length / m2u(6.4)));
    const step = e.length / bays;
    for (let i = 0; i <= bays; i++) {
      pilaster(m, e, i * step, y0 + m2u(0.9), eave - y0 - m2u(1.2), 0.26, 0.12, DORAL_RESORT_LOOK.trim);
    }
    for (let i = 0; i < bays; i++) {
      // Grand arched ballroom windows illuminating the G20 plenary hall.
      opening(m, e, {
        at: (i + 0.5) * step,
        y: y0 + m2u(1.4),
        width: Math.min(step * 0.54, 1.35),
        height: m2u(5.0),
        head: "round",
        glass: illuminated(DORAL_RESORT_LOOK.glass, true),
        frame: DORAL_RESORT_LOOK.trim,
      });
      opening(m, e, {
        at: (i + 0.5) * step,
        y: y0 + m2u(7.6),
        width: Math.min(step * 0.48, 1.15),
        height: m2u(4.2),
        head: "round",
        glass: illuminated(DORAL_RESORT_LOOK.glass, (i + idx) % 2 === 0),
        frame: DORAL_RESORT_LOOK.trim,
      });
    }
  }

  // Raised central ballroom clerestory roof lantern crowned in terracotta and gold trim.
  const clBase = eave + roofRise - 0.15;
  const clTop = clBase + m2u(3.0);
  const clRing = insetRing(outer, frame.cx, frame.cz, 0.46);
  prism(m, clRing, clBase, clTop, DORAL_RESORT_LOOK.stucco, DORAL_RESORT_LOOK.terracottaDeep);
  for (const e of edgesOf(clRing, 1.5)) {
    band(m, e, clTop - 0.18, 0.18, 0.22, DORAL_RESORT_LOOK.gold);
  }
  drawTerracottaMansard(m, clRing, frame.cx, frame.cz, clTop, m2u(2.8));

  return clTop + m2u(2.8);
}

/** Draws The Trump Spa at Doral in matching white Mediterranean stucco with terracotta roof. */
export function drawDoralSpa(m: CitySolids, map: CityMap, b: MapBuilding): number {
  const outer = b.rings[0] ?? [];
  if (outer.length < 3) return b.top;
  const y0 = landmarkBaseY(map, b);
  const frame = landmarkFrame(outer);
  const eave = y0 + m2u(11.4);
  const rise = m2u(4.0);

  walls(m, outer, y0, eave, DORAL_RESORT_LOOK.stucco);
  drawTerracottaMansard(m, outer, frame.cx, frame.cz, eave, rise);

  for (const [idx, e] of edgesOf(outer, 2.0).entries()) {
    band(m, e, eave - 0.24, 0.24, 0.3, DORAL_RESORT_LOOK.trim);
    const bays = Math.max(2, Math.round(e.length / m2u(5.8)));
    const step = e.length / bays;
    for (let i = 0; i < bays; i++) {
      opening(m, e, {
        at: (i + 0.5) * step,
        y: y0 + m2u(1.4),
        width: Math.min(step * 0.5, 1.05),
        height: m2u(4.2),
        head: "round",
        glass: illuminated(DORAL_RESORT_LOOK.glass, (i + idx) % 2 === 0),
        frame: DORAL_RESORT_LOOK.trim,
      });
    }
  }
  return eave + rise;
}
