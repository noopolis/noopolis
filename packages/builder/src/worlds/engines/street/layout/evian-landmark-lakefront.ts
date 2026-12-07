// Lakefront and resort landmarks of Evian-les-Bains:
// - Palais Lumiere (1900-1902, Ernest Brunnarius): warm ochre & cream Belle Epoque former thermal hall
//   on Quai Besson with faience frieze, twin side pavilions and its iconic 30-metre dome (International Press Centre).
// - Casino d'Evian (1912, Jean-Albert Hebrard): cream Belle Epoque lakefront casino with arched windows and central dome.
// - Hotel Ermitage: Anglo-Norman / Savoyard timber-and-stone resort hotel above Hotel Royal.
import { illuminated, type CitySolids } from "../../../shared/layout/city-solids.ts";
import { inFootprint } from "../../../shared/layout/footprint-geometry.ts";
import {
  band, cap, colonnade, edgesOf, hipRoof, landmarkBaseY, landmarkFrame, lathe, opening,
  pilaster, polygon, prism, retainingPlinth, ridgeRoof, walls,
} from "./city-landmark-kit.ts";
import type { CityMap, MapBuilding } from "./city-map-data.ts";
import { CITY_UNIT } from "./city-map-format.ts";
import { EVIAN_ROYAL_LOOK } from "./evian-landmark-hotel-royal.ts";

const m2u = (m: number): number => m / CITY_UNIT;

export const PALAIS_LUMIERE_LOOK = {
  wall: "#ead8ad",
  stone: "#f4ede0",
  frieze: "#4a7a99",
  trim: "#dfd4be",
  slate: "#445261",
  copper: "#4f746d",
  gold: "#d8b868",
  glass: "#384b5c",
} as const;

export const CASINO_LOOK = {
  wall: "#f0e8d8",
  base: "#ddd4c2",
  trim: "#e6dfd0",
  slate: "#45515e",
  copper: "#4d786f",
  gold: "#d4b464",
  glass: "#394858",
} as const;

export const ERMITAGE_LOOK = {
  wall: "#efe5d2",
  base: "#cfc4b2",
  timber: "#6e4b30",
  roof: "#7e4936",
  slate: "#4a535e",
  trim: "#e5dac6",
  glass: "#3c4a56",
} as const;

/** Draws Palais Lumiere on Quai Besson with its reconstructed 30 m Belle Epoque dome and twin side towers. */
export function drawPalaisLumiere(m: CitySolids, map: CityMap, b: MapBuilding): number {
  const outer = b.rings[0] ?? [];
  if (outer.length < 3) return b.top;
  const y0 = landmarkBaseY(map, b);
  retainingPlinth(m, map, outer, y0, EVIAN_ROYAL_LOOK.plinth);

  const frame = landmarkFrame(outer);
  const eave = y0 + m2u(14.0);
  walls(m, outer, y0, y0 + m2u(3.2), PALAIS_LUMIERE_LOOK.stone);
  walls(m, outer, y0 + m2u(3.2), eave, PALAIS_LUMIERE_LOOK.wall);
  cap(m, outer, eave, PALAIS_LUMIERE_LOOK.slate, 0.88);

  for (const [idx, e] of edgesOf(outer, 1.5).entries()) {
    band(m, e, y0, m2u(1.0), 0.12, PALAIS_LUMIERE_LOOK.stone);
    band(m, e, y0 + m2u(12.2), 0.24, 0.14, PALAIS_LUMIERE_LOOK.frieze);
    band(m, e, eave - 0.26, 0.26, 0.28, PALAIS_LUMIERE_LOOK.stone);
    const bays = Math.max(1, Math.round(e.length / m2u(5.0)));
    const step = e.length / bays;
    for (let i = 0; i <= bays; i++) {
      pilaster(m, e, i * step, y0 + m2u(3.2), m2u(10.4), 0.22, 0.1, PALAIS_LUMIERE_LOOK.stone);
    }
    for (let i = 0; i < bays; i++) {
      opening(m, e, {
        at: (i + 0.5) * step,
        y: y0 + m2u(3.8),
        width: Math.min(step * 0.52, 1.05),
        height: m2u(7.4),
        head: "round",
        glass: illuminated(PALAIS_LUMIERE_LOOK.glass, (i + idx) % 2 === 0),
        frame: PALAIS_LUMIERE_LOOK.stone,
      });
    }
  }

  // Twin side bell pavilions at the east and west ends of the facade.
  for (const side of [-0.72, 0.72]) {
    const [px, pz] = frame.at(frame.halfU * side, 0);
    if (!inFootprint([px, pz], [outer])) continue;
    const tower = polygon(px, pz, m2u(4.4), 4, frame.yaw + Math.PI / 4);
    prism(m, tower, eave - 0.2, eave + m2u(5.5), PALAIS_LUMIERE_LOOK.stone, PALAIS_LUMIERE_LOOK.slate);
    hipRoof(m, tower, eave + m2u(5.5), m2u(4.0), PALAIS_LUMIERE_LOOK.slate);
  }

  // Iconic 30-metre central dome rising on a square base & colonnaded octagonal drum.
  const cx = frame.cx, cz = frame.cz;
  const baseSq = polygon(cx, cz, m2u(8.2), 4, frame.yaw + Math.PI / 4);
  const drumBase = eave + m2u(4.2);
  prism(m, baseSq, eave - 0.2, drumBase, PALAIS_LUMIERE_LOOK.stone, PALAIS_LUMIERE_LOOK.trim);
  for (const e of edgesOf(baseSq)) {
    band(m, e, drumBase - 0.22, 0.22, 0.24, PALAIS_LUMIERE_LOOK.frieze);
    opening(m, e, {
      at: e.length / 2,
      y: eave + 0.3,
      width: Math.min(e.length * 0.45, 1.6),
      height: m2u(3.0),
      head: "round",
      glass: illuminated(PALAIS_LUMIERE_LOOK.glass, true),
      frame: PALAIS_LUMIERE_LOOK.stone,
    });
  }
  const rDrum = m2u(6.4);
  const drumTop = drumBase + m2u(4.2);
  colonnade(m, cx, cz, rDrum, 8, drumBase, m2u(4.0), 0.2, PALAIS_LUMIERE_LOOK.stone, frame.yaw + Math.PI / 8);
  lathe(m, cx, cz, [[rDrum * 0.78, drumBase], [rDrum * 0.78, drumTop]], 8, PALAIS_LUMIERE_LOOK.glass, frame.yaw + Math.PI / 8);
  const domeTop = drumTop + m2u(8.4);
  lathe(
    m,
    cx,
    cz,
    [
      [rDrum * 1.04, drumTop],
      [rDrum * 0.98, drumTop + m2u(2.6)],
      [rDrum * 0.76, drumTop + m2u(5.6)],
      [rDrum * 0.40, drumTop + m2u(7.6)],
      [rDrum * 0.16, domeTop],
    ],
    12,
    PALAIS_LUMIERE_LOOK.copper,
    frame.yaw,
  );
  const finialTop = domeTop + m2u(3.8);
  lathe(
    m,
    cx,
    cz,
    [
      [m2u(1.4), domeTop],
      [m2u(1.1), domeTop + m2u(1.8)],
      [0.14, domeTop + m2u(2.5)],
      [0.03, finialTop],
    ],
    8,
    PALAIS_LUMIERE_LOOK.gold,
  );

  return finialTop;
}

/** Draws Casino d'Evian on the lakefront promenade with its Belle Epoque rotunda dome. */
export function drawCasinoEvian(m: CitySolids, map: CityMap, b: MapBuilding): number {
  const outer = b.rings[0] ?? [];
  if (outer.length < 3) return b.top;
  const y0 = landmarkBaseY(map, b);
  retainingPlinth(m, map, outer, y0, EVIAN_ROYAL_LOOK.plinth);

  const frame = landmarkFrame(outer);
  const eave = y0 + m2u(13.2);
  walls(m, outer, y0, y0 + m2u(3.0), CASINO_LOOK.base);
  walls(m, outer, y0 + m2u(3.0), eave, CASINO_LOOK.wall);
  cap(m, outer, eave, CASINO_LOOK.slate, 0.9);

  for (const [idx, e] of edgesOf(outer, 1.8).entries()) {
    band(m, e, eave - 0.24, 0.24, 0.26, CASINO_LOOK.trim);
    const bays = Math.max(1, Math.round(e.length / m2u(5.4)));
    const step = e.length / bays;
    for (let i = 0; i < bays; i++) {
      opening(m, e, {
        at: (i + 0.5) * step,
        y: y0 + m2u(3.4),
        width: Math.min(step * 0.5, 1.0),
        height: m2u(6.8),
        head: "round",
        glass: illuminated(CASINO_LOOK.glass, (i + idx) % 2 === 0),
        frame: CASINO_LOOK.trim,
      });
    }
  }

  // Grand Belle Epoque central copper-slate rotunda dome.
  const cx = frame.cx, cz = frame.cz;
  const r = Math.min(frame.halfU, frame.halfV) * 0.48;
  const drumTop = eave + m2u(4.0);
  lathe(m, cx, cz, [[r, eave], [r, drumTop]], 12, CASINO_LOOK.wall);
  const domeTop = drumTop + m2u(7.5);
  lathe(
    m,
    cx,
    cz,
    [
      [r * 1.04, drumTop],
      [r * 0.92, drumTop + m2u(2.6)],
      [r * 0.62, drumTop + m2u(5.4)],
      [r * 0.22, domeTop],
    ],
    12,
    CASINO_LOOK.copper,
  );
  lathe(m, cx, cz, [[r * 0.22, domeTop], [0.1, domeTop + m2u(2.4)], [0.02, domeTop + m2u(3.2)]], 8, CASINO_LOOK.gold);
  return domeTop + m2u(3.2);
}

/** Draws Hotel Ermitage on the upper Evian Resort hillside in Anglo-Norman / Savoyard resort style. */
export function drawHotelErmitage(m: CitySolids, map: CityMap, b: MapBuilding): number {
  const outer = b.rings[0] ?? [];
  if (outer.length < 3) return b.top;
  const y0 = landmarkBaseY(map, b);
  retainingPlinth(m, map, outer, y0, EVIAN_ROYAL_LOOK.plinth);

  const eave = y0 + m2u(13.5);
  const rise = m2u(6.2);
  walls(m, outer, y0, y0 + m2u(3.5), ERMITAGE_LOOK.base);
  walls(m, outer, y0 + m2u(3.5), eave, ERMITAGE_LOOK.wall);
  ridgeRoof(m, outer, eave, rise, ERMITAGE_LOOK.roof, ERMITAGE_LOOK.wall, ERMITAGE_LOOK.timber);

  for (const [idx, e] of edgesOf(outer, 1.8).entries()) {
    band(m, e, y0 + m2u(3.5), 0.16, 0.22, ERMITAGE_LOOK.timber);
    band(m, e, y0 + m2u(8.2), 0.14, 0.26, ERMITAGE_LOOK.timber);
    band(m, e, eave - 0.2, 0.2, 0.28, ERMITAGE_LOOK.timber);
    const bays = Math.max(1, Math.round(e.length / m2u(5.2)));
    const step = e.length / bays;
    for (let i = 0; i < bays; i++) {
      for (const [row, sill] of [[0, m2u(4.1)], [1, m2u(8.9)]] as const) {
        opening(m, e, {
          at: (i + 0.5) * step,
          y: y0 + sill,
          width: Math.min(step * 0.46, 0.8),
          height: m2u(3.0),
          head: "square",
          glass: illuminated(ERMITAGE_LOOK.glass, (i * 3 + row + idx) % 3 === 0),
          frame: ERMITAGE_LOOK.trim,
        });
      }
    }
  }
  return eave + rise;
}
