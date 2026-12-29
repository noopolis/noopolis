// Main Entrance Porte-Cochere (OpenStreetMap way 1061778142) and Spa Arrival Canopy (way 640170427) of
// Trump National Doral Miami: grand Florida Italianate limestone drive-through canopy with fluted Corinthian columns
// on stepped plinths, coffered ceiling with warm illuminated brass hanging lanterns, balustraded classical parapet roof,
// terracotta barrel-tile crown, crimson VIP G20 arrival carpet, brass stanchions, and classical urn planters.
import { illuminated, type CitySolids } from "../../../shared/layout/index.ts";
import { band, cap, edgesOf, hipRoof, landmarkBaseY, landmarkFrame, lathe, onEdge, walls, type Edge } from "./city-landmark-kit.ts";
import type { CityMap, MapBuilding } from "./city-map-data.ts";
import { CITY_UNIT } from "./city-map-format.ts";
import { DORAL_RESORT_LOOK as LOOK } from "./doral-venue-resort.ts";

const m2u = (m: number): number => m / CITY_UNIT;
const WARM_STONE = "#f5ecd9", WARM_TRIM = "#faf4e6", WARM_BASE = "#e6d8be";
const BRONZE = "#2e2923", PLANTER_GREEN = "#2b5e27", PLANTER_RED = "#c8242e";

function corinthianColumn(m: CitySolids, x: number, z: number, y0: number, height: number): void {
  const plinthH = m2u(0.75), baseH = m2u(0.32), capH = m2u(0.55);
  const shaftY = y0 + plinthH + baseH, shaftH = Math.max(m2u(1.0), height - plinthH - baseH - capH);
  // Stepped warm Florida limestone plinth.
  m.box(x, y0, z, m2u(1.12), plinthH, m2u(1.12), WARM_BASE);
  m.box(x, y0 + plinthH, z, m2u(0.92), baseH, m2u(0.92), WARM_TRIM);
  // Fluted round column shaft + ornate Corinthian capital.
  lathe(m, x, z, [
    [m2u(0.36), shaftY],
    [m2u(0.34), shaftY + shaftH * 0.5],
    [m2u(0.31), shaftY + shaftH],
  ], 14, WARM_STONE);
  lathe(m, x, z, [
    [m2u(0.32), shaftY + shaftH],
    [m2u(0.46), shaftY + shaftH + capH * 0.65],
    [m2u(0.52), shaftY + shaftH + capH],
  ], 10, WARM_TRIM);
  m.box(x, shaftY + shaftH + capH - m2u(0.1), z, m2u(1.04), m2u(0.16), m2u(1.04), WARM_TRIM);
}

function hangingLantern(m: CitySolids, x: number, z: number, ceilY: number): void {
  const chainH = m2u(0.5), bodyH = m2u(0.62);
  const topY = ceilY - chainH;
  m.box(x, topY, z, m2u(0.05), chainH, m2u(0.05), BRONZE);
  m.box(x, topY - m2u(0.12), z, m2u(0.4), m2u(0.12), m2u(0.4), BRONZE);
  m.box(x, topY - m2u(0.12) - bodyH, z, m2u(0.32), bodyH, m2u(0.32), illuminated("#ffe094", true));
  m.box(x, topY - m2u(0.20) - bodyH, z, m2u(0.26), m2u(0.08), m2u(0.26), BRONZE);
}

function urnPlanter(m: CitySolids, x: number, z: number, y0: number): void {
  m.box(x, y0, z, m2u(0.68), m2u(0.36), m2u(0.68), WARM_BASE);
  lathe(m, x, z, [
    [m2u(0.22), y0 + m2u(0.36)], [m2u(0.42), y0 + m2u(0.96)], [m2u(0.46), y0 + m2u(1.16)], [m2u(0.36), y0 + m2u(1.18)],
  ], 10, WARM_TRIM);
  m.oval(x, y0 + m2u(1.24), z, m2u(0.46), m2u(0.46), PLANTER_GREEN, 10);
  m.oval(x, y0 + m2u(1.44), z, m2u(0.28), m2u(0.28), PLANTER_RED, 8);
}

function parapetBalustrade(m: CitySolids, e: Edge, y: number): void {
  const h = m2u(0.88), rail = m2u(0.14), yaw = Math.atan2(e.u[1], e.u[0]);
  band(m, e, y, rail, m2u(0.26), WARM_TRIM);
  band(m, e, y + h - rail, rail, m2u(0.26), WARM_TRIM);
  const step = m2u(0.65);
  for (let t = step / 2; t < e.length; t += step) {
    const [x, z] = onEdge(e, t, m2u(0.13));
    m.box(x, y + rail, z, m2u(0.1), h - rail * 2, m2u(0.1), WARM_STONE, yaw);
  }
}

/** Draws the grand Main Entrance Porte-Cochere (way 1061778142) of Trump National Doral Miami. */
export function drawDoralPorteCochere(m: CitySolids, map: CityMap, b: MapBuilding): number {
  const outer = b.rings[0] ?? [];
  if (outer.length < 3) return b.top;
  const y0 = landmarkBaseY(map, b);
  const frame = landmarkFrame(outer);
  const clearH = m2u(4.65);
  const fasciaH = m2u(1.15);
  const deckY = y0 + clearH;
  const topY = deckY + fasciaH;

  // Warm travertine arrival pavement cleanly above road grade extending flush to the Clubhouse entrance wall.
  cap(m, outer, y0 + 0.035, "#e6ddc9", 0.96);
  m.box(frame.cx, y0 + 0.03, frame.cz, m2u(22.0), m2u(0.04), m2u(22.0), "#e4dac6", frame.yaw);

  // Vaulted warm limestone entablature + balustraded parapet + pale sandy terracotta hipped roof crown.
  walls(m, outer, deckY, topY, WARM_STONE);
  cap(m, outer, deckY, WARM_BASE, 0.74);
  cap(m, outer, topY, LOOK.roofDeck, 0.94);
  hipRoof(m, outer, topY + m2u(0.05), m2u(2.0), LOOK.terracotta);

  const edges = edgesOf(outer, m2u(2.0));
  const placedCols: [number, number][] = [];
  for (const e of edges) {
    band(m, e, deckY, m2u(0.22), m2u(0.32), WARM_TRIM);
    band(m, e, topY - m2u(0.28), m2u(0.28), m2u(0.45), WARM_TRIM);
    parapetBalustrade(m, e, topY);
    // Single clean Corinthian columns at corners & mid-spans, deduplicated so corners never double up!
    const bays = Math.max(1, Math.round(e.length / m2u(7.5)));
    for (let i = 0; i < bays; i++) {
      const [px, pz] = onEdge(e, (i * e.length) / bays, -m2u(0.55));
      if (placedCols.some(([cx, cz]) => Math.hypot(cx - px, cz - pz) < m2u(1.4))) continue;
      placedCols.push([px, pz]);
      corinthianColumn(m, px, pz, y0, clearH);
    }
  }

  // Warm illuminated bronze hanging lanterns suspended along the coffered porte-cochere ceiling.
  const c = Math.cos(frame.yaw), s = Math.sin(frame.yaw);
  for (const offset of [-m2u(4.4), 0, m2u(4.4)]) {
    hangingLantern(m, frame.cx + c * offset, frame.cz + s * offset, deckY);
  }

  // Crimson VIP G20 arrival red carpet runner, brass stanchions, and urn planters aligned with the clubhouse threshold.
  const nx = -s, nz = c;
  const carpetX = frame.cx - nx * m2u(3.6), carpetZ = frame.cz - nz * m2u(3.6);
  m.box(carpetX, y0 + 0.06, carpetZ, m2u(3.6), m2u(0.03), m2u(7.0), LOOK.carpetRed, frame.yaw);
  for (const side of [-1, 1]) {
    for (const d of [-m2u(2.4), -m2u(0.4), m2u(1.6)]) {
      const sx = carpetX + c * side * m2u(2.0) + nx * d;
      const sz = carpetZ + s * side * m2u(2.0) + nz * d;
      m.box(sx, y0 + 0.05, sz, m2u(0.11), m2u(0.95), m2u(0.11), LOOK.gold);
    }
    // Classical limestone urn planters neatly framing the clubhouse threshold (clear of vehicle lanes!).
    const ux = frame.cx + c * side * m2u(5.2) - nx * m2u(5.6);
    const uz = frame.cz + s * side * m2u(5.2) - nz * m2u(5.6);
    urnPlanter(m, ux, uz, y0);
  }

  return topY + m2u(2.1);
}

/** Draws the Spa arrival canopy (way 640170427) in matching Florida Mediterranean limestone and terracotta. */
export function drawDoralSpaCanopy(m: CitySolids, map: CityMap, b: MapBuilding): number {
  const outer = b.rings[0] ?? [];
  if (outer.length < 3) return b.top;
  const y0 = landmarkBaseY(map, b);
  const clearH = m2u(4.0), fasciaH = m2u(0.95);
  const deckY = y0 + clearH, topY = deckY + fasciaH;

  cap(m, outer, y0 + 0.03, "#e6ddc9", 0.94);
  walls(m, outer, deckY, topY, WARM_STONE);
  cap(m, outer, deckY, WARM_BASE, 0.72);
  hipRoof(m, outer, topY, m2u(1.5), LOOK.terracotta);

  const placed: [number, number][] = [];
  for (const e of edgesOf(outer, m2u(2.0))) {
    band(m, e, topY - m2u(0.22), m2u(0.22), m2u(0.36), WARM_TRIM);
    const [px, pz] = onEdge(e, 0, -m2u(0.45));
    if (placed.some(([cx, cz]) => Math.hypot(cx - px, cz - pz) < m2u(1.4))) continue;
    placed.push([px, pz]);
    corinthianColumn(m, px, pz, y0, clearH);
  }
  return topY + m2u(1.6);
}
