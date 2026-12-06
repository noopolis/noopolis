// Altes Museum (Karl Friedrich Schinkel, 1830): full 87m 18-column Ionic stoa facing Lustgarten, Cantian's 6.91m
// granite bowl (Granitschale) on the Lustgarten forecourt axis, central rotunda attic and Pantheon coffered dome inside.
import { citySolids, illuminated, type CitySolids } from "../../../shared/layout/city-solids.ts";
import { earClip, keyhole, orientedBox } from "../../../shared/layout/footprint-geometry.ts";
import type { FloorFixtures, PlaceFrame } from "../../../shared/layout/place-frame.ts";
import { band, centreOf, edgesOf, lathe, opening, pilaster, polygon, prism, walls } from "./amsterdam-landmark-kit.ts";
import { metres, piecesOf } from "./berlin-landmark-civic.ts";
import {
  cofferedDomeCap, FLOOR_Y, hallBoxOf, hallSlabs, insidePlan, ionicCol, roomCycle, safeRing, TAU,
} from "./berlin-landmark-helpers.ts";
import type { MapLandmark } from "./city-landmark-types.ts";
import type { CityMap, MapBuilding } from "./city-map-data.ts";
import { CITY_UNIT } from "./city-map-format.ts";
import { room } from "./city-map-rooms.ts";
import { ALTES_MUSEUM_FINISH, BERLIN_PALETTE as P } from "./skin-berlin-landmarks.ts";
import type { Point2, Point3 } from "./street-path-types.ts";

export const ALTES_MUSEUM_HEIGHT = metres(23.6);

function courtyardSpan(rings: readonly (readonly Point2[])[], fallback: Point2): { axis: Point2; through: Point2; gap: number } {
  const [c1, c2] = [centreOf(rings[1] ?? []), centreOf(rings[2] ?? [])];
  const d = Math.hypot(c2[0] - c1[0], c2[1] - c1[1]) || 1;
  const axis: Point2 = [-(c2[1] - c1[1]) / d, (c2[0] - c1[0]) / d], across: Point2 = [(c2[0] - c1[0]) / d, (c2[1] - c1[1]) / d];
  const middle: Point2 = rings.length > 2 ? [(c1[0] + c2[0]) / 2, (c1[1] + c2[1]) / 2] : fallback;
  const reach = (ring: readonly Point2[]): number =>
    Math.min(...ring.map(([x, z]) => Math.abs((x - middle[0]) * across[0] + (z - middle[1]) * across[1])));
  const gap = rings.length > 2 ? Math.max(3, Math.min(reach(rings[1] ?? []), reach(rings[2] ?? [])) * 2 - 0.4) : 6;
  return { axis, through: middle, gap };
}

/** Cantian's Great Granite Bowl (Granitschale, 6.91m diameter) standing in the Lustgarten on the Altes Museum axis. */
function drawGraniteBowl(m: CitySolids, cx: number, cz: number, yaw: number): void {
  const outerR = metres(5.6), innerR = metres(4.4), bowlR = metres(3.455);
  // Two-step circular granite terrace and three stone benches around the perimeter.
  lathe(m, cx, cz, [[outerR, 0], [outerR, metres(0.24)], [innerR, metres(0.24)], [innerR, metres(0.5)]], 24, P.plinth);
  for (let i = 0; i < 3; i++) {
    const a = yaw + i * TAU / 3 + Math.PI / 6;
    m.box(cx + Math.cos(a) * metres(4.7), metres(0.24), cz + Math.sin(a) * metres(4.7), metres(2.1), metres(0.55), metres(0.85), P.granite, a + Math.PI / 2);
  }
  // Central support drum and four squat granite blocks under the bowl.
  lathe(m, cx, cz, [[metres(1.2), metres(0.5)], [metres(1.1), metres(1.35)]], 12, P.graniteDark);
  for (let i = 0; i < 4; i++) {
    const a = yaw + i * Math.PI / 2 + Math.PI / 4;
    m.box(cx + Math.cos(a) * metres(1.9), metres(0.5), cz + Math.sin(a) * metres(1.9), metres(0.95), metres(0.85), metres(0.75), P.graniteDark, a);
  }
  // Wide shallow polished Markgrafenstein granite bowl with rolled rim and recessed interior basin.
  lathe(m, cx, cz, [
    [metres(1.8), metres(1.25)], [metres(2.8), metres(1.5)], [metres(3.22), metres(1.95)],
    [bowlR, metres(2.35)], [bowlR * 0.96, metres(2.48)], [bowlR * 0.88, metres(2.38)],
    [metres(2.4), metres(1.9)], [0, metres(1.75)],
  ], 24, P.granite);
}

/** Altes Museum exterior: full 87m 18-column Ionic stoa, Lustgarten stair, granite bowl and rotunda attic. */
export function drawAltesMuseumFull(m: CitySolids, map: CityMap, b: MapBuilding): number {
  const outer = b.rings[0] ?? [], plinth = metres(3.6), cornice = metres(18.6), atticTop = metres(23);
  const { u, v, lo, hi } = orientedBox(outer);
  // Orient frontDir toward Lustgarten (SE, +z).
  const frontDir: Point2 = v[1] > 0 ? v : [-v[0], -v[1]];
  const frontSign = v[1] > 0 ? 1 : -1;
  const frontV = frontSign > 0 ? hi[1] : lo[1];
  const midU = (lo[0] + hi[0]) / 2, spanU = hi[0] - lo[0];
  const toWorld = (s: number, t: number): Point2 => [u[0] * s + v[0] * t, u[1] * s + v[1] * t];
  const yaw = Math.atan2(u[1], u[0]);

  walls(m, outer, 0, plinth, P.plinth);
  walls(m, outer, plinth, cornice, P.sandstonePale);
  for (const hole of b.rings.slice(1)) walls(m, hole, 0, cornice, P.sandstone);
  for (const tri of earClip(keyhole(b.rings))) m.face(tri.map(([x, z]): Point3 => [x, cornice, z]), P.zinc, 0.92);

  // Classical pilasters and double-tier gallery windows on the back and flank walls (non-front edges).
  for (const e of edgesOf(outer, 0.8)) {
    band(m, e, plinth, 0.22, 0.14, P.sandstone);
    band(m, e, cornice - 0.28, 0.28, 0.26, P.sandstonePale);
    if (e.n[0] * frontDir[0] + e.n[1] * frontDir[1] > 0.75) continue;
    const bays = Math.max(2, Math.round(e.length / metres(4.4))), step = e.length / bays;
    for (let i = 0; i <= bays; i++) pilaster(m, e, i * step, plinth, cornice - plinth - 0.25, 0.24, 0.06, P.sandstone);
    for (let i = 0; i < bays; i++) {
      for (const [sill, h] of [[metres(5.2), metres(4.2)], [metres(11.6), metres(4.2)]] as const) {
        opening(m, e, {
          at: (i + 0.5) * step, y: sill, width: Math.min(step * 0.44, metres(1.8)), height: h, head: "square",
          glass: illuminated(P.glass, (i + Math.round(sill)) % 4 === 0), frame: P.sandstone, mullions: 1, transoms: 1,
        });
      }
    }
  }

  // Full-width 87m front stoa facing Lustgarten: continuous podium, 2 corner antae, 18 fluted Ionic columns and entablature.
  const stoaDepth = metres(4.6), entabH = metres(2.5), colTop = cornice - entabH;
  const [stoaX, stoaZ] = toWorld(midU, frontV + frontSign * (stoaDepth * 0.35));
  m.box(stoaX, 0, stoaZ, spanU, plinth, stoaDepth, P.plinth, yaw);
  // Shaded recessed colonnade back wall glowing softly at night.
  const [backX, backZ] = toWorld(midU, frontV - frontSign * metres(0.4));
  m.box(backX, plinth, backZ, spanU - metres(4.2), colTop - plinth, metres(0.6), P.sandstoneWarm, yaw);
  m.box(stoaX, colTop, stoaZ, spanU + 0.2, entabH, stoaDepth + 0.25, P.sandstonePale, yaw);
  // Warm monument uplight strip along the stoa floor.
  const [litX, litZ] = toWorld(midU, frontV + frontSign * (stoaDepth * 0.52));
  m.box(litX, plinth + 0.06, litZ, spanU - metres(3), 0.14, 0.22, illuminated(P.lampWarm, true), yaw);

  // Two monumental corner antae piers framing the 18 Ionic columns across the entire 87.1m front.
  for (const side of [-1, 1]) {
    const [ax, az] = toWorld(midU + side * (spanU / 2 - metres(1.6)), frontV + frontSign * (stoaDepth * 0.65));
    m.box(ax, plinth, az, metres(2.8), colTop - plinth, metres(2.6), P.sandstonePale, yaw);
  }
  const colSpan = spanU - metres(8.2);
  for (let k = 0; k < 18; k++) {
    const s = midU - colSpan / 2 + (k * colSpan) / 17;
    const [cx, cz] = toWorld(s, frontV + frontSign * (stoaDepth * 0.68));
    ionicCol(m, cx, cz, plinth, colTop, metres(0.6), P.sandstonePale);
  }

  // Central monumental staircase (Freitreppe) descending into Lustgarten with flanking cheek walls and bronze statues.
  const stairW = metres(23), stairDepth = metres(6.8), steps = 10;
  for (let i = 0; i < steps; i++) {
    const t = (i + 1) / steps, d = stairDepth * (1 - i / steps);
    const [sx, sz] = toWorld(midU, frontV + frontSign * (stoaDepth * 0.85 + d / 2));
    m.box(sx, 0, sz, stairW, plinth * t, d, P.plinth, yaw);
  }
  for (const side of [-1, 1]) {
    const [wx, wz] = toWorld(midU + side * (stairW / 2 + metres(1.3)), frontV + frontSign * (stoaDepth * 0.85 + stairDepth * 0.45));
    m.box(wx, 0, wz, metres(2.4), plinth + metres(1.1), stairDepth * 0.92, P.sandstone, yaw);
    // Bronze sculpture group (Amazone / Loewenkaempfer) on each cheek pedestal.
    lathe(m, wx, wz, [[metres(0.6), plinth + metres(1.1)], [metres(0.55), plinth + metres(2.6)], [0, plinth + metres(3.3)]], 8, P.bronze);
  }

  // Cantian's Great Granite Bowl centred in front of the staircase in the Lustgarten.
  const [bowlX, bowlZ] = toWorld(midU, frontV + frontSign * (stoaDepth + stairDepth + metres(9.5)));
  drawGraniteBowl(m, bowlX, bowlZ, yaw);

  // Central square attic concealing the Pantheon rotunda dome, with roof-corner sculptures and skylight oculus.
  const rotunda = piecesOf(map, b).find((p) => p.roof === "pyramidal") ?? b;
  const [rx, rz] = centreOf(rotunda.rings[0] ?? []);
  const attic = polygon(rx, rz, metres(16.2), 4, yaw + Math.PI / 4);
  prism(m, attic, cornice, atticTop, P.sandstonePale, P.zinc);
  for (const e of edgesOf(attic)) band(m, e, atticTop - 0.24, 0.24, 0.2, P.sandstone);
  // Subtle glazed Pantheon oculus lantern atop the rotunda attic.
  lathe(m, rx, rz, [[metres(4.4), atticTop], [metres(4.1), atticTop + metres(0.55)], [0, atticTop + metres(0.75)]], 16, illuminated(P.glassDome, true));
  for (const [ax, az] of attic) lathe(m, ax, az, [[0.22, atticTop], [0.26, atticTop + 0.35], [0, ALTES_MUSEUM_HEIGHT]], 6, P.bronze);
  return ALTES_MUSEUM_HEIGHT;
}

/** Altes Museum interior: Vorhalle, 20-column Pantheon Rotunde, antique plinths and coffered dome with oculus. */
export function altesMuseumFixturesFull(frame: PlaceFrame): FloorFixtures[] {
  const { x0, midX, midZ, spanX, spanZ } = hallBoxOf(frame);
  const r = Math.min(spanX, spanZ) * 0.42;

  const ground = citySolids();
  hallSlabs(ground, frame, P.marble, P.sandstonePale, 1.2);
  safeRing(ground, frame, midX, midZ, 0, r, FLOOR_Y + 0.008, P.sandstone, 24);
  safeRing(ground, frame, midX, midZ, r * 0.22, r * 0.28, FLOOR_Y + 0.012, P.gold, 24);
  safeRing(ground, frame, midX, midZ, r * 0.58, r * 0.62, FLOOR_Y + 0.012, P.cofferRed, 24);
  for (let i = 0; i < 20; i++) {
    const a = i * TAU / 20, cx = midX + r * 0.9 * Math.cos(a), cz = midZ + r * 0.9 * Math.sin(a);
    if (insidePlan(frame, cx, cz, 0.24)) lathe(ground, cx, cz, [[0.22, FLOOR_Y], [0.18, 2.85]], 8, P.sandstonePale);
    if (i % 2 === 0) {
      const px = midX + r * 0.66 * Math.cos(a), pz = midZ + r * 0.66 * Math.sin(a);
      if (insidePlan(frame, px, pz, 0.22)) {
        ground.box(px, FLOOR_Y, pz, 0.38, 0.82, 0.38, P.plinth);
        lathe(ground, px, pz, [[0.13, FLOOR_Y + 0.82], [0.11, FLOOR_Y + 1.48], [0, FLOOR_Y + 1.72]], 6, P.marble);
      }
    }
  }

  const upper = citySolids();
  safeRing(upper, frame, midX, midZ, r * 0.68, r * 0.94, FLOOR_Y + 0.01, P.sandstonePale, 24);
  safeRing(upper, frame, midX, midZ, r * 0.66, r * 0.71, FLOOR_Y + 0.75, P.plinth, 24);
  // Schinkel's Pantheon-inspired coffered dome rising above the upper Rotunde gallery to a bright circular oculus.
  cofferedDomeCap(upper, frame, midX, midZ, r * 0.88, FLOOR_Y + 1.2, FLOOR_Y + 3.4, P.sandstonePale, P.cofferRed, P.domeGlow, 4, 16);

  return [
    {
      faces: ground.faces,
      labels: [
        { name: "Vorhalle", at: [x0 + 1.8, 0.9, midZ] },
        { name: "Rotunde", at: [midX, 1.1, midZ] },
      ],
    },
    {
      faces: upper.faces,
      labels: [
        { name: "Rotundengalerie", at: [midX, 1.1, midZ + r * 0.8] },
        { name: "Kassettendecke", at: [midX, 3.5, midZ] },
      ],
    },
  ];
}

export const ALTES_MUSEUM_LANDMARK: MapLandmark = {
  top: 24.5 / CITY_UNIT,
  noRoofName: true,
  draw: drawAltesMuseumFull,
  plan(_map, b) {
    const { axis, through, gap } = courtyardSpan(b.rings, b.centre);
    return {
      floors: [
        [room("reception", "Kassenhalle", 2), room("gallery", "Antikensammlung", 2)],
        [room("gallery", "Skulpturensaal", 2), room("gallery", "Vasenkammer", 2)],
      ],
      spare: roomCycle([["gallery", "Antikensammlung"], ["gallery", "Münzkabinett"], ["storage", "Depot"]]),
      storeys: 2,
      eave: metres(18.6),
      axis,
      hall: { width: Math.min(8.2, gap), through },
      finish: ALTES_MUSEUM_FINISH,
      what: "Schinkel's 18-column Ionic museum, Pantheon coffered rotunda and Lustgarten granite bowl",
      fixtures: altesMuseumFixturesFull,
    };
  },
};
