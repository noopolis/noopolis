// Tokyo Station Marunouchi Building (Tatsuno Kingo, 1914; restored 2012): 335 m kiln-fired red-brick facade
// banded with horizontal white granite courses, dark Ogatsu slate mansard roof, twin octagonal North and South
// Domes (45.5 m with spires), central Imperial Entrance Pavilion with turrets, and two intermediate pavilions.
// Interior: North and South Octagonal Dome Rotundas with zodiac medallions, Imperial Hall and hotel gallery.
import { citySolids, illuminated, type CitySolids } from "../../../shared/layout/city-solids.ts";
import { inFootprint, orientedBox } from "../../../shared/layout/footprint-geometry.ts";
import type { FloorFixtures, PlaceFrame } from "../../../shared/layout/place-frame.ts";
import { band, cap, edgesOf, hipRoof, lathe, onEdge, opening, pilaster, walls } from "./amsterdam-landmark-kit.ts";
import type { CityMap, MapBuilding } from "./city-map-data.ts";
import { CITY_UNIT } from "./city-map-format.ts";
import { GROUND_Y } from "./city-map-levels.ts";
import { TOKYO_STATION_LOOK } from "./skin-tokyo-landmarks.ts";
import type { Point2 } from "./street-path-types.ts";

const m2u = (metres: number): number => metres / CITY_UNIT;
const EAVE = GROUND_Y + m2u(20.5);
const RIDGE = m2u(6.0);
const DOME_TOP = GROUND_Y + m2u(49.5);

function octagonalDome(m: CitySolids, cx: number, cz: number, r: number): void {
  const L = TOKYO_STATION_LOOK;
  const drumBase = EAVE - 0.3, drumTop = EAVE + m2u(5.5), domeTop = EAVE + m2u(17.5), lanternTop = EAVE + m2u(22.0);
  // Granite-banded octagonal drum, then dark slate ribbed cupola, copper lantern and spire.
  lathe(m, cx, cz, [[r * 1.02, drumBase], [r * 1.02, drumTop]], 8, L.brick, Math.PI / 8);
  lathe(m, cx, cz, [[r * 1.06, drumBase + 0.3], [r * 1.06, drumBase + 0.55]], 8, L.granite, Math.PI / 8);
  lathe(m, cx, cz, [[r * 1.07, drumTop - 0.25], [r * 1.07, drumTop + 0.15]], 8, L.granite, Math.PI / 8);
  lathe(m, cx, cz, [
    [r * 1.02, drumTop], [r * 0.96, drumTop + m2u(3.2)], [r * 0.78, drumTop + m2u(7.2)],
    [r * 0.48, drumTop + m2u(10.5)], [r * 0.22, domeTop],
  ], 8, L.slate, Math.PI / 8);
  // Warm lit oculus dormer windows round the dome drum.
  for (let i = 0; i < 8; i++) {
    const a = (i + 0.5) * Math.PI / 4, dx = Math.cos(a), dz = Math.sin(a);
    m.box(cx + dx * r * 0.98, drumBase + 0.9, cz + dz * r * 0.98, 0.42, 0.95, 0.25, illuminated(L.lit), -a);
  }
  lathe(m, cx, cz, [
    [r * 0.24, domeTop], [r * 0.24, lanternTop], [r * 0.14, lanternTop + m2u(1.8)],
    [0.08, lanternTop + m2u(3.2)], [0, DOME_TOP],
  ], 8, L.copper, Math.PI / 8);
}

function pavilionTurret(m: CitySolids, cx: number, cz: number, size: number, topY: number): void {
  const L = TOKYO_STATION_LOOK;
  m.box(cx, EAVE - 0.4, cz, size, m2u(5.2), size, L.granite);
  lathe(m, cx, cz, [
    [size * 0.72, EAVE + m2u(4.6)], [size * 0.52, EAVE + m2u(7.6)], [size * 0.14, topY - 0.8], [0, topY],
  ], 4, L.slate, Math.PI / 4);
}

/** Draws Tokyo Station Marunouchi Building on its mapped OSM footprint. */
export function drawTokyoStation(m: CitySolids, _map: CityMap, b: MapBuilding): number {
  const L = TOKYO_STATION_LOOK, ring = b.rings[0] ?? [];
  if (ring.length < 3) return EAVE;
  const { u, v, lo, hi } = orientedBox(ring);
  const longLen = hi[0] - lo[0], shortLen = hi[1] - lo[1];
  const at = (s: number, t: number): Point2 => [u[0] * s + v[0] * t, u[1] * s + v[1] * t];
  const rect = (s0: number, s1: number, t0: number, t1: number): Point2[] => [
    at(s0, t0), at(s1, t0), at(s1, t1), at(s0, t1),
  ];

  // Main 3-storey Tatsuno red-brick body with crisp horizontal white granite stringcourses and arched windows.
  walls(m, ring, GROUND_Y, EAVE, L.brick);
  cap(m, ring, EAVE, L.slate, 0.85);
  for (const e of edgesOf(ring)) {
    if (e.length < 1.2) continue;
    band(m, e, GROUND_Y, 0.55, 0.14, L.granite);
    band(m, e, GROUND_Y + 2.4, 0.24, 0.12, L.granite);
    band(m, e, GROUND_Y + 4.9, 0.24, 0.12, L.granite);
    band(m, e, EAVE - 0.28, 0.36, 0.22, L.granite);
    if (e.length < 2.6) continue;
    const count = Math.floor(e.length / 3.4);
    for (let k = 0; k < count; k++) {
      const pos = (k + 0.5) * e.length / count;
      if (k % 2 === 0) pilaster(m, e, pos - 1.5, GROUND_Y + 0.55, EAVE - GROUND_Y - 0.8, 0.28, 0.14, L.granite);
      opening(m, e, { at: pos, y: GROUND_Y + 0.85, width: 1.05, height: 1.45, head: "round", glass: illuminated(L.lit), frame: L.granite });
      opening(m, e, { at: pos, y: GROUND_Y + 2.95, width: 1.0, height: 1.35, head: "square", glass: L.glass });
      opening(m, e, { at: pos, y: GROUND_Y + 5.1, width: 0.96, height: 1.25, head: "square", glass: k % 2 ? illuminated(L.lit) : L.glass });
    }
  }

  // Locate the real Marunouchi spine and the twin octagonal North/South Dome bulges inside the concave OSM footprint.
  const northS = lo[0] + longLen * 0.115, southS = lo[0] + longLen * 0.765, midS = (northS + southS) / 2;
  const spineT0 = lo[1] + shortLen * 0.44, spineT1 = lo[1] + shortLen * 0.72, spineT = (spineT0 + spineT1) / 2;
  const domeT = lo[1] + shortLen * 0.665;

  // Ogatsu slate mansard hip roof strictly over the Marunouchi brick spine (no overhang over the plaza).
  hipRoof(m, rect(northS, southS, spineT0, spineT1), EAVE, RIDGE, L.slate);

  // Twin octagonal North and South Domes rising directly over the mapped octagonal rotunda bulges.
  const domeR = Math.min(shortLen * 0.36, m2u(13.2));
  for (const ds of [northS, southS]) {
    const [dx, dz] = at(ds, domeT);
    octagonalDome(m, dx, dz, domeR);
  }
  // Bright white granite ridge crest along the Marunouchi slate mansard so the 335 m roofline reads from overview.
  const [sx, sz] = at(midS, spineT);
  m.box(sx, EAVE + RIDGE - 0.15, sz, southS - northS - domeR * 1.4, 0.34, 0.42, L.granite, Math.atan2(u[1], u[0]));

  // Central Imperial Entrance Pavilion with raised hipped roof, granite turrets and West-facing porte-cochere.
  const yaw = Math.atan2(u[1], u[0]), pavW = Math.min(longLen * 0.15, m2u(34)), pavD = (spineT1 - spineT0) * 1.15;
  const [cx, cz] = at(midS, spineT);
  m.box(cx, EAVE - 0.2, cz, pavW, m2u(4.8), pavD, L.brick, yaw);
  m.box(cx, EAVE + m2u(4.6), cz, pavW + 0.4, 0.35, pavD + 0.4, L.granite, yaw);
  hipRoof(m, rect(midS - pavW / 2, midS + pavW / 2, spineT - pavD / 2, spineT + pavD / 2), EAVE + m2u(4.95), m2u(6.5), L.slate);
  for (const side of [-1, 1] as const) {
    const [tx, tz] = at(midS + side * (pavW * 0.48), spineT);
    pavilionTurret(m, tx, tz, m2u(6.0), EAVE + m2u(14.8));
    // Intermediate pavilions halfway between centre and each dome.
    const [ix, iz] = at((midS + (side < 0 ? northS : southS)) / 2, spineT);
    pavilionTurret(m, ix, iz, m2u(7.2), EAVE + m2u(13.2));
  }
  // West (Marunouchi) Imperial granite porte-cochere facing Station Square.
  const [px, pz] = at(midS, spineT1 + m2u(2.2));
  m.box(px, GROUND_Y, pz, m2u(14), m2u(8.2), m2u(4.8), L.granite, yaw);
  m.box(px, GROUND_Y + m2u(1.2), pz, m2u(9.2), m2u(5.6), m2u(4.95), illuminated(L.lit), yaw);

  // Warm architectural night uplighting strips along the plaza base.
  for (const e of edgesOf(ring)) if (e.length > 12) {
    const [ax, az] = onEdge(e, e.length * 0.5, 0.18);
    m.box(ax, GROUND_Y + 0.12, az, e.length * 0.7, 0.08, 0.08, illuminated(L.lit), Math.atan2(e.u[1], e.u[0]));
  }
  return DOME_TOP;
}

/** Inside Tokyo Station Marunouchi: octagonal North and South Dome Rotundas, Imperial Hall and hotel gallery. */
export function tokyoStationFixtures(frame: PlaceFrame): FloorFixtures[] {
  const L = TOKYO_STATION_LOOK, { layout } = frame, [x0, x1] = layout.hallRun, [z0, z1] = layout.hall;
  const midZ = (z0 + z1) / 2, midX = (x0 + x1) / 2, span = x1 - x0;
  const inside = (x: number, z: number): boolean => inFootprint([x, z], frame.rings);
  const ground = citySolids(), upper = citySolids();
  const floorY = 0.135;

  // Checkerboard marble concourse floor along the grand north-south spine.
  for (let x = x0 + 0.5; x < x1 - 0.5; x += 2.4) {
    if (!inside(x, midZ)) continue;
    ground.box(x, floorY, midZ, 2.2, 0.015, Math.min(z1 - z0 - 0.4, 4.2), Math.round(x) % 2 === 0 ? L.marble : L.granite);
  }
  // North and South Octagonal Dome Rotundas with circular zodiac floor medallions and ticket counters.
  const rotundaR = Math.min((z1 - z0) * 0.42, span * 0.12, 3.6);
  const northX = x0 + rotundaR * 1.4, southX = x1 - rotundaR * 1.4;
  for (const rx of [northX, southX]) {
    if (!inside(rx, midZ)) continue;
    ground.oval(rx, floorY + 0.012, midZ, rotundaR, rotundaR, L.marble, 16);
    ground.oval(rx, floorY + 0.018, midZ, rotundaR * 0.65, rotundaR * 0.65, L.brick, 16);
    ground.oval(rx, floorY + 0.024, midZ, rotundaR * 0.3, rotundaR * 0.3, L.gold, 8);
    for (let i = 0; i < 8; i++) {
      const a = i * Math.PI / 4, px = rx + Math.cos(a) * rotundaR * 0.92, pz = midZ + Math.sin(a) * rotundaR * 0.92;
      if (inside(px, pz)) ground.box(px, floorY, pz, 0.28, 2.4, 0.28, L.granite);
    }
  }
  // Central Imperial Entrance red carpet runner and marble columns.
  if (inside(midX, midZ)) {
    ground.box(midX, floorY + 0.02, midZ, Math.min(span * 0.18, 6.4), 0.012, Math.min(z1 - z0 - 0.5, 2.2), L.brick);
    for (const dx of [-2.4, 2.4]) for (const dz of [-1.2, 1.2])
      if (inside(midX + dx, midZ + dz)) ground.box(midX + dx, floorY, midZ + dz, 0.34, 2.5, 0.34, L.granite);
  }
  // Upper floor: Tokyo Station Hotel long barrel-vaulted red-carpet corridor.
  for (let x = x0 + 1.2; x < x1 - 1.2; x += 3.2) {
    if (!inside(x, midZ)) continue;
    upper.box(x, floorY + 0.01, midZ, 2.9, 0.012, 1.1, L.brick);
    upper.box(x, floorY + 0.02, midZ - 0.9, 0.45, 0.6, 0.35, L.bronze);
  }
  return [
    {
      faces: ground.faces,
      labels: [
        { name: "North Dome Rotunda", at: [northX, 0.8, midZ] },
        { name: "Imperial Entrance Hall", at: [midX, 0.8, midZ] },
        { name: "South Dome Rotunda", at: [southX, 0.8, midZ] },
      ],
    },
    { faces: upper.faces, labels: [{ name: "Tokyo Station Hotel Gallery", at: [midX, 0.8, midZ] }] },
  ];
}
