// Alte Nationalgalerie (Friedrich August Stueler / Heinrich Strack, 1876): Corinthian temple on a tall rusticated
// sandstone podium, semicircular north apse, sweeping double Freitreppe staircase and bronze equestrian statue of
// King Friedrich Wilhelm IV facing the Kolonnadenhof.
import { citySolids, illuminated, type CitySolids } from "../../../shared/layout/city-solids.ts";
import { orientedBox, ringArea } from "../../../shared/layout/footprint-geometry.ts";
import type { FloorFixtures, PlaceFrame } from "../../../shared/layout/place-frame.ts";
import { band, centreOf, edgesOf, lathe, opening, pilaster, prism, ridgeRoof, walls } from "./amsterdam-landmark-kit.ts";
import { metres, piecesOf } from "./berlin-landmark-civic.ts";
import {
  corinthianCol, equestrianStatue, FLOOR_Y, hallBoxOf, hallSlabs, insidePlan, pedimentSpan, roomCycle, safeRing,
} from "./berlin-landmark-helpers.ts";
import type { MapLandmark } from "./city-landmark-types.ts";
import type { CityMap, MapBuilding } from "./city-map-data.ts";
import { CITY_UNIT } from "./city-map-format.ts";
import { room } from "./city-map-rooms.ts";
import { ALTE_NATIONALGALERIE_FINISH, BERLIN_PALETTE as P } from "./skin-berlin-landmarks.ts";
import type { Point2 } from "./street-path-types.ts";

export const ALTE_NATIONALGALERIE_HEIGHT = metres(26.8);

/** Alte Nationalgalerie exterior: podium, Corinthian temple, apse, sweeping double stair and equestrian statue. */
export function drawAlteNationalgalerie(m: CitySolids, map: CityMap, b: MapBuilding): number {
  const parts = piecesOf(map, b), outer = b.rings[0] ?? [];
  const { u, v } = orientedBox(outer);
  // Orient backDir (NNW, -z) toward the apse and frontDir (SSE, +z) toward the staircase and Kolonnadenhof.
  const frontDir: Point2 = u[1] > 0 ? u : [-u[0], -u[1]];
  const across: Point2 = [v[0], v[1]];
  const yaw = Math.atan2(across[1], across[0]);

  const podiumH = metres(9.2), cellaTop = metres(21.2), ridgeH = ALTE_NATIONALGALERIE_HEIGHT - cellaTop;
  const temple = parts.find((p) => p.roof === "gabled" && ringArea(p.rings[0] ?? []) > 250) ?? b;
  const apse = parts.find((p) => p.roof === "pyramidal");
  const landing = parts.find((p) => p.roof === "unknown" && ringArea(p.rings[0] ?? []) > 18);

  const templeRing = temple.rings[0] ?? outer;
  const tBox = orientedBox(templeRing);
  const tFrontSign = (tBox.u[0] * frontDir[0] + tBox.u[1] * frontDir[1]) >= 0 ? 1 : -1;
  const tFrontU = tFrontSign > 0 ? tBox.hi[0] : tBox.lo[0];
  const tMidV = (tBox.lo[1] + tBox.hi[1]) / 2, tSpanV = tBox.hi[1] - tBox.lo[1];
  const toTemple = (s: number, t: number): Point2 => [tBox.u[0] * s + tBox.v[0] * t, tBox.u[1] * s + tBox.v[1] * t];

  // Tall rusticated sandstone podium and Corinthian temple body.
  walls(m, templeRing, 0, podiumH, P.plinth);
  walls(m, templeRing, podiumH, cellaTop, P.sandstoneWarm);
  for (const e of edgesOf(templeRing, 0.8)) {
    band(m, e, metres(1.2), 0.2, 0.12, P.granite);
    band(m, e, podiumH - 0.3, 0.34, 0.24, P.sandstonePale);
    band(m, e, cellaTop - 0.34, 0.36, 0.28, P.sandstonePale);
    const isFront = e.n[0] * frontDir[0] + e.n[1] * frontDir[1] > 0.7;
    if (isFront) continue;
    const bays = Math.max(2, Math.round(e.length / metres(4.4))), step = e.length / bays;
    for (let i = 0; i <= bays; i++) {
      pilaster(m, e, i * step, podiumH, cellaTop - podiumH - 0.34, 0.3, 0.14, P.sandstonePale);
    }
    for (let i = 0; i < bays; i++) {
      // Podium ground windows and tall Corinthian temple gallery windows.
      opening(m, e, {
        at: (i + 0.5) * step, y: metres(2.8), width: Math.min(step * 0.42, metres(1.6)), height: metres(3.8), head: "square",
        glass: illuminated(P.glass, i % 4 === 0), frame: P.sandstone,
      });
      opening(m, e, {
        at: (i + 0.5) * step, y: podiumH + metres(2.4), width: Math.min(step * 0.44, metres(1.9)), height: metres(6.4), head: "round",
        glass: illuminated(P.glass, i % 3 === 0), frame: P.sandstonePale, mullions: 1, transoms: 1,
      });
    }
  }
  ridgeRoof(m, templeRing, cellaTop, ridgeH, P.copperDark, P.sandstoneWarm, P.sandstonePale);

  // Semicircular northern apse with conical copper roof.
  if (apse) {
    const ar = apse.rings[0] ?? [];
    if (ar.length >= 3) {
      walls(m, ar, 0, podiumH, P.plinth);
      walls(m, ar, podiumH, cellaTop - metres(1.5), P.sandstoneWarm);
      const [ax, az] = centreOf(ar);
      lathe(m, ax, az, [[metres(10.5), cellaTop - metres(1.5)], [metres(5.5), cellaTop + metres(1.5)], [0, cellaTop + metres(3.2)]], 12, P.copper);
    }
  }

  // Octastyle 8-column Corinthian portico facing SSE toward Kolonnadenhof with sculpted pediment and frieze.
  const portDepth = metres(6.2), entabH = metres(2.4), colTop = cellaTop - entabH;
  const [px, pz] = toTemple(tFrontU + tFrontSign * (portDepth * 0.42), tMidV);
  m.box(px, 0, pz, tSpanV, podiumH, portDepth, P.plinth, yaw);
  m.box(px, colTop, pz, tSpanV + 0.3, entabH, portDepth + 0.3, P.sandstonePale, yaw);
  const [friezeX, friezeZ] = toTemple(tFrontU + tFrontSign * (portDepth * 0.94), tMidV);
  m.box(friezeX, colTop + metres(0.6), friezeZ, tSpanV * 0.88, metres(0.85), 0.14, P.gold, yaw);
  // Warm monument uplighting inside the temple portico.
  m.box(px, podiumH + 0.08, pz, tSpanV * 0.86, 0.14, 0.24, illuminated(P.lampWarm, true), yaw);
  const colSpan = tSpanV - metres(3.6);
  for (let k = 0; k < 8; k++) {
    const t = tMidV - colSpan / 2 + (k * colSpan) / 7;
    const [cx, cz] = toTemple(tFrontU + tFrontSign * (portDepth * 0.78), t);
    corinthianCol(m, cx, cz, podiumH, colTop, metres(0.58), P.sandstonePale);
  }
  const [pedX, pedZ] = toTemple(tFrontU + tFrontSign * (portDepth * 0.86), tMidV);
  pedimentSpan(m, pedX, pedZ, across, frontDir, tSpanV + 0.3, cellaTop, ridgeH, P.sandstoneWarm, P.sandstonePale, P.ochreBrick, 0.28);
  // Crown acroteria and pediment apex bronze sculpture.
  lathe(m, pedX, pedZ, [[0.24, ALTE_NATIONALGALERIE_HEIGHT - 0.3], [0.22, ALTE_NATIONALGALERIE_HEIGHT + 0.15], [0, ALTE_NATIONALGALERIE_HEIGHT + 0.4]], 6, P.bronze);

  // Monumental double-flight Freitreppe staircase ascending around the central bastion to the temple portico.
  const [lx, lz] = landing ? centreOf(landing.rings[0] ?? []) : toTemple(tFrontU + tFrontSign * metres(15), tMidV);
  const midH = metres(5.4);
  // Central bastion terrace carrying the equestrian statue.
  m.box(lx, 0, lz, metres(15.5), midH, metres(12.5), P.sandstoneWarm, yaw);
  m.box(lx, midH - 0.24, lz, metres(16.0), 0.32, metres(13.0), P.sandstonePale, yaw);
  // Lower double flights ascending along both flanks from ground up to the bastion level (midH).
  for (const side of [-1, 1]) {
    const sideOff = side * metres(10.2);
    for (let i = 0; i < 8; i++) {
      const frac = (i + 1) / 8;
      const sx = lx + across[0] * sideOff + frontDir[0] * metres(7.5 - i * 1.4);
      const sz = lz + across[1] * sideOff + frontDir[1] * metres(7.5 - i * 1.4);
      m.box(sx, 0, sz, metres(5.2), midH * frac, metres(2.2), P.plinth, yaw);
    }
    // Outer stone balustrade wall with bronze urns along each stair wing.
    const bx = lx + across[0] * (side * metres(13.0)) + frontDir[0] * metres(2.4);
    const bz = lz + across[1] * (side * metres(13.0)) + frontDir[1] * metres(2.4);
    m.box(bx, 0, bz, metres(1.1), midH + metres(0.8), metres(12.5), P.sandstoneWarm, yaw);
  }
  // Upper central ceremonial stair rising from the bastion landing (midH) to the portico terrace (podiumH).
  for (let i = 0; i < 6; i++) {
    const frac = (i + 1) / 6;
    const ux = lx - frontDir[0] * metres(4.0 + i * 1.25);
    const uz = lz - frontDir[1] * metres(4.0 + i * 1.25);
    m.box(ux, 0, uz, metres(12.5), midH + (podiumH - midH) * frac, metres(1.8), P.plinth, yaw);
  }
  // Equestrian statue of King Friedrich Wilhelm IV standing prominently on the bastion landing, facing SSE.
  equestrianStatue(m, lx + frontDir[0] * metres(1.2), lz + frontDir[1] * metres(1.2), midH, frontDir, 1.08, P.bronze, P.sandstoneWarm);

  // Also ground any remaining stair/bastion OSM polygons subtly so no footprint edge floats.
  for (const part of parts) {
    if (part === temple || part === apse || part === landing) continue;
    const pr = part.rings[0] ?? [];
    if (pr.length >= 3) prism(m, pr, 0, Math.max(metres(1.8), part.top), P.plinth, P.sandstoneWarm);
  }
  return ALTE_NATIONALGALERIE_HEIGHT + 0.4;
}

/** Alte Nationalgalerie interior: podium sculpture hall, main temple Apsissaal and upper skylit painting galleries. */
export function alteNationalgalerieFixtures(frame: PlaceFrame): FloorFixtures[] {
  const { x0, x1, midX, midZ, spanX, spanZ } = hallBoxOf(frame);
  const podium = citySolids();
  hallSlabs(podium, frame, P.marble, P.sandstonePale, 1.3);
  for (let i = -2; i <= 2; i++) {
    const px = midX + i * 1.6;
    for (const side of [-1, 1]) {
      const pz = midZ + side * Math.min(1.8, spanZ * 0.3);
      if (insidePlan(frame, px, pz, 0.3)) lathe(podium, px, pz, [[0.24, FLOOR_Y], [0.22, 2.5]], 8, P.sandstonePale);
    }
  }
  if (insidePlan(frame, midX, midZ, 0.45)) {
    podium.box(midX, FLOOR_Y, midZ, 0.72, 0.78, 0.72, P.plinth);
    lathe(podium, midX, midZ, [[0.18, FLOOR_Y + 0.78], [0.16, FLOOR_Y + 1.55], [0, FLOOR_Y + 1.75]], 8, P.marble);
  }

  const main = citySolids();
  hallSlabs(main, frame, P.sandstonePale, P.oak, 1.4);
  const apseX = x0 + spanX * 0.18;
  safeRing(main, frame, apseX, midZ, 0, Math.min(1.6, spanZ * 0.32), FLOOR_Y + 0.01, P.marble, 16);
  for (const bx of [midX - 1.5, midX + 1.5]) {
    if (insidePlan(frame, bx, midZ, 0.4)) main.box(bx, FLOOR_Y, midZ, 1.3, 0.42, 0.55, P.crimson);
  }

  const upper = citySolids();
  hallSlabs(upper, frame, P.oak, P.sandstoneWarm, 1.4);
  for (const bx of [x0 + spanX * 0.35, x1 - spanX * 0.35]) {
    if (insidePlan(frame, bx, midZ, 0.4)) upper.box(bx, FLOOR_Y, midZ, 1.4, 0.42, 0.55, P.oak);
  }

  return [
    { faces: podium.faces, labels: [{ name: "Skulpturenhalle", at: [midX, 1.1, midZ] }] },
    { faces: main.faces, labels: [{ name: "Apsissaal", at: [apseX, 1.1, midZ] }, { name: "Romantik-Galerie", at: [midX, 1.0, midZ] }] },
    { faces: upper.faces, labels: [{ name: "Impressionismus-Saal", at: [midX, 1.0, midZ] }] },
  ];
}

export const ALTE_NATIONALGALERIE_LANDMARK: MapLandmark = {
  top: 28 / CITY_UNIT,
  draw: drawAlteNationalgalerie,
  plan(_map, b) {
    const { u } = orientedBox(b.rings[0] ?? []);
    return {
      floors: [
        [room("reception", "Foyer", 2), room("gallery", "Skulpturensaal", 3)],
        [room("gallery", "Caspar-David-Friedrich-Saal", 3), room("gallery", "Apsissaal", 2)],
        [room("gallery", "Menzel-Saal", 3), room("gallery", "Impressionisten", 2)],
      ],
      spare: roomCycle([["gallery", "Gemäldegalerie"], ["gallery", "Kabinett"], ["storage", "Depot"]]),
      storeys: 3,
      eave: metres(21.2),
      axis: u,
      hall: { width: 7.5, through: b.centre },
      finish: ALTE_NATIONALGALERIE_FINISH,
      what: "Corinthian temple on its high podium with double staircase and Friedrich Wilhelm IV equestrian statue",
      fixtures: alteNationalgalerieFixtures,
    };
  },
};
