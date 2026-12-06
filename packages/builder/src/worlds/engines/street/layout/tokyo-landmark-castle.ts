// Edo Castle / Imperial Palace fortifications: Fushimi Yagura (2-storey keep, 1628), Fujimi Yagura (3-storey corner
// keep, 1659), Otemon Gate (1620/1967) and Sakuradamon Gate (1663). Built from slanted dry-stone ishigaki ramparts,
// crisp white shikkui lime plaster, dark kawara hip-and-gable irimoya roofs with white ridge mortar and dark iron-
// studded timber portals. Inside: hinoki timber guard halls, stone-drop chutes and masugata barbican passages.
import { citySolids, type CitySolids } from "../../../shared/layout/city-solids.ts";
import { inFootprint, orientedBox } from "../../../shared/layout/footprint-geometry.ts";
import type { FloorFixtures, PlaceFrame } from "../../../shared/layout/place-frame.ts";
import { band, cap, edgesOf, hipRoof, opening, walls } from "./amsterdam-landmark-kit.ts";
import type { CityMap, MapBuilding } from "./city-map-data.ts";
import { CITY_UNIT } from "./city-map-format.ts";
import { GROUND_Y } from "./city-map-levels.ts";
import { EDO_CASTLE_LOOK } from "./skin-tokyo-landmarks.ts";
import type { Point2 } from "./street-path-types.ts";

const m2u = (metres: number): number => metres / CITY_UNIT;

function insetRing(ring: readonly Point2[], factor: number): Point2[] {
  let cx = 0, cz = 0;
  for (const [x, z] of ring) [cx, cz] = [cx + x / ring.length, cz + z / ring.length];
  return ring.map(([x, z]): Point2 => [cx + (x - cx) * factor, cz + (z - cz) * factor]);
}

function kawaraTier(m: CitySolids, ring: readonly Point2[], y0: number, y1: number, eaveRise: number): void {
  const L = EDO_CASTLE_LOOK;
  walls(m, ring, y0, y1, L.shikkui);
  for (const e of edgesOf(ring)) {
    band(m, e, y0, 0.16, 0.08, L.timber);
    const count = Math.max(1, Math.floor(e.length / 1.8));
    for (let k = 0; k < count; k++) {
      opening(m, e, {
        at: (k + 0.5) * e.length / count, y: y0 + (y1 - y0) * 0.28,
        width: Math.min(0.7, e.length / count * 0.45), height: (y1 - y0) * 0.44,
        head: "square", glass: L.glass, frame: L.timber, mullions: 2,
      });
    }
  }
  const eaveRing = insetRing(ring, 1.14);
  cap(m, eaveRing, y1 - 0.05, L.timber, 0.72);
  hipRoof(m, eaveRing, y1, eaveRise, L.kawara);
  const { u, v, lo, hi } = orientedBox(ring);
  const midT = (lo[1] + hi[1]) / 2, len = (hi[0] - lo[0]) * 0.62, midS = (lo[0] + hi[0]) / 2;
  const rx = u[0] * midS + v[0] * midT, rz = u[1] * midS + v[1] * midT;
  m.box(rx, y1 + eaveRise - 0.04, rz, Math.max(0.4, len), 0.14, 0.16, L.ridge, Math.atan2(u[1], u[0]));
}

/** Draws a multi-tier Edo Castle corner keep (Fushimi Yagura: 2 tiers, Fujimi Yagura: 3 tiers) atop an ishigaki bastion. */
export function drawEdoYagura(m: CitySolids, _map: CityMap, b: MapBuilding, tiers: 2 | 3): number {
  const L = EDO_CASTLE_LOOK, ring = b.rings[0] ?? [];
  if (ring.length < 3) return GROUND_Y + 4;
  // Sloped dry-stone ishigaki rampart base.
  const baseH = m2u(tiers === 3 ? 6.5 : 5.2);
  const topStone = insetRing(ring, 0.9);
  walls(m, ring, GROUND_Y, GROUND_Y + baseH * 0.55, L.ishigakiDark);
  walls(m, topStone, GROUND_Y + baseH * 0.52, GROUND_Y + baseH, L.ishigaki);
  cap(m, topStone, GROUND_Y + baseH, L.ishigaki, 0.85);
  let y = GROUND_Y + baseH;
  for (let t = 0; t < tiers; t++) {
    const scale = 0.88 - t * 0.16;
    const tierH = m2u(t === 0 ? 4.4 : 3.8);
    const roofRise = m2u(t === tiers - 1 ? 3.4 : 1.7);
    const tierRing = insetRing(ring, scale);
    kawaraTier(m, tierRing, y, y + tierH, roofRise);
    y += tierH + (t === tiers - 1 ? roofRise : roofRise * 0.55);
  }
  return y + 0.3;
}

/** Draws an Edo Castle watari-yagura gatehouse (Otemon, Sakuradamon): granite piers, timber gate and white upper hall. */
export function drawEdoGate(m: CitySolids, _map: CityMap, b: MapBuilding): number {
  const L = EDO_CASTLE_LOOK, ring = b.rings[0] ?? [];
  if (ring.length < 3) return GROUND_Y + 4;
  const pierH = m2u(4.6), hallH = m2u(4.2), roofRise = m2u(3.8);
  walls(m, ring, GROUND_Y, GROUND_Y + pierH, L.ishigaki);
  cap(m, ring, GROUND_Y + pierH, L.timber, 0.78);
  // Heavy iron-studded dark timber gateway portals on the broad faces.
  for (const e of edgesOf(ring)) {
    band(m, e, GROUND_Y + pierH - 0.18, 0.24, 0.14, L.timber);
    if (e.length > 3.5) {
      opening(m, e, {
        at: e.length * 0.5, y: GROUND_Y, width: Math.min(2.6, e.length * 0.36), height: pierH * 0.82,
        head: "square", glass: L.door, frame: L.timber, mullions: 1,
      });
    }
  }
  const upperRing = insetRing(ring, 0.96);
  kawaraTier(m, upperRing, GROUND_Y + pierH, GROUND_Y + pierH + hallH, roofRise);
  return GROUND_Y + pierH + hallH + roofRise;
}

/** Inside an Edo Castle keep or gatehouse: heavy hinoki timber columns, weapon racks and masugata passage. */
export function edoCastleFixtures(frame: PlaceFrame, label: string, gate: boolean): FloorFixtures[] {
  const L = EDO_CASTLE_LOOK, { layout } = frame, [x0, x1] = layout.hallRun, [z0, z1] = layout.hall;
  const midX = (x0 + x1) / 2, midZ = (z0 + z1) / 2, floorY = 0.135;
  const inside = (x: number, z: number): boolean => inFootprint([x, z], frame.rings);
  const ground = citySolids(), upper = citySolids();

  if (gate) {
    // Stone-paved barbican passage flanked by timber portal posts.
    for (let x = x0 + 0.4; x < x1 - 0.4; x += 1.4)
      if (inside(x, midZ)) ground.box(x, floorY, midZ, 1.3, 0.02, Math.max(0.8, (z1 - z0) * 0.7), L.ishigaki);
    for (const dz of [z0 + 0.25, z1 - 0.25]) for (let x = x0 + 0.6; x < x1 - 0.5; x += 1.8)
      if (inside(x, dz)) ground.box(x, floorY, dz, 0.24, 2.2, 0.24, L.timber);
  } else {
    // Timber guard hall with central hinoki pillars and stone-drop wall bays.
    for (let x = x0 + 0.7; x < x1 - 0.6; x += 1.6)
      for (const z of [midZ - 0.8, midZ + 0.8])
        if (inside(x, z)) ground.box(x, floorY, z, 0.22, 2.3, 0.22, L.timber);
  }
  // Upper wooden observation gallery.
  for (let x = x0 + 0.6; x < x1 - 0.6; x += 1.8)
    if (inside(x, midZ)) upper.box(x, floorY, midZ, 0.2, 2.1, 0.2, L.timber);
  return [
    { faces: ground.faces, labels: [{ name: gate ? label + " Passage" : label + " Guard Hall", at: [midX, 0.7, midZ] }] },
    { faces: upper.faces, labels: [{ name: gate ? "Watari-Yagura Gallery" : "Observation Chamber", at: [midX, 0.7, midZ] }] },
  ];
}
