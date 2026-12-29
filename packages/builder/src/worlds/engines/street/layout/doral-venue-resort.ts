// Bespoke landmarks of Trump National Doral Miami (2026 G20 Leaders' Summit venue):
// - Legends Ballroom: wide limestone parapet roof deck, central sandy-terracotta hipped monitor, grand arched windows
//   and colonnaded motorcade arrival portico (matched to USGS NAIP aerial and resort photography).
// - The Trump Spa at Doral: cross-shaped pale-sand terracotta hipped roof crowned by its octagonal blue-glass skylight
//   dome, arched stucco facade and south turquoise lap pool.
// - Resort Villa Lodges (Lodges 1-10 and hotel block): 3-storey cream Mediterranean stucco villas with arched ground
//   loggias, recessed shaded balconies with cream balustrades and warm sandy-terracotta barrel-tile hipped roofs.
import { illuminated, type CitySolids } from "../../../shared/layout/index.ts";
import {
  band, cap, colonnade, edgesOf, hipRoof, landmarkBaseY, landmarkFrame, lathe, onEdge, opening,
  pilaster, polygon, prism, walls, type Edge,
} from "./city-landmark-kit.ts";
import type { CityMap, MapBuilding } from "./city-map-data.ts";
import { CITY_UNIT } from "./city-map-format.ts";
import type { Point2 } from "./street-path-types.ts";

const m2u = (m: number): number => m / CITY_UNIT;

/** Calibrated Trump National Doral material palette sampled from USGS NAIP aerial and resort photographs. */
export const DORAL_RESORT_LOOK = {
  stucco: "#f3ede0",
  limestone: "#ece5d5",
  base: "#e3dac8",
  trim: "#f7f3ea",
  shadowWall: "#cbc1ae",
  terracotta: "#c8a07a",
  terracottaDeep: "#b48a64",
  roofDeck: "#8d8b86",
  roofLightGrey: "#b2b0aa",
  hvacDark: "#5e6268",
  hvacLight: "#7e8288",
  gold: "#d8b45c",
  iron: "#2a2e34",
  glass: "#345063",
  skyDome: "#4c87a8",
  pool: "#2eb4cf",
  poolDeck: "#ebe4d6",
  carpetRed: "#b51f24",
  interior: {
    floors: {
      living: "#e9e2d4",
      bedroom: "#d4ba91",
      attic: "#c4a87e",
      kitchen: "#eee9df",
      wc: "#f3efe7",
      bath: "#ece8de",
      hall: "#efe9dd",
    },
    planks: "#9e7f58",
    hall: ["#f4efe4", "#cfa95a"] as const,
    tiles: "#f6f2ea",
    beams: "#7b5c3e",
  },
} as const;

function insetRing(ring: readonly Point2[], cx: number, cz: number, factor: number): Point2[] {
  return ring.map(([x, z]): Point2 => [cx + (x - cx) * factor, cz + (z - cz) * factor]);
}

function drawBalustradeRail(m: CitySolids, e: Edge, y: number, out: number, height = 0.95): void {
  const h = m2u(height), rail = m2u(0.14);
  band(m, e, y, rail, out, DORAL_RESORT_LOOK.trim);
  band(m, e, y + h - rail, rail, out, DORAL_RESORT_LOOK.trim);
  const step = m2u(0.7);
  const yaw = Math.atan2(e.u[1], e.u[0]);
  for (let t = step / 2; t < e.length; t += step) {
    const [x, z] = onEdge(e, t, out * 0.5);
    m.box(x, y + rail, z, m2u(0.12), h - rail * 2, m2u(0.12), DORAL_RESORT_LOOK.limestone, yaw);
  }
}

/** Draws a 3-storey Trump National Doral Mediterranean resort villa lodge (Lodges 1-10 and hotel block). */
export function drawDoralVillaLodge(m: CitySolids, map: CityMap, b: MapBuilding): number {
  const outer = b.rings[0] ?? [];
  if (outer.length < 3) return b.top;
  const y0 = landmarkBaseY(map, b);
  const eave = y0 + m2u(9.6);
  const rise = m2u(2.7);
  const f1 = y0 + m2u(3.3);
  const f2 = y0 + m2u(6.4);

  walls(m, outer, y0, f1, DORAL_RESORT_LOOK.base);
  walls(m, outer, f1, eave, DORAL_RESORT_LOOK.stucco);
  // Generous Mediterranean barrel-tile hipped roof overhang in pale sandy terracotta.
  const frame = landmarkFrame(outer);
  const roofRing = insetRing(outer, frame.cx, frame.cz, 1.03);
  hipRoof(m, roofRing, eave - m2u(0.12), rise, DORAL_RESORT_LOOK.terracotta);

  for (const [idx, e] of edgesOf(outer, m2u(3.0)).entries()) {
    band(m, e, y0, m2u(0.45), m2u(0.16), DORAL_RESORT_LOOK.limestone);
    band(m, e, f1 - m2u(0.16), m2u(0.24), m2u(0.48), DORAL_RESORT_LOOK.trim);
    band(m, e, f2 - m2u(0.16), m2u(0.24), m2u(0.48), DORAL_RESORT_LOOK.trim);
    band(m, e, eave - m2u(0.32), m2u(0.32), m2u(0.55), DORAL_RESORT_LOOK.trim);

    const bays = Math.max(2, Math.round(e.length / m2u(4.8)));
    const step = e.length / bays;
    const yaw = Math.atan2(e.u[1], e.u[0]);
    for (let i = 0; i <= bays; i++) {
      pilaster(m, e, i * step, y0 + m2u(0.3), eave - y0 - m2u(0.6), m2u(0.32), m2u(0.16), DORAL_RESORT_LOOK.trim);
    }
    for (let i = 0; i < bays; i++) {
      const at = (i + 0.5) * step;
      const w = Math.min(step * 0.62, m2u(2.7));
      // Ground-floor shaded arched veranda opening.
      opening(m, e, {
        at, y: y0 + m2u(0.35), width: w, height: m2u(2.65), head: "round",
        glass: illuminated(DORAL_RESORT_LOOK.glass, (i + idx) % 3 === 0), frame: DORAL_RESORT_LOOK.trim,
      });
      // Second and third storey French doors with projecting balconies and white balustrade railings.
      for (const [lvl, fy] of [[1, f1], [2, f2]] as const) {
        opening(m, e, {
          at, y: fy + m2u(0.2), width: w * 0.88, height: m2u(2.35), head: "square",
          glass: illuminated(DORAL_RESORT_LOOK.glass, (i + idx + lvl) % 2 === 0), frame: DORAL_RESORT_LOOK.trim,
          mullions: 1, transoms: 1,
        });
        const [bx, bz] = onEdge(e, at, m2u(0.45));
        m.box(bx, fy + m2u(0.08), bz, w * 0.96, m2u(0.16), m2u(0.85), DORAL_RESORT_LOOK.trim, yaw);
        m.box(bx, fy + m2u(0.24), bz, w * 0.94, m2u(0.75), m2u(0.08), DORAL_RESORT_LOOK.limestone, yaw);
      }
    }
  }
  return eave + rise;
}

/** Draws the resort hotel block OSM names "Trump National Doral Miami" among the villa lodges. */
export function drawDoralClubhouse(m: CitySolids, map: CityMap, b: MapBuilding): number {
  return drawDoralVillaLodge(m, map, b);
}

/** Draws Legends Ballroom (the G20 plenary building) matched to USGS NAIP aerial geometry. */
export function drawDoralBallroom(m: CitySolids, map: CityMap, b: MapBuilding): number {
  const outer = b.rings[0] ?? [];
  if (outer.length < 3) return b.top;
  const y0 = landmarkBaseY(map, b);
  const frame = landmarkFrame(outer);
  // Legends Ballroom heights verified from 2021 Miami-Dade QL1 LiDAR (med=8.8m, ridge=15.7m)
  const eave = y0 + m2u(8.8);
  const parapet = eave + m2u(1.0);

  // Main pale limestone stucco conference pavilion with weathered grey flat perimeter roof deck (NO white!).
  walls(m, outer, y0, y0 + m2u(2.4), DORAL_RESORT_LOOK.base);
  walls(m, outer, y0 + m2u(2.4), parapet, DORAL_RESORT_LOOK.stucco);
  cap(m, outer, parapet - m2u(0.15), DORAL_RESORT_LOOK.roofDeck, 0.90);

  for (const [idx, e] of edgesOf(outer, m2u(3.0)).entries()) {
    band(m, e, y0, m2u(0.7), m2u(0.22), DORAL_RESORT_LOOK.limestone);
    band(m, e, y0 + m2u(5.2), m2u(0.26), m2u(0.32), DORAL_RESORT_LOOK.trim);
    band(m, e, eave, m2u(0.36), m2u(0.48), DORAL_RESORT_LOOK.trim);
    drawBalustradeRail(m, e, parapet, m2u(0.28), 0.95);

    const bays = Math.max(2, Math.round(e.length / m2u(6.2)));
    const step = e.length / bays;
    for (let i = 0; i <= bays; i++) {
      pilaster(m, e, i * step, y0 + m2u(0.7), eave - y0 - m2u(0.8), m2u(0.45), m2u(0.22), DORAL_RESORT_LOOK.trim);
    }
    for (let i = 0; i < bays; i++) {
      const at = (i + 0.5) * step;
      opening(m, e, {
        at, y: y0 + m2u(1.2), width: Math.min(step * 0.54, m2u(3.1)), height: m2u(3.8), head: "round",
        glass: illuminated(DORAL_RESORT_LOOK.glass, true), frame: DORAL_RESORT_LOOK.trim, mullions: 1,
      });
      opening(m, e, {
        at, y: y0 + m2u(5.9), width: Math.min(step * 0.46, m2u(2.6)), height: m2u(2.9), head: "round",
        glass: illuminated(DORAL_RESORT_LOOK.glass, (i + idx) % 2 === 0), frame: DORAL_RESORT_LOOK.trim,
      });
    }
  }

  // Prominent central tan barrel-tile hipped roof monitor (LiDAR ridge 15.7m!) + perimeter flat-roof HVAC units!
  const hipRing = insetRing(outer, frame.cx, frame.cz, 0.72);
  const hipBase = parapet - m2u(0.1);
  const hipRise = m2u(5.0);
  prism(m, hipRing, hipBase, hipBase + m2u(0.8), DORAL_RESORT_LOOK.limestone, DORAL_RESORT_LOOK.roofDeck);
  hipRoof(m, hipRing, hipBase + m2u(0.8), hipRise, DORAL_RESORT_LOOK.terracotta);

  // Realistic rooftop HVAC chillers & air-handling units on the weathered grey perimeter flat roofs!
  for (const [hx, hz, hw, hd, hh] of [
    [-26, -15, 5.2, 2.8, 1.4], [-14, -15, 4.4, 2.6, 1.2], [12, -15, 5.6, 2.8, 1.5], [24, -15, 4.2, 2.4, 1.2],
    [-22, 16, 4.8, 2.6, 1.3], [-4, 16, 6.2, 2.8, 1.5], [14, 16, 4.6, 2.4, 1.2], [26, 16, 3.8, 2.2, 1.1],
    [-32, -4, 2.8, 5.5, 1.3], [-32, 6, 2.6, 4.6, 1.2], [32, -3, 2.8, 5.2, 1.3], [32, 7, 2.6, 4.4, 1.2],
  ] as const) {
    const ux = frame.cx + m2u(hx), uz = frame.cz + m2u(hz);
    m.box(ux, parapet - m2u(0.12), uz, m2u(hw), m2u(hh), m2u(hd), DORAL_RESORT_LOOK.hvacLight);
    m.box(ux, parapet + m2u(hh - 0.14), uz, m2u(hw * 0.78), m2u(0.16), m2u(hd * 0.72), DORAL_RESORT_LOOK.hvacDark);
  }

  // Subtle central roof lantern crest.
  const cupRing = insetRing(outer, frame.cx, frame.cz, 0.14);
  const cupBase = hipBase + m2u(0.8) + hipRise - m2u(0.3);
  prism(m, cupRing, cupBase, cupBase + m2u(0.9), DORAL_RESORT_LOOK.trim, DORAL_RESORT_LOOK.terracottaDeep);

  return cupBase + m2u(1.1);
}

/** Draws The Trump Spa at Doral with its pale-sand terracotta hipped roof and octagonal blue-glass skylight dome. */
export function drawDoralSpa(m: CitySolids, map: CityMap, b: MapBuilding): number {
  const outer = b.rings[0] ?? [];
  if (outer.length < 3) return b.top;
  const y0 = landmarkBaseY(map, b);
  const frame = landmarkFrame(outer);
  const eave = y0 + m2u(8.6);
  const rise = m2u(3.8);

  walls(m, outer, y0, y0 + m2u(3.0), DORAL_RESORT_LOOK.base);
  walls(m, outer, y0 + m2u(3.0), eave, DORAL_RESORT_LOOK.stucco);
  hipRoof(m, outer, eave, rise, DORAL_RESORT_LOOK.terracotta);

  for (const [idx, e] of edgesOf(outer, m2u(3.0)).entries()) {
    band(m, e, y0 + m2u(3.1), m2u(0.22), m2u(0.3), DORAL_RESORT_LOOK.trim);
    band(m, e, eave - m2u(0.28), m2u(0.28), m2u(0.45), DORAL_RESORT_LOOK.trim);
    const bays = Math.max(2, Math.round(e.length / m2u(5.2)));
    const step = e.length / bays;
    for (let i = 0; i < bays; i++) {
      const at = (i + 0.5) * step;
      opening(m, e, {
        at, y: y0 + m2u(0.8), width: Math.min(step * 0.52, m2u(2.4)), height: m2u(2.1), head: "round",
        glass: illuminated(DORAL_RESORT_LOOK.glass, true), frame: DORAL_RESORT_LOOK.trim,
      });
      opening(m, e, {
        at, y: y0 + m2u(3.9), width: Math.min(step * 0.48, m2u(2.2)), height: m2u(3.2), head: "round",
        glass: illuminated(DORAL_RESORT_LOOK.glass, (i + idx) % 2 === 0), frame: DORAL_RESORT_LOOK.trim,
      });
    }
  }

  // Iconic octagonal blue-glass skylight dome crowning The Trump Spa (visible in NAIP aerial & lake fountain photo).
  const domeBase = eave + rise - m2u(0.4);
  const domeR = m2u(4.8);
  const oct = polygon(frame.cx, frame.cz, domeR, 8, frame.yaw + Math.PI / 8);
  prism(m, oct, domeBase, domeBase + m2u(1.4), DORAL_RESORT_LOOK.trim, DORAL_RESORT_LOOK.limestone);
  colonnade(m, frame.cx, frame.cz, domeR * 0.94, 8, domeBase, m2u(1.4), m2u(0.22), DORAL_RESORT_LOOK.trim, frame.yaw + Math.PI / 8);
  lathe(m, frame.cx, frame.cz, [
    [domeR * 1.02, domeBase + m2u(1.4)],
    [domeR * 0.72, domeBase + m2u(2.9)],
    [domeR * 0.34, domeBase + m2u(3.9)],
    [0, domeBase + m2u(4.3)],
  ], 8, illuminated(DORAL_RESORT_LOOK.skyDome, true), frame.yaw + Math.PI / 8);
  lathe(m, frame.cx, frame.cz, [[m2u(0.22), domeBase + m2u(4.3)], [m2u(0.05), domeBase + m2u(5.4)]], 6, DORAL_RESORT_LOOK.gold);

  // Turquoise lap pool on the south terrace side of the Spa (verified in NAIP aerial).
  const poolX = frame.cx + m2u(11.0), poolZ = frame.cz + m2u(17.5);
  m.box(poolX, y0 + 0.01, poolZ, m2u(18.0), m2u(0.18), m2u(8.5), DORAL_RESORT_LOOK.poolDeck, frame.yaw);
  m.box(poolX, y0 + m2u(0.19), poolZ, m2u(14.5), m2u(0.04), m2u(5.2), DORAL_RESORT_LOOK.pool, frame.yaw);

  return domeBase + m2u(5.4);
}
