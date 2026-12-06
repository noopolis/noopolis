// Berliner Fernsehturm (Hermann Henselmann, Fritz Dieter, Gunter Franke, Walter Herzog, 1969):
// 368 m television tower at Alexanderplatz with its folded-roof base pavilion, 250 m concrete shaft,
// 32 m faceted stainless-steel sphere (203 m observation deck and 207 m rotating Sphere cafe/restaurant),
// 118 m red-and-white banded antenna mast, night illumination, and 40 s high-speed passenger lifts.
import { citySolids, illuminated, selfLit, type CitySolids, type Material } from "../../../shared/layout/city-solids.ts";
import { inFootprint, orientedBox } from "../../../shared/layout/footprint-geometry.ts";
import type { FloorFixtures, PlaceFrame } from "../../../shared/layout/place-frame.ts";
import type { VerticalLink } from "../../../shared/layout/vertical-links.ts";
import { centreOf, edgesOf, facing, lathe, opening, polygon, prism } from "./amsterdam-landmark-kit.ts";
import { metres } from "./berlin-landmark-civic.ts";
import type { MapLandmark } from "./city-landmark-types.ts";
import type { CityMap, MapBuilding } from "./city-map-data.ts";
import { CITY_UNIT } from "./city-map-format.ts";
import { room } from "./city-map-rooms.ts";
import { BERLIN_PALETTE as P, FERNSEHTURM_FINISH } from "./skin-berlin-landmarks.ts";
import type { Point2, Point3 } from "./street-path-types.ts";
import type { StreetRoom } from "./street-scene.ts";

const TAU = Math.PI * 2;
const FLOOR = .136;

export const FERNSEHTURM_TOP = metres(368);
export const FERNSEHTURM_DECK_Y = metres(203);
export const FERNSEHTURM_CAFE_Y = metres(207);
export const FERNSEHTURM_LIFT_SECONDS = 40;
export const FERNSEHTURM_LIFT_CAPACITY = 12;

// Stainless-steel facet shades for the sphere's pyramidal cladding panels and roof folds.
const STEEL_FACETS = ["#c8d1d9", "#b5c0c9", "#d3dbe2", "#a5b0ba"] as const;
const ROOF_LIGHT = "#d6d3cb";
const ROOF_SHADE = "#9b9992";
const ROOF_SOFFIT = "#6d7176";
const CAFE_GLOW = "#f7dc9c";
const MAST_RED = "#cc2622";
const WOOD_RING = "#9e734e";
const RAIL_STEEL = "#49545c";
const BAR_DARK = "#353c42";
const QUEUE_ROPE = "#a6302d";

const inside = (frame: PlaceFrame, x: number, z: number, pad = .18): boolean =>
  [[0, 0], [pad, 0], [-pad, 0], [0, pad], [0, -pad]].every(([dx, dz]) => inFootprint([x + dx!, z + dz!], frame.rings));

// Draws a radial folded-plate concrete roof (Faltwerk) from shaft radius rIn out to pleated ridge/valley eaves.
function drawFoldedPavilionRoof(m: CitySolids, cx: number, cz: number, rIn: number, rValley: number, rRidge: number): void {
  const folds = 16;
  const yShaft = metres(9.6), yValley = metres(8.1), yRidge = metres(10.8), ySoffit = metres(7.85);
  for (let i = 0; i < folds; i++) {
    const a0 = i * TAU / folds, aMid = (i + .5) * TAU / folds, a1 = (i + 1) * TAU / folds;
    const pIn0: Point3 = [cx + rIn * Math.cos(a0), yShaft, cz + rIn * Math.sin(a0)];
    const pIn1: Point3 = [cx + rIn * Math.cos(a1), yShaft, cz + rIn * Math.sin(a1)];
    const pInMid: Point3 = [cx + rIn * Math.cos(aMid), yShaft + metres(.55), cz + rIn * Math.sin(aMid)];
    const pV0: Point3 = [cx + rValley * Math.cos(a0), yValley, cz + rValley * Math.sin(a0)];
    const pV1: Point3 = [cx + rValley * Math.cos(a1), yValley, cz + rValley * Math.sin(a1)];
    const pPeak: Point3 = [cx + rRidge * Math.cos(aMid), yRidge, cz + rRidge * Math.sin(aMid)];
    const pSoffitPeak: Point3 = [cx + rRidge * Math.cos(aMid), yRidge - metres(.42), cz + rRidge * Math.sin(aMid)];
    const pSoffitV0: Point3 = [cx + rValley * Math.cos(a0), ySoffit, cz + rValley * Math.sin(a0)];
    const pSoffitV1: Point3 = [cx + rValley * Math.cos(a1), ySoffit, cz + rValley * Math.sin(a1)];
    const nL: Point2 = [Math.cos(a0 + .25 * TAU / folds), Math.sin(a0 + .25 * TAU / folds)];
    const nR: Point2 = [Math.cos(a0 + .75 * TAU / folds), Math.sin(a0 + .75 * TAU / folds)];
    // Two opposing pleated roof slopes per fold (bright face + shaded face create crisp zigzag rhythm).
    m.face([pIn0, pV0, pPeak, pInMid], ROOF_LIGHT, facing(nL) + .08);
    m.face([pInMid, pPeak, pV1, pIn1], ROOF_SHADE, facing(nR) - .04);
    // Triangular gable fascia at the overhanging outer eave of each fold.
    m.face([pV0, pPeak, pSoffitPeak, pSoffitV0], P.concrete, facing(nL));
    m.face([pPeak, pV1, pSoffitV1, pSoffitPeak], P.steelDark, facing(nR) * .85);
    // Underside soffit triangle visible from street level.
    m.face([pSoffitV0, pSoffitPeak, pSoffitV1], ROOF_SOFFIT, .72);
  }
}

// Draws faceted stainless-steel cladding bands on the sphere with alternating diamond sheen.
function drawFacetedBand(
  m: CitySolids, cx: number, cz: number, r0: number, y0: number, r1: number, y1: number,
  sides: number, bandIndex: number,
): void {
  const phase = (bandIndex % 2) * Math.PI / sides;
  const low = polygon(cx, cz, r0, sides, phase), high = polygon(cx, cz, r1, sides, phase);
  for (let i = 0; i < sides; i++) {
    const j = (i + 1) % sides;
    const midA = phase + (i + .5) * TAU / sides;
    // Slight cross-glint highlight on sunlit facets reminiscent of the real pyramidal steel cladding.
    const glint = Math.abs(Math.cos(midA * 2)) > .86 ? .1 : 0;
    const shade = STEEL_FACETS[(i + bandIndex) % STEEL_FACETS.length]!;
    const light = Math.min(1.08, facing([Math.cos(midA), Math.sin(midA)]) + (r1 < r0 ? .06 : -.02) + glint);
    const a = low[i]!, b = low[j]!, c = high[j]!, d = high[i]!;
    m.face([[a[0], y0, a[1]], [b[0], y0, b[1]], [c[0], y1, c[1]], [d[0], y1, d[1]]], shade, light);
  }
}

// Draws one angled faceted panoramic window ring on the sphere with structural steel mullions.
function drawSphereWindows(
  m: CitySolids, cx: number, cz: number, rBot: number, yBot: number, rTop: number, yTop: number,
  sides: number, glass: Material,
): void {
  const low = polygon(cx, cz, rBot, sides), high = polygon(cx, cz, rTop, sides);
  for (let i = 0; i < sides; i++) {
    const j = (i + 1) % sides;
    const a = low[i]!, b = low[j]!, c = high[j]!, d = high[i]!;
    const ang = (i + .5) * TAU / sides;
    m.face([[a[0], yBot, a[1]], [b[0], yBot, b[1]], [c[0], yTop, c[1]], [d[0], yTop, d[1]]], glass, facing([Math.cos(ang), Math.sin(ang)]));
    // Crisp dark steel mullion fin along each facet seam.
    const ma = i * TAU / sides, rm = (rBot + rTop) / 2 + .06;
    m.box(cx + rm * Math.cos(ma), yBot, cz + rm * Math.sin(ma), .1, yTop - yBot, .14, P.steelDark, ma);
  }
}

/** Exterior of the Berliner Fernsehturm at real dimensions (368 m total height). */
export function drawFernsehturm(m: CitySolids, _map: CityMap, b: MapBuilding): number {
  const [x, z] = centreOf(b.rings[0] ?? []);
  const octR = metres(15.2);
  const podium = polygon(x, z, octR, 16, Math.PI / 16);
  const pavilion = polygon(x, z, metres(13.8), 16, Math.PI / 16);

  // 1. Base pavilion: stepped granite plinth, glazed curtain wall, entrance canopy, and folded roof (Faltwerk).
  prism(m, podium, 0, metres(1.4), P.plinth, P.concrete);
  prism(m, pavilion, metres(1.4), metres(8.0), P.glass, P.concrete);
  for (const e of edgesOf(pavilion)) {
    opening(m, e, {
      at: e.length / 2, y: metres(1.8), width: e.length * .84, height: metres(5.6), head: "square",
      glass: illuminated(P.lampWarm, true), frame: P.steelDark, mullions: 2, transoms: 1,
    });
  }
  drawFoldedPavilionRoof(m, x, z, metres(8.0), metres(15.2), metres(16.6));

  // 2. Reinforced concrete shaft (tapers from 16 m base diameter to 9.2 m under sphere, rising to 250 m).
  const shaftProfile: [number, number][] = [
    [metres(8.0), 0], [metres(7.5), metres(20)], [metres(6.7), metres(55)],
    [metres(5.9), metres(100)], [metres(5.2), metres(145)], [metres(4.6), metres(186)],
    [metres(5.2), metres(191.5)],
  ];
  lathe(m, x, z, shaftProfile, 24, P.concrete);
  // Subtle slip-form concrete horizontal seam collars for scale along the 190 m shaft.
  for (const h of [35, 70, 105, 140, 175]) {
    const t = h / 186, rCollar = metres(8.0 - t * 3.4) + .05;
    lathe(m, x, z, [[rCollar, metres(h)], [rCollar, metres(h + 1.1)]], 24, P.plinth);
  }
  // Warm subtle night uplight band under the sphere neck collar.
  lathe(m, x, z, [[metres(4.9), metres(189.2)], [metres(5.35), metres(191.2)]], 24, selfLit("#c8c2b4", true));

  // 3. 32 m faceted stainless-steel sphere centred at 207 m (191 m to 223 m).
  const sphereR = metres(16.0);
  const lowerBands: [number, number][] = [
    [metres(5.2), metres(191.2)], [sphereR * .54, metres(193.0)], [sphereR * .78, metres(195.8)],
    [sphereR * .93, metres(199.0)], [sphereR * .985, metres(202.2)],
  ];
  for (let i = 0; i + 1 < lowerBands.length; i++) {
    drawFacetedBand(m, x, z, lowerBands[i]![0], lowerBands[i]![1], lowerBands[i + 1]![0], lowerBands[i + 1]![1], 30, i);
  }
  // Lower panoramic window band (203 m Observation Deck / Aussichtsetage): cool-white night glow.
  drawSphereWindows(m, x, z, sphereR * .988, metres(202.2), sphereR * 1.008, metres(205.5), 30, selfLit(P.sphereGlow, true));
  // Equatorial stainless-steel structural ring separating deck (203 m) and rotating restaurant (207 m).
  lathe(m, x, z, [[sphereR * 1.015, metres(205.5)], [sphereR * 1.015, metres(206.7)]], 30, P.steel);
  // Upper panoramic window band (207 m Sphere Restaurant / Telecafe): warm cafe night glow.
  drawSphereWindows(m, x, z, sphereR * 1.005, metres(206.7), sphereR * .972, metres(209.8), 30, selfLit(CAFE_GLOW, true));
  // Upper faceted stainless-steel dome cap (209.8 m to 223 m).
  const upperBands: [number, number][] = [
    [sphereR * .972, metres(209.8)], [sphereR * .89, metres(213.4)], [sphereR * .72, metres(217.2)],
    [sphereR * .47, metres(220.6)], [metres(4.6), metres(223.0)],
  ];
  for (let i = 0; i + 1 < upperBands.length; i++) {
    drawFacetedBand(m, x, z, upperBands[i]![0], upperBands[i]![1], upperBands[i + 1]![0], upperBands[i + 1]![1], 30, i + 4);
  }

  // 4. Upper broadcast galleries & stepped equipment neck (223 m to 250 m).
  lathe(m, x, z, [
    [metres(4.6), metres(223.0)], [metres(4.9), metres(227.5)], [metres(4.3), metres(235.0)],
    [metres(3.9), metres(244.0)], [metres(3.5), metres(250.0)],
  ], 20, P.concrete);
  for (const [h, rad] of [[227.5, 5.5], [235.0, 5.0], [243.5, 4.4]] as const) {
    lathe(m, x, z, [[metres(rad - .3), metres(h)], [metres(rad), metres(h + .5)], [metres(rad), metres(h + 1.4)], [metres(rad - .4), metres(h + 1.5)]], 20, P.steelDark);
  }
  lathe(m, x, z, [[metres(3.6), metres(249.2)], [metres(2.3), metres(250.4)]], 16, P.steel);

  // 5. 118 m red-and-white banded steel antenna mast (250 m to 368 m) + red aviation beacons.
  const bands = 9, mastBase = metres(250);
  for (let i = 0; i < bands; i++) {
    const t0 = i / bands, t1 = (i + 1) / bands;
    const y0 = mastBase + t0 * (FERNSEHTURM_TOP - mastBase);
    const y1 = mastBase + t1 * (FERNSEHTURM_TOP - mastBase);
    const r0 = metres(2.15 * (1 - t0 * .84));
    const r1 = metres(2.15 * (1 - (t1 === 1 ? .92 : t1 * .84)));
    // Subtle self-lit aviation mast bands so the red/white spire stays recognisable at night as in reality.
    const bandColor = i % 2 === 0 ? selfLit(MAST_RED, true) : selfLit(P.mastWhite, true);
    lathe(m, x, z, [[r0, y0], [r1, y1]], 12, bandColor);
  }
  for (const h of [263, 289, 315, 341, 361, 367.4]) {
    const t = (h - 250) / 118, br = metres(2.15 * (1 - t * .84)) + .22;
    lathe(m, x, z, [[br, metres(h) - .24], [br, metres(h) + .24]], 10, selfLit(P.beaconRed, true));
  }
  return FERNSEHTURM_TOP;
}

// Draws a safe circular ring in plan coordinates, skipping any quad outside the footprint.
function safeRing(m: CitySolids, frame: PlaceFrame, cx: number, cz: number, r0: number, r1: number, y: number, color: Material, sides = 30): void {
  for (let i = 0; i < sides; i++) {
    const a = i * TAU / sides, b = (i + 1) * TAU / sides;
    const pt = (r: number, t: number): Point3 => [cx + r * Math.cos(t), y, cz + r * Math.sin(t)];
    const quad = [pt(r0, a), pt(r1, a), pt(r1, b), pt(r0, b)];
    if (quad.every(([px, , pz]) => inside(frame, px!, pz!, .06))) m.face(quad, color);
  }
}

// Draws panoramic perimeter window sills, mullions and safety deck railing inside the circular wall.
function perimeterWindows(m: CitySolids, frame: PlaceFrame, cx: number, cz: number, rOut: number, glass: Material, rail: boolean): void {
  const sides = 24;
  for (let i = 0; i < sides; i++) {
    const a = i * TAU / sides, px = cx + rOut * Math.cos(a), pz = cz + rOut * Math.sin(a);
    if (!inside(frame, px, pz, .1)) continue;
    // Angled panoramic mullion post and low window sill along the outer rim.
    m.box(px, FLOOR, pz, .09, 1.35, .11, P.steelDark, a);
    const midA = (i + .5) * TAU / sides, mx = cx + (rOut - .04) * Math.cos(midA), mz = cz + (rOut - .04) * Math.sin(midA);
    const chord = rOut * TAU / sides * .86;
    if (inside(frame, mx, mz, .08)) {
      m.box(mx, FLOOR, mz, .12, .42, chord, P.steel, midA);
      m.box(mx, FLOOR + .44, mz, .04, .78, chord * .92, glass, midA);
      if (rail) {
        const rx = cx + (rOut - .32) * Math.cos(midA), rz = cz + (rOut - .32) * Math.sin(midA);
        if (inside(frame, rx, rz, .08)) {
          m.box(rx, FLOOR + .58, rz, .05, .05, chord * .94, RAIL_STEEL, midA);
          m.box(rx, FLOOR, rz, .04, .6, .04, RAIL_STEEL);
        }
      }
    }
  }
}

/** Three-level interior fixtures for the Berliner Fernsehturm: base pavilion, 203 m observation deck, and 207 m Sphere cafe. */
export function fernsehturmFixtures(frame: PlaceFrame): FloorFixtures[] {
  const [z0, z1] = frame.layout.hall, [x0, x1] = frame.layout.hallRun;
  const midX = 0, midZ = (z0 + z1) / 2, k = frame.layout.scale;
  const outerR = Math.min(Math.abs(x0), Math.abs(x1), 6.0) - .28;

  // Floor 0: Base pavilion (Eingangshalle, ticket counter, roped queue, central concrete lift core).
  const ground = citySolids();
  safeRing(ground, frame, midX, midZ, .9, outerR * .96, FLOOR, "#cbc7be", 24);
  safeRing(ground, frame, midX, midZ, 1.5, 2.2, FLOOR + .004, "#b2aea4", 24);
  // Central concrete shaft pier behind the lift doors (offset toward -z so hallZ = 0 stays completely clear).
  if (inside(frame, 0, midZ - 1.25, .6)) lathe(ground, 0, midZ - 1.25, [[.82, FLOOR], [.82, 2.1]], 16, P.concrete);
  // Ticket desk & illuminated wait-time board near the street entrance side of the hall (-x).
  if (inside(frame, x0 + 1.5, midZ - 1.35, .45)) {
    ground.box(x0 + 1.5, FLOOR, midZ - 1.35, 1.8, .72, .52, P.oak);
    ground.box(x0 + 1.5, FLOOR + .72, midZ - 1.35, 1.86, .06, .58, P.marble);
    ground.box(x0 + 1.5, FLOOR + 1.15, midZ - 1.55, 1.2, .36, .06, illuminated(P.lampWarm, true));
  }
  // Roped queue stanchions guiding visitors cleanly toward the lift lobby on both sides of the central aisle.
  for (const side of [-1, 1]) {
    const qz = midZ + side * 1.05;
    for (let qx = x0 + 1.2; qx <= -1.1; qx += .85) {
      if (!inside(frame, qx, qz, .15)) continue;
      ground.box(qx, FLOOR, qz, .06, .62, .06, P.steelDark);
      if (qx + .85 <= -1.1 && inside(frame, qx + .42, qz, .12)) {
        ground.box(qx + .42, FLOOR + .52, qz, .82, .04, .03, QUEUE_ROPE);
      }
    }
  }
  // Perimeter folded-roof piers inside the pavilion glass wall.
  for (let i = 0; i < 12; i++) {
    const a = i * TAU / 12, px = outerR * .95 * Math.cos(a), pz = outerR * .95 * Math.sin(a);
    if (inside(frame, px, pz, .15)) ground.box(px, FLOOR, pz, .22, 1.85, .22, P.concrete, a);
  }

  // Floor 1: Observation deck at 203 m (Aussichtsetage, Bar 203, deck railing, panoramic windows, shaft guide rails).
  const deck = citySolids();
  safeRing(deck, frame, midX, midZ, 1.1, outerR, FLOOR, "#c4cacf", 30);
  safeRing(deck, frame, midX, midZ, outerR - .9, outerR, FLOOR + .005, "#aab3ba", 30);
  if (inside(frame, 0, midZ - 1.25, .6)) lathe(deck, 0, midZ - 1.25, [[.86, FLOOR], [.86, 2.0]], 16, P.steelDark);
  // Twin vertical lift guide rails visible inside the hollow shaft beneath the observation deck.
  for (const dx of [-.52, .52]) {
    if (inside(frame, dx, midZ - .55, .12)) {
      deck.box(dx, -metres(202.2), midZ - .55, .07, metres(202.2), .07, P.steelDark);
    }
  }
  // Bar 203 counter and stools placed in the wide western hall bays, clear of the central walk line.
  if (inside(frame, -2.6, midZ + 1.25, .5)) {
    deck.box(-2.6, FLOOR, midZ + 1.25, 2.1, .76, .58, BAR_DARK);
    deck.box(-2.6, FLOOR + .76, midZ + 1.25, 2.18, .06, .64, P.marble);
    deck.box(-2.9, FLOOR + .82, midZ + 1.25, .36, .28, .28, P.steel);
    for (const sx of [-3.3, -2.6, -1.9]) {
      if (inside(frame, sx, midZ + .78, .16)) deck.box(sx, FLOOR, midZ + .78, .24, .54, .24, P.crimson);
    }
  }
  perimeterWindows(deck, frame, midX, midZ, outerR, selfLit(P.sphereGlow, true), true);

  // Floor 2: Rotating Sphere Restaurant / Cafe at 207 m (Drehring, panoramic cafe tables, service bar, windows).
  const cafe = citySolids();
  // Fixed central terrazzo service floor and signature warm wooden revolving floor ring (Drehring).
  safeRing(cafe, frame, midX, midZ, 1.0, outerR * .62, FLOOR, "#c9c4bc", 30);
  safeRing(cafe, frame, midX, midZ, outerR * .62, outerR * .98, FLOOR + .006, WOOD_RING, 30);
  if (inside(frame, 0, midZ - 1.25, .6)) lathe(cafe, 0, midZ - 1.25, [[.9, FLOOR], [.9, 1.9]], 16, P.oak);
  // Espresso & cake counter along the central service core.
  if (inside(frame, -1.8, midZ - 1.32, .45)) {
    cafe.box(-1.8, FLOOR, midZ - 1.32, 1.6, .74, .48, BAR_DARK);
    cafe.box(-1.8, FLOOR + .74, midZ - 1.32, 1.66, .05, .52, P.marble);
  }
  // Round cafe tables with chairs arranged on the revolving ring along the panoramic windows (clear of hallZ).
  const tableR = outerR * .8;
  for (let i = 0; i < 12; i++) {
    const a = (i + .5) * TAU / 12, tx = midX + tableR * Math.cos(a), tz = midZ + tableR * Math.sin(a);
    // Leave the central hall corridor (|z - midZ| < 1.35 * k) and stair end unobstructed for walking.
    if (Math.abs(tz - midZ) < 1.35 * k && tx > -1) continue;
    if (!inside(frame, tx, tz, .45)) continue;
    lathe(cafe, tx, tz, [[.08, FLOOR], [.08, FLOOR + .52], [.34, FLOOR + .55]], 10, P.marble);
    for (const s of [-1, 1]) {
      const ca = a + s * .14, cx = midX + (tableR - .04) * Math.cos(ca), cz = midZ + (tableR - .04) * Math.sin(ca);
      if (inside(frame, cx, cz, .16)) cafe.box(cx, FLOOR, cz, .24, .4, .24, P.crimson, ca);
    }
  }
  perimeterWindows(cafe, frame, midX, midZ, outerR, selfLit(CAFE_GLOW, true), false);

  return [
    {
      faces: ground.faces,
      labels: [
        { name: "Eingangshalle", at: [x0 + 1.5, 1.1, midZ] },
        { name: "Aufzüge (40 s)", at: [0, 1.4, midZ - .6] },
      ],
    },
    {
      faces: deck.faces,
      labels: [
        { name: "Aussichtsetage (203 m)", at: [0, 1.2, midZ + outerR * .72] },
        { name: "Bar 203", at: [-2.6, 1.2, midZ + 1.25] },
        { name: "Aufzüge", at: [0, 1.4, midZ - .6] },
      ],
    },
    {
      faces: cafe.faces,
      labels: [
        { name: "Sphere Café (207 m)", at: [0, 1.2, midZ + outerR * .7] },
        { name: "Drehring", at: [-outerR * .72, 1.1, midZ] },
      ],
    },
  ];
}

const PAVILION_SPARES = [["waiting", "Wartebereich"], ["lobby", "Aufzugslobby"]] as const;
const DECK_SPARES = [["gallery", "Panoramadeck"], ["waiting", "Aussichtsgalerie"]] as const;
const CAFE_SPARES = [["cafe", "Fenstertische"], ["breakroom", "Kaffee-Lounge"]] as const;

const FERNSEHTURM_LIFTS: readonly VerticalLink[] = [
  { id: "main-lift", kind: "lift", floors: [0, 1], at: [0, 0], rideSeconds: FERNSEHTURM_LIFT_SECONDS, capacity: FERNSEHTURM_LIFT_CAPACITY },
];

/** Bespoke MapLandmark for Berliner Fernsehturm: 368 m exterior, 3 floors (0 m, 203 m, 207 m), 40 s lift to sphere. */
export const FERNSEHTURM: MapLandmark = {
  top: 368 / CITY_UNIT + 2,
  noRoofName: true,
  draw: drawFernsehturm,
  plan(_map, b, own) {
    const { u } = orientedBox(b.rings[0] ?? []);
    const allPeople = own.flat().flatMap((r) => r.people);
    const deckStaff = allPeople.filter((p) => /technician|engineer/i.test(p.role ?? ""));
    const cafeStaff = allPeople.filter((p) => !deckStaff.includes(p));
    return {
      floors: [
        [room("reception", "Eingangshalle", 2), room("ticket-hall", "Kasse", 2)],
        [{ type: "cafe", name: "Bar 203", people: deckStaff, share: 2 }, room("gallery", "Aussichtsetage", 2)],
        [{ type: "cafe", name: "Sphere Café", people: cafeStaff, share: 2 }, room("cafe", "Telecafé", 2)],
      ],
      spare(floor, slot) {
        const list = floor === 0 ? PAVILION_SPARES : floor === 1 ? DECK_SPARES : CAFE_SPARES;
        return room(...list[slot % list.length]!);
      },
      storeys: 3,
      eave: metres(10),
      levels: [.34, FERNSEHTURM_DECK_Y, FERNSEHTURM_CAFE_Y, metres(211.5)],
      ceilings: [metres(10), FERNSEHTURM_CAFE_Y, metres(211.5)],
      lifts: FERNSEHTURM_LIFTS,
      guestFloor: 2,
      axis: u,
      hall: { width: 3.6, through: b.centre },
      finish: FERNSEHTURM_FINISH,
      what: "Berlin's 368m TV tower: folded-roof pavilion, 40s high-speed lifts, 203m observation deck and 207m revolving Sphere café",
      fixtures: fernsehturmFixtures,
    };
  },
};
