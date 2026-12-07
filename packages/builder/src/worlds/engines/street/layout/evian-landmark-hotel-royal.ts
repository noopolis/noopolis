// Hotel Royal (Evian-les-Bains, 1909, architect Jean-Albert Hebrard): Belle Epoque luxury palace
// perched on the wooded hillside ~101 m above Lake Geneva. Luminous cream-white stucco facade with
// rusticated stone base terrace, carved Tyrolean timber balconies overlooking the lake, regular arched
// French windows, steep dark blue-grey slate mansard roofs with dormers, gilded cresting, central
// pavilion dome and twin wing corner rotundas.
import { illuminated, type CitySolids } from "../../../shared/layout/city-solids.ts";
import { inFootprint } from "../../../shared/layout/footprint-geometry.ts";
import {
  band, cap, edgesOf, facing, landmarkBaseY, landmarkFrame, lathe, opening, pilaster, polygon,
  prism, retainingPlinth, walls, type Edge,
} from "./city-landmark-kit.ts";
import type { CityMap, MapBuilding } from "./city-map-data.ts";
import { CITY_UNIT } from "./city-map-format.ts";
import type { Point2 } from "./street-path-types.ts";

const m2u = (m: number): number => m / CITY_UNIT;

export const EVIAN_ROYAL_LOOK = {
  wall: "#f2ece0",
  base: "#ddd4c2",
  trim: "#e8e1d2",
  plinth: "#a89f8f",
  timber: "#6b4d34",
  balcony: "#5c412c",
  slate: "#3e4956",
  slateLight: "#4c5866",
  copper: "#4e6d68",
  gold: "#d4b464",
  glass: "#394858",
  interior: {
    floors: {
      living: "#c9b89e",
      bedroom: "#b89060",
      attic: "#9f7a52",
      kitchen: "#dfd9cc",
      wc: "#ece8df",
      bath: "#e4e0d6",
      hall: "#dfd6c4",
    },
    planks: "#8b643b",
    hall: ["#efe9dc", "#c4a86e"] as const,
    tiles: "#f2eee4",
    beams: "#6b4c30",
  },
} as const;

const CORNICE = m2u(21.5);
const MANSARD_TOP = m2u(29.0);
const BAY = m2u(5.2);

const WINDOW_ROWS: readonly [sill: number, head: number, headStyle: "round" | "square"][] = [
  [m2u(1.8), m2u(4.9), "round"],
  [m2u(6.4), m2u(9.6), "round"],
  [m2u(11.1), m2u(14.2), "square"],
  [m2u(15.7), m2u(18.8), "square"],
];

// Inset a polygon ring slightly toward its centre for mansard roof upper deck.
function insetRing(ring: readonly Point2[], cx: number, cz: number, factor: number): Point2[] {
  return ring.map(([x, z]): Point2 => [cx + (x - cx) * factor, cz + (z - cz) * factor]);
}

function dressRoyalEdge(m: CitySolids, e: Edge, y0: number, seed: number): void {
  if (e.length < 1.6) return;
  const lakeFacing = e.n[1] < -0.25;
  band(m, e, y0, m2u(1.4), 0.14, EVIAN_ROYAL_LOOK.base);
  band(m, e, y0 + m2u(5.4), 0.16, 0.14, EVIAN_ROYAL_LOOK.trim);
  band(m, e, y0 + m2u(14.8), 0.14, 0.14, EVIAN_ROYAL_LOOK.trim);
  band(m, e, y0 + CORNICE - 0.28, 0.28, 0.34, EVIAN_ROYAL_LOOK.trim);

  // Carved Tyrolean timber balcony ribbons along the lake-facing facade.
  if (lakeFacing && e.length > 2.4) {
    for (const by of [m2u(6.0), m2u(10.7), m2u(15.3)]) {
      band(m, e, y0 + by, 0.12, 0.42, EVIAN_ROYAL_LOOK.timber);
      band(m, e, y0 + by + 0.12, 0.32, 0.08, EVIAN_ROYAL_LOOK.balcony);
    }
  }

  const bays = Math.max(1, Math.round(e.length / BAY));
  const step = e.length / bays;
  for (let i = 0; i <= bays; i++) {
    if (e.length > 4 && i % 2 === 0) {
      pilaster(m, e, i * step, y0 + m2u(1.4), CORNICE - m2u(1.8), 0.2, 0.08, EVIAN_ROYAL_LOOK.trim);
    }
  }
  for (let i = 0; i < bays; i++) {
    WINDOW_ROWS.forEach(([sill, head, headStyle], row) => {
      opening(m, e, {
        at: (i + 0.5) * step,
        y: y0 + sill,
        width: Math.min(step * 0.46, 0.85),
        height: head - sill,
        head: headStyle,
        glass: illuminated(EVIAN_ROYAL_LOOK.glass, (i * 5 + row * 3 + seed) % 3 === 0),
        frame: EVIAN_ROYAL_LOOK.trim,
      });
    });
  }
}

// Draws a Belle Epoque slate pavilion dome with gilded finial cresting.
function drawPavilionDome(m: CitySolids, cx: number, cz: number, radius: number, baseY: number, height: number, yaw: number): void {
  const sq = polygon(cx, cz, radius * 1.12, 4, yaw + Math.PI / 4);
  const drumTop = baseY + height * 0.42;
  prism(m, sq, baseY, drumTop, EVIAN_ROYAL_LOOK.wall, EVIAN_ROYAL_LOOK.slate);
  for (const e of edgesOf(sq)) {
    band(m, e, drumTop - 0.2, 0.2, 0.22, EVIAN_ROYAL_LOOK.trim);
    opening(m, e, {
      at: e.length / 2,
      y: baseY + 0.25,
      width: Math.min(e.length * 0.42, 1.1),
      height: Math.max(0.7, drumTop - baseY - 0.6),
      head: "round",
      glass: illuminated(EVIAN_ROYAL_LOOK.glass, true),
      frame: EVIAN_ROYAL_LOOK.trim,
    });
  }
  const domeTop = baseY + height * 0.86;
  lathe(
    m,
    cx,
    cz,
    [
      [radius * 1.04, drumTop],
      [radius * 0.96, drumTop + (domeTop - drumTop) * 0.35],
      [radius * 0.68, drumTop + (domeTop - drumTop) * 0.72],
      [radius * 0.28, domeTop],
    ],
    8,
    EVIAN_ROYAL_LOOK.slate,
    yaw + Math.PI / 8,
  );
  // Gilded crest lantern & spire finial.
  lathe(
    m,
    cx,
    cz,
    [
      [radius * 0.26, domeTop],
      [radius * 0.22, baseY + height * 0.93],
      [0.06, baseY + height * 0.96],
      [0.01, baseY + height],
    ],
    8,
    EVIAN_ROYAL_LOOK.gold,
  );
}

/** Draws Hotel Royal on its real OSM hillside footprint above Lake Geneva. */
export function drawHotelRoyal(m: CitySolids, map: CityMap, b: MapBuilding): number {
  const outer = b.rings[0] ?? [];
  if (outer.length < 3) return b.top;
  const y0 = landmarkBaseY(map, b);
  retainingPlinth(m, map, outer, y0, EVIAN_ROYAL_LOOK.plinth);

  const frame = landmarkFrame(outer);
  const eaveY = y0 + CORNICE;
  const roofY = y0 + MANSARD_TOP;

  // Rusticated stone base terrace and luminous cream Belle Epoque main body.
  walls(m, outer, y0, y0 + m2u(5.4), EVIAN_ROYAL_LOOK.base);
  walls(m, outer, y0 + m2u(5.4), eaveY, EVIAN_ROYAL_LOOK.wall);

  // Dress major facade edges with arched French windows and lake-facing timber balconies.
  const edges = edgesOf(outer, 1.4);
  edges.forEach((e, idx) => dressRoyalEdge(m, e, y0, idx));

  // Steep Belle Epoque slate mansard roof rising smoothly from the curved palace perimeter.
  const upperRing = insetRing(outer, frame.cx, frame.cz, 0.82);
  for (let i = 0; i < outer.length; i++) {
    const j = (i + 1) % outer.length;
    const a = outer[i]!, c = outer[j]!, ua = upperRing[i]!, uc = upperRing[j]!;
    const dx = c[0] - a[0], dz = c[1] - a[1], len = Math.hypot(dx, dz) || 1;
    const n: Point2 = [dz / len, -dx / len];
    m.face([[a[0], eaveY, a[1]], [c[0], eaveY, c[1]], [uc[0], roofY, uc[1]], [ua[0], roofY, ua[1]]], EVIAN_ROYAL_LOOK.slate, facing(n));
  }
  cap(m, upperRing, roofY, EVIAN_ROYAL_LOOK.slateLight, 0.9);

  // Gilded roof ridge cresting along the long axis.
  m.box(frame.cx, roofY, frame.cz, frame.halfU * 1.1, 0.22, 0.12, EVIAN_ROYAL_LOOK.gold, frame.yaw);

  // Central Belle Epoque crown dome and twin flanking wing domes anchored inside the curved footprint.
  const crownHeight = m2u(10.5);
  const central = inFootprint([frame.cx, frame.cz], [outer]) ? [frame.cx, frame.cz] as Point2 : b.centre;
  drawPavilionDome(m, central[0], central[1], m2u(6.4), roofY - 0.2, crownHeight, frame.yaw);

  for (const side of [-0.52, 0.52]) {
    const cand = frame.at(frame.halfU * side, 0);
    if (inFootprint(cand, [outer])) {
      drawPavilionDome(m, cand[0], cand[1], m2u(4.4), roofY - 0.2, m2u(7.5), frame.yaw);
    }
  }

  return roofY + crownHeight;
}
