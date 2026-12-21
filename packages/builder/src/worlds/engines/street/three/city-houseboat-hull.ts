// A houseboat's hull on water sunk below the street (city-canal-level.ts): a dark steel or painted band round its
// outline from just under the water up to the deck its cabin stands on, the authored kit's (houseboatKit). The house
// tiles draw its band, one quad per side; its waterline stripe, deck rails and fenders come only with the street detail
// close by, as they would cost the house tiles many times what the hulls themselves do. Where the water lies flush with the
// street the houseboat stays a plain cabin on the water.
import type { Point2 } from "../../../shared/layout/index.ts";
import { houseboatKit } from "../../../shared/three/index.ts";
import { CITY_UNIT } from "../layout/city-map-format.ts";
import { canalDrop, HULL, waterLevel } from "../layout/city-canal-level.ts";
import { rgb, wallLight, type BackdropSink, type Point3 } from "./city-backdrop-sink.ts";

const HULLS = ["#1d2126", "#1f2b3a", "#24382c", "#4a1f1d", "#2b2b2b"].map(rgb);
type Parts = typeof houseboatKit.panel;
// The kit's band in the boat's own colour, and the rest: its waterline stripe and deck rails.
const BAND = houseboatKit.panel.filter((part) => part.paint === "ink"), RAILS = houseboatKit.panel.filter((part) => part.paint !== "ink");
// Fenders hang on sides longer than this (units), at these shares of the side.
const FENDER_SIDE = 3 / CITY_UNIT, FENDERS = [.18, .82];

/** How far (units) a hull's parts stand out from its cabin's outline. */
export const HULL_REACH = Math.max(...[...houseboatKit.panel, ...houseboatKit.fender].flatMap((part) => part.points.map((p) => Math.abs(p[2] ?? 0)))) / CITY_UNIT;

function drawParts(sink: BackdropSink, ring: readonly Point2[], seed: number, city: string, side: (fit: (parts: Parts, center: number, length: number) => void, length: number) => void): void {
  if (canalDrop(city) <= 0 || ring.length < 3) return;
  const level = waterLevel(city), color = HULLS[seed % HULLS.length]!;
  const facing = Math.sign(ring.reduce((area, point, index) => {
    const next = ring[(index + 1) % ring.length]!;
    return area + point[0] * next[1] - next[0] * point[1];
  }, 0)) || 1;
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i]!, b = ring[(i + 1) % ring.length]!, len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (len < 1e-4) continue;
    const dx = (b[0] - a[0]) / len, dz = (b[1] - a[1]) / len, light = wallLight(dz * facing, -dx * facing);
    side((parts, center, length) => {
      for (const part of parts) {
        const tint = part.paint === "ink" ? color : rgb(part.paint);
        const points = part.points.map(([along = 0, up = 0, out = 0]): Point3 => {
          const distance = center + along * length, offset = facing * out / CITY_UNIT;
          return [a[0] + distance * dx + offset * dz, level + HULL * up / .9, a[1] + distance * dz - offset * dx];
        });
        for (const [first, second, third] of part.faces) sink.triangle(points[first!]!, points[second!]!, points[third!]!, tint, light);
      }
    }, len);
  }
}

/** The hull's band under a houseboat's cabin outline, its colour picked by the boat's seed. */
export function drawHull(sink: BackdropSink, ring: readonly Point2[], seed: number, city: string): void {
  drawParts(sink, ring, seed, city, (fit, len) => fit(BAND, len / 2, len));
}

/** The hull's waterline stripe and deck rails along every side and its fenders on the long ones, for the street detail. */
export function drawHullDetail(sink: BackdropSink, ring: readonly Point2[], seed: number, city: string): void {
  drawParts(sink, ring, seed, city, (fit, len) => {
    fit(RAILS, len / 2, len);
    if (len > FENDER_SIDE) for (const share of FENDERS) fit(houseboatKit.fender, len * share, 1 / CITY_UNIT);
  });
}
