// A houseboat's hull on water sunk below the street (city-canal-level.ts): a dark steel or painted band round its
// outline from just under the water up to the deck its cabin stands on. Where the water lies flush with the street the
// houseboat stays a plain cabin on the water.
import type { Point2 } from "../../../shared/layout/index.ts";
import { canalDrop, HULL, waterLevel } from "../layout/city-canal-level.ts";
import { rgb, wallLight, type BackdropSink } from "./city-backdrop-sink.ts";

const HULLS = ["#1d2126", "#1f2b3a", "#24382c", "#4a1f1d", "#2b2b2b"].map(rgb);
// How far under the water the hull reaches.
const DRAUGHT = 0.03;

/** The hull under a houseboat's cabin outline, its colour picked by the boat's seed. */
export function drawHull(sink: BackdropSink, ring: readonly Point2[], seed: number, city: string): void {
  if (canalDrop(city) <= 0 || ring.length < 3) return;
  const level = waterLevel(city), deck = level + HULL, color = HULLS[seed % HULLS.length]!;
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i]!, b = ring[(i + 1) % ring.length]!, len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (len < 1e-4) continue;
    const light = wallLight((b[1] - a[1]) / len, -(b[0] - a[0]) / len);
    sink.quad([a[0], level - DRAUGHT, a[1]], [b[0], level - DRAUGHT, b[1]], [b[0], deck, b[1]], [a[0], deck, a[1]], color, light);
  }
}
