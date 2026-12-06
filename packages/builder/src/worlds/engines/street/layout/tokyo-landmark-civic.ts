// Tokyo civic and cultural bespoke landmarks:
// - Meiji Seimei Kan (Okada Shinichiro, 1934): 31 m limestone Corinthian colonnade & Marble Sales Hall.
// - Tokyo International Forum Glass Hall (Rafael Vinoly, 1996): 60 m glass atrium & suspended steel rib truss.
// - Ginza Wako (Watanabe Jin, 1932): curved buff-granite Neo-Renaissance facade & 39.4 m four-sided Clock Tower.
// - Kabuki-za Theatre (2013 reconstruction): Momoyama ivory-plaster gables, vermilion accents & revolving stage.
import { citySolids, illuminated, type CitySolids } from "../../../shared/layout/city-solids.ts";
import { inFootprint, orientedBox } from "../../../shared/layout/footprint-geometry.ts";
import type { FloorFixtures, PlaceFrame } from "../../../shared/layout/place-frame.ts";
import { band, cap, clock, edgesOf, hipRoof, lathe, onEdge, opening, pilaster, walls } from "./amsterdam-landmark-kit.ts";
import type { CityMap, MapBuilding } from "./city-map-data.ts";
import { CITY_UNIT } from "./city-map-format.ts";
import { GROUND_Y } from "./city-map-levels.ts";
import { FORUM_LOOK, KABUKIZA_LOOK, MEIJI_LOOK, WAKO_LOOK } from "./skin-tokyo-landmarks.ts";
import type { Point2 } from "./street-path-types.ts";

const m2u = (metres: number): number => metres / CITY_UNIT;

/** Meiji Seimei Kan (1934): 31 m warm limestone classical hall with 5-storey fluted Corinthian colonnade. */
export function drawMeijiSeimeiKan(m: CitySolids, _map: CityMap, b: MapBuilding): number {
  const L = MEIJI_LOOK, ring = b.rings[0] ?? [];
  if (ring.length < 3) return GROUND_Y + m2u(31);
  const top = GROUND_Y + m2u(31), baseTop = GROUND_Y + m2u(7.5), atticBase = GROUND_Y + m2u(25.5);
  walls(m, ring, GROUND_Y, top, L.wall);
  cap(m, ring, top, L.roof, 0.85);
  for (const e of edgesOf(ring)) {
    band(m, e, GROUND_Y, 0.55, 0.16, L.trim);
    band(m, e, baseTop - 0.2, 0.35, 0.24, L.trim);
    band(m, e, atticBase, 0.42, 0.32, L.trim);
    band(m, e, top - 0.3, 0.36, 0.26, L.trim);
    const cols = Math.floor(e.length / 2.2);
    for (let k = 0; k < cols; k++) {
      const pos = (k + 0.5) * e.length / cols;
      // Arched ground-floor banking hall windows.
      opening(m, e, { at: pos, y: GROUND_Y + 0.8, width: 1.05, height: 1.75, head: "round", glass: illuminated(L.lit), frame: L.accent, mullions: 1 });
      // Monumental 5-storey Corinthian columns on main facades (length > 10 units).
      if (e.length > 10 && k > 0 && k < cols - 1) {
        const [cx, cz] = onEdge(e, pos, 0.48);
        lathe(m, cx, cz, [
          [0.34, baseTop], [0.28, baseTop + 0.35], [0.24, atticBase - 0.45], [0.35, atticBase],
        ], 8, L.trim);
      } else {
        pilaster(m, e, pos - 0.9, baseTop, atticBase - baseTop, 0.28, 0.16, L.trim);
      }
      for (let f = 0; f < 4; f++) {
        opening(m, e, { at: pos, y: baseTop + 0.65 + f * 1.7, width: 0.78, height: 1.15, head: "square", glass: L.glass, frame: L.accent });
      }
      opening(m, e, { at: pos, y: atticBase + 0.65, width: 0.75, height: 1.05, head: "square", glass: L.glass, frame: L.accent });
    }
  }
  return top;
}

/** Inside Meiji Seimei Kan: Grand two-story Marble Sales Hall and 2F Allied Council Conference Room. */
export function meijiFixtures(frame: PlaceFrame): FloorFixtures[] {
  const L = MEIJI_LOOK, { layout } = frame, [x0, x1] = layout.hallRun, [z0, z1] = layout.hall;
  const midX = (x0 + x1) / 2, midZ = (z0 + z1) / 2, floorY = 0.135;
  const inside = (x: number, z: number): boolean => inFootprint([x, z], frame.rings);
  const hall = citySolids(), conf = citySolids();
  for (let x = x0 + 1.0; x < x1 - 1.0; x += 2.2) {
    for (const dz of [z0 + 0.5, z1 - 0.5]) if (inside(x, dz)) hall.box(x, floorY, dz, 0.32, 2.7, 0.32, L.marble);
    if (inside(x, midZ)) hall.box(x, floorY, midZ, 1.5, 0.55, 0.42, L.metal);
  }
  if (inside(midX, midZ)) {
    conf.box(midX, floorY, midZ, Math.min(x1 - x0 - 1.2, 4.4), 0.42, Math.min(z1 - z0 - 0.8, 1.8), L.metal);
  }
  return [
    { faces: hall.faces, labels: [{ name: "Marble Sales Hall", at: [midX, 0.8, midZ] }] },
    { faces: conf.faces, labels: [{ name: "Conference Room 1 (Allied Council)", at: [midX, 0.8, midZ] }] },
  ];
}

/** Tokyo International Forum Glass Hall (1996): 60 m laminated glass atrium crowned by suspended tubular steel truss. */
export function drawInternationalForum(m: CitySolids, _map: CityMap, b: MapBuilding): number {
  const L = FORUM_LOOK, ring = b.rings[0] ?? [];
  if (ring.length < 3) return GROUND_Y + m2u(60);
  const top = GROUND_Y + m2u(56), trussTop = GROUND_Y + m2u(60);
  walls(m, ring, GROUND_Y, top, L.wall);
  cap(m, ring, top, L.glass, 0.92);
  // Curtain wall vertical steel mullions and glowing atrium bands.
  for (const e of edgesOf(ring)) {
    band(m, e, GROUND_Y, 0.45, 0.14, L.trim);
    band(m, e, top - 0.4, 0.5, 0.25, L.trim);
    const bays = Math.max(2, Math.floor(e.length / 2.6));
    for (let k = 0; k <= bays; k++) {
      pilaster(m, e, k * e.length / bays, GROUND_Y, top - GROUND_Y, 0.16, 0.18, L.trim);
      if (k < bays && k % 2 === 0) {
        opening(m, e, { at: (k + 0.5) * e.length / bays, y: GROUND_Y + 0.6, width: 1.5, height: top - GROUND_Y - 1.6, head: "square", glass: illuminated(L.lit) });
      }
    }
  }
  // Iconic suspended boat-shaped tubular steel roof ribs along the 208 m spine.
  const { u, v, lo, hi } = orientedBox(ring);
  const midT = (lo[1] + hi[1]) / 2, span = hi[0] - lo[0], halfW = (hi[1] - lo[1]) * 0.42;
  const yaw = Math.atan2(u[1], u[0]), ribs = 11;
  for (let i = 0; i < ribs; i++) {
    const f = (i + 0.5) / ribs, s = lo[0] + f * span, arch = Math.sin(f * Math.PI);
    const rw = Math.max(1.2, halfW * 2 * (0.28 + 0.72 * arch));
    const cx = u[0] * s + v[0] * midT, cz = u[1] * s + v[1] * midT;
    m.box(cx, top + 0.1 + arch * 1.4, cz, 0.34, 0.65, rw, L.trim, yaw);
  }
  // Spine keel truss beam along the roof crown.
  const cx = u[0] * (lo[0] + hi[0]) / 2 + v[0] * midT, cz = u[1] * (lo[0] + hi[0]) / 2 + v[1] * midT;
  m.box(cx, trussTop - 0.6, cz, span * 0.88, 0.6, 0.65, L.trim, yaw);
  return trussTop;
}

/** Inside Tokyo International Forum: 60 m Atrium with crisscrossing steel sky bridges and twin monumental columns. */
export function forumFixtures(frame: PlaceFrame): FloorFixtures[] {
  const L = FORUM_LOOK, { layout } = frame, [x0, x1] = layout.hallRun, [z0, z1] = layout.hall;
  const midX = (x0 + x1) / 2, midZ = (z0 + z1) / 2, span = x1 - x0, w = z1 - z0, floorY = 0.135;
  const inside = (x: number, z: number): boolean => inFootprint([x, z], frame.rings);
  const ground = citySolids(), bridge = citySolids();
  for (const frac of [0.28, 0.72]) {
    const px = x0 + span * frac;
    if (inside(px, midZ)) {
      lathe(ground, px, midZ, [[0.65, floorY], [0.55, 2.8]], 10, L.trim);
      lathe(bridge, px, midZ, [[0.6, floorY], [0.5, 2.8]], 10, L.trim);
    }
  }
  // Crisscrossing suspended sky bridges spanning the upper atrium.
  for (const frac of [0.2, 0.4, 0.6, 0.8]) {
    const bx = x0 + span * frac;
    if (inside(bx, midZ)) bridge.box(bx, floorY + 0.2, midZ, 0.7, 0.18, Math.max(1.2, w * 0.85), L.trim, frac > 0.5 ? 0.35 : -0.35);
  }
  return [
    { faces: ground.faces, labels: [{ name: "Glass Hall Concourse", at: [midX, 0.8, midZ] }] },
    { faces: bridge.faces, labels: [{ name: "Atrium Sky Bridges", at: [midX, 0.8, midZ] }] },
  ];
}

/** Ginza Wako / Seiko House (1932): 30.3 m buff-granite curved corner landmark with 39.4 m 4-sided Clock Tower. */
export function drawGinzaWako(m: CitySolids, _map: CityMap, b: MapBuilding): number {
  const L = WAKO_LOOK, ring = b.rings[0] ?? [];
  if (ring.length < 3) return GROUND_Y + m2u(39.4);
  const roofY = GROUND_Y + m2u(30.3), towerTop = GROUND_Y + m2u(37.4), finialTop = GROUND_Y + m2u(39.4);
  walls(m, ring, GROUND_Y, roofY, L.wall);
  cap(m, ring, roofY, L.roof, 0.88);
  for (const e of edgesOf(ring)) {
    band(m, e, GROUND_Y + m2u(4.5), 0.32, 0.22, L.trim);
    band(m, e, GROUND_Y + m2u(8.2), 0.26, 0.2, L.accent);
    band(m, e, roofY - 0.35, 0.42, 0.28, L.trim);
    const cols = Math.max(1, Math.floor(e.length / 1.9));
    for (let k = 0; k < cols; k++) {
      const pos = (k + 0.5) * e.length / cols;
      opening(m, e, { at: pos, y: GROUND_Y + 0.45, width: 1.05, height: 1.35, head: "square", glass: illuminated(L.lit), frame: L.accent });
      for (let f = 1; f <= 5; f++) {
        opening(m, e, { at: pos, y: GROUND_Y + 0.5 + f * 1.95, width: 0.72, height: 1.15, head: f === 5 ? "round" : "square", glass: L.glass, frame: L.accent });
      }
    }
  }
  // Iconic square granite Clock Tower with 4 backlit circular Seiko clock faces and finial spire.
  const [cx, cz] = b.centre, tw = m2u(6.4), dialR = m2u(1.45), dialY = roofY + m2u(4.4);
  m.box(cx, roofY, cz, tw, towerTop - roofY, tw, L.wall);
  m.box(cx, towerTop, cz, tw + 0.35, 0.28, tw + 0.35, L.trim);
  const normals: readonly Point2[] = [[1, 0], [-1, 0], [0, 1], [0, -1]];
  for (const n of normals) {
    clock(m, cx + n[0] * (tw / 2 + 0.04), dialY, cz + n[1] * (tw / 2 + 0.04), n, dialR, illuminated(L.dial), L.accent);
  }
  lathe(m, cx, cz, [[0.6, towerTop + 0.28], [0.25, towerTop + 0.85], [0.06, finialTop]], 8, L.metal);
  return finialTop;
}

/** Inside Ginza Wako: Marble Watch & Jewellery Salon with display vitrines and columns. */
export function wakoFixtures(frame: PlaceFrame): FloorFixtures[] {
  const L = WAKO_LOOK, { layout } = frame, [x0, x1] = layout.hallRun, [z0, z1] = layout.hall;
  const midX = (x0 + x1) / 2, midZ = (z0 + z1) / 2, floorY = 0.135;
  const inside = (x: number, z: number): boolean => inFootprint([x, z], frame.rings);
  const salon = citySolids(), gallery = citySolids();
  for (let x = x0 + 1.0; x < x1 - 1.0; x += 2.0) {
    if (inside(x, midZ)) salon.box(x, floorY, midZ, 1.1, 0.52, 0.55, L.marble);
    for (const dz of [z0 + 0.45, z1 - 0.45]) if (inside(x, dz)) salon.box(x, floorY, dz, 0.26, 2.5, 0.26, L.trim);
  }
  if (inside(midX, midZ)) gallery.oval(midX, floorY + 0.015, midZ, 1.4, 1.4, L.marble, 16);
  return [
    { faces: salon.faces, labels: [{ name: "Ginza Horology Salon", at: [midX, 0.7, midZ] }] },
    { faces: gallery.faces, labels: [{ name: "6F Exhibition Hall & Clock Belfry", at: [midX, 0.7, midZ] }] },
  ];
}

/** Kabuki-za Theatre (Higashi-Ginza): Momoyama-revival ivory plaster gables, vermilion accents & silver tiled roofs. */
export function drawKabukiza(m: CitySolids, _map: CityMap, b: MapBuilding): number {
  const L = KABUKIZA_LOOK, ring = b.rings[0] ?? [];
  if (ring.length < 3) return GROUND_Y + m2u(24);
  const eave = GROUND_Y + m2u(15.5), ridge = m2u(6.8);
  walls(m, ring, GROUND_Y, eave, L.wall);
  cap(m, ring, eave, L.roof, 0.88);
  // Keep Momoyama pitched tiled roofs strictly inside the solid theatre body (never clipping the adjacent tower).
  const { u, v, lo, hi } = orientedBox(ring);
  const yaw = Math.atan2(u[1], u[0]);
  const span = hi[0] - lo[0], depth = hi[1] - lo[1];
  const at = (s: number, t: number): Point2 => [u[0] * s + v[0] * t, u[1] * s + v[1] * t];
  const rect = (s: number, t: number, w: number, d: number): Point2[] => [
    at(s - w / 2, t - d / 2), at(s + w / 2, t - d / 2),
    at(s + w / 2, t + d / 2), at(s - w / 2, t + d / 2),
  ];
  const mainS = lo[0] + span * 0.52, mainT = lo[1] + depth * 0.42;
  const mainW = span * 0.58, mainD = depth * 0.54;
  // Stepped upper white plaster attic drum + dark kawara irimoya hipped roof with white shikkui ridge beam.
  const [mx, mz] = at(mainS, mainT);
  m.box(mx, eave, mz, mainW * 0.9, m2u(3.2), mainD * 0.88, L.wall, yaw);
  hipRoof(m, rect(mainS, mainT, mainW, mainD), eave + m2u(3.0), ridge, L.roof);
  m.box(mx, eave + m2u(3.0) + ridge - 0.1, mz, mainW * 0.52, 0.34, 0.36, L.wall, yaw);
  for (const side of [-1, 1] as const) {
    const [fx, fz] = at(mainS + side * mainW * 0.26, mainT);
    m.box(fx, eave + m2u(3.0) + ridge + 0.1, fz, 0.42, 0.55, 0.42, L.metal, yaw);
    const gs = mainS + side * mainW * 0.42, gt = lo[1] + depth * 0.16;
    if (inFootprint(at(gs, gt), [ring])) {
      hipRoof(m, rect(gs, gt, span * 0.22, depth * 0.24), eave + 0.15, m2u(4.0), L.roof);
    }
  }
  // Central curved karahafu entrance porch with vermilion trim, indigo noren and lit gold-and-vermilion facade sign.
  const porchW = Math.min(span * 0.32, m2u(15)), porchD = m2u(4.4);
  const [ex, ez] = at(mainS, lo[1] - 0.35);
  m.box(ex, GROUND_Y, ez, Math.min(span * 0.3, m2u(14)), m2u(5.2), m2u(4.0), L.dial, yaw);
  m.box(ex, GROUND_Y + m2u(5.2), ez, porchW, 0.35, porchD, L.accent, yaw);
  // Crisp illuminated theatre signboard mounted on the front facade above the porch (replaces painted rooftop text).
  const [fx, fz] = at(mainS, lo[1] - 0.35 - porchD * 0.52);
  m.box(fx, GROUND_Y + m2u(5.8), fz, Math.min(porchW * 0.72, m2u(9.6)), m2u(2.1), 0.22, L.accent, yaw);
  m.box(fx, GROUND_Y + m2u(6.15), fz, Math.min(porchW * 0.64, m2u(8.6)), m2u(1.4), 0.28, illuminated(L.lit), yaw);
  hipRoof(m, rect(mainS, lo[1] - 0.35, porchW, porchD), GROUND_Y + m2u(5.55), m2u(2.8), L.roof);
  for (const e of edgesOf(ring)) {
    band(m, e, GROUND_Y + m2u(4.2), 0.24, 0.28, L.roof);
    band(m, e, GROUND_Y + m2u(8.6), 0.22, 0.2, L.accent);
    band(m, e, eave - 0.3, 0.35, 0.25, L.roof);
    const bays = Math.max(2, Math.floor(e.length / 2.8));
    for (let k = 0; k < bays; k++) {
      const pos = (k + 0.5) * e.length / bays;
      opening(m, e, { at: pos, y: GROUND_Y + 0.7, width: 1.1, height: 1.4, head: "square", glass: illuminated(L.lit), frame: L.accent });
      opening(m, e, { at: pos, y: GROUND_Y + 3.8, width: 0.95, height: 1.2, head: "square", glass: L.glass, frame: L.trim });
    }
  }
  return eave + m2u(3.0) + ridge;
}

/** Inside Kabuki-za: grand kabuki auditorium with 18.2 m revolving mawari-butai stage and hanamichi runway. */
export function kabukizaFixtures(frame: PlaceFrame): FloorFixtures[] {
  const L = KABUKIZA_LOOK, { layout } = frame, [x0, x1] = layout.hallRun, [z0, z1] = layout.hall;
  const midX = (x0 + x1) / 2, midZ = (z0 + z1) / 2, span = x1 - x0, w = z1 - z0, floorY = 0.135;
  const inside = (x: number, z: number): boolean => inFootprint([x, z], frame.rings);
  const main = citySolids(), garden = citySolids();
  // Proscenium stage and circular revolving mawari-butai (18.2 m diameter -> capped to fit hall).
  const stageX = x0 + span * 0.22, stageR = Math.min(w * 0.36, span * 0.16, m2u(9.1));
  if (inside(stageX, midZ)) {
    main.box(stageX, floorY, midZ, stageR * 2.1, 0.42, Math.max(2.0, w * 0.85), "#c9a678");
    main.oval(stageX, floorY + 0.43, midZ, stageR, stageR, "#dfc094", 24);
  }
  // Iconic hanamichi runway cutting through the red-carpeted auditorium seating.
  const runZ = midZ - w * 0.24, runLen = Math.max(2.0, span * 0.52), runX = stageX + stageR + runLen * 0.5;
  if (inside(runX, runZ)) main.box(runX, floorY, runZ, runLen, 0.36, 0.65, "#c9a678");
  for (let x = stageX + stageR + 1.0; x < x1 - 0.8; x += 1.35) {
    if (inside(x, midZ + w * 0.12)) main.box(x, floorY, midZ + w * 0.12, 0.45, 0.35, Math.max(1.0, w * 0.46), L.accent);
  }
  // 5F rooftop Japanese garden stone lantern & pond.
  if (inside(midX, midZ)) {
    garden.oval(midX, floorY + 0.015, midZ, 1.8, 1.2, "#3a4f42", 16);
    garden.box(midX + 1.8, floorY, midZ, 0.4, 1.1, 0.4, "#8f8e8b");
  }
  return [
    {
      faces: main.faces,
      labels: [
        { name: "Mawari-Butai Revolving Stage", at: [stageX, 0.9, midZ] },
        { name: "Hanamichi Runway", at: [runX, 0.8, runZ] },
      ],
    },
    { faces: garden.faces, labels: [{ name: "5F Rooftop Garden", at: [midX, 0.8, midZ] }] },
  ];
}
