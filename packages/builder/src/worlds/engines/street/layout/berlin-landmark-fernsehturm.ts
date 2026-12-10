// Berliner Fernsehturm (Hermann Henselmann, Fritz Dieter, Gunter Franke, Walter Herzog, 1969):
// 368 m television tower at Alexanderplatz with its folded-roof base pavilion, 250 m concrete shaft,
// 32 m faceted stainless-steel sphere (203 m observation deck and 207 m rotating Sphere cafe/restaurant),
// 118 m red-and-white banded antenna mast, night illumination, and 40 s high-speed passenger lifts.
import {
  cafeTable, citySolids, illuminated, selfLit, type CitySolids, type Material, type MeshFace, inFootprint, orientedBox, type PlanRoom, roomPieces,
} from "../../../shared/layout/index.ts";
import type { FloorFixtures, PlaceFrame, VerticalLink } from "../../../shared/layout/index.ts";
import { centreOf, edgesOf, facing, lathe, opening, polygon, prism } from "./amsterdam-landmark-kit.ts";
import { metres } from "./berlin-landmark-civic.ts";
import type { MapLandmark } from "./city-landmark-types.ts";
import type { CityMap, MapBuilding } from "./city-map-data.ts";
import { CITY_UNIT } from "./city-map-format.ts";
import { room } from "./city-map-rooms.ts";
import { BERLIN_PALETTE as P, FERNSEHTURM_FINISH, FERNSEHTURM_LOOK as LOOK } from "./skin-berlin-landmarks.ts";
import type { Point2, Point3 } from "./street-path-types.ts";

const TAU = Math.PI * 2;
const FLOOR = .136;

export const FERNSEHTURM_TOP = metres(368);
export const FERNSEHTURM_DECK_Y = metres(203);
export const FERNSEHTURM_CAFE_Y = metres(207);
export const FERNSEHTURM_LIFT_SECONDS = 40;
export const FERNSEHTURM_LIFT_CAPACITY = 12;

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
    m.face([pIn0, pV0, pPeak, pInMid], LOOK.roofLight, facing(nL) + .08);
    m.face([pInMid, pPeak, pV1, pIn1], LOOK.roofShade, facing(nR) - .04);
    // Triangular gable fascia at the overhanging outer eave of each fold.
    m.face([pV0, pPeak, pSoffitPeak, pSoffitV0], P.concrete, facing(nL));
    m.face([pPeak, pV1, pSoffitV1, pSoffitPeak], P.steelDark, facing(nR) * .85);
    // Underside soffit triangle visible from street level.
    m.face([pSoffitV0, pSoffitPeak, pSoffitV1], LOOK.roofSoffit, .72);
    // Slender perimeter concrete pier tying each valley fold down to the granite plinth.
    const pierR = metres(14.35);
    m.box(cx + pierR * Math.cos(a0), metres(1.4), cz + pierR * Math.sin(a0), metres(.5), metres(6.6), metres(.5), P.concrete, a0);
  }
}

// Draws one watertight diamond-faceted stainless-steel cladding band on the sphere, softly uplighted after dusk.
function drawFacetedBand(
  m: CitySolids, cx: number, cz: number, r0: number, y0: number, r1: number, y1: number,
  sides: number, bandIndex: number, uplightBias: number,
): void {
  const low = polygon(cx, cz, r0, sides), high = polygon(cx, cz, r1, sides);
  for (let i = 0; i < sides; i++) {
    const j = (i + 1) % sides;
    const midA = (i + .5) * TAU / sides;
    // Cross-glint sheen reminiscent of the real pyramidal stainless-steel panels ("Rache des Papstes" reflection).
    const glint = Math.abs(Math.cos(midA * 2)) > .88 ? .11 : 0;
    const a: Point3 = [low[i]![0], y0, low[i]![1]];
    const b: Point3 = [low[j]![0], y0, low[j]![1]];
    const c: Point3 = [high[j]![0], y1, high[j]![1]];
    const d: Point3 = [high[i]![0], y1, high[i]![1]];
    const s0 = LOOK.steelFacets[(i + bandIndex) % LOOK.steelFacets.length]!;
    const s1 = LOOK.steelFacets[(i + bandIndex + 1) % LOOK.steelFacets.length]!;
    const base = facing([Math.cos(midA), Math.sin(midA)]) * .78 + uplightBias + glint;
    const l0 = Math.min(.92, Math.max(.52, base + .06));
    const l1 = Math.min(.88, Math.max(.48, base - .06));
    // Alternate diagonal per cell so adjacent triangles form a seamless diamond facet lattice with zero gaps.
    if ((i + bandIndex) % 2 === 0) {
      m.face([a, b, c], selfLit(s0, true), l0);
      m.face([a, c, d], selfLit(s1, true), l1);
    } else {
      m.face([a, b, d], selfLit(s0, true), l0);
      m.face([b, c, d], selfLit(s1, true), l1);
    }
  }
}

// Draws one angled faceted panoramic window ring on the sphere with sloped structural mullions following the contour.
function drawSphereWindows(
  m: CitySolids, cx: number, cz: number, rBot: number, yBot: number, rTop: number, yTop: number,
  sides: number, glass: Material,
): void {
  const low = polygon(cx, cz, rBot, sides), high = polygon(cx, cz, rTop, sides);
  const ribW = .045;
  for (let i = 0; i < sides; i++) {
    const j = (i + 1) % sides;
    const a = low[i]!, b = low[j]!, c = high[j]!, d = high[i]!;
    const ang = (i + .5) * TAU / sides;
    m.face([[a[0], yBot, a[1]], [b[0], yBot, b[1]], [c[0], yTop, c[1]], [d[0], yTop, d[1]]], glass, facing([Math.cos(ang), Math.sin(ang)]));
    // Slim sloped steel mullion fin following the exact sphere incline at each facet seam.
    const ma = i * TAU / sides, tx = -Math.sin(ma) * ribW, tz = Math.cos(ma) * ribW;
    const rb = rBot + .04, rt = rTop + .04;
    const bx = cx + rb * Math.cos(ma), bz = cz + rb * Math.sin(ma);
    const ux = cx + rt * Math.cos(ma), uz = cz + rt * Math.sin(ma);
    m.face([
      [bx - tx, yBot, bz - tz], [bx + tx, yBot, bz + tz],
      [ux + tx, yTop, uz + tz], [ux - tx, yTop, uz - tz],
    ], P.steelDark, facing([Math.cos(ma), Math.sin(ma)]));
  }
}

/** Exterior of the Berliner Fernsehturm at real dimensions (368 m total height). */
export function drawFernsehturm(m: CitySolids, _map: CityMap, b: MapBuilding): number {
  const [x, z] = centreOf(b.rings[0] ?? []);
  const podium = polygon(x, z, metres(15.2), 16, Math.PI / 16);
  const pavilion = polygon(x, z, metres(13.8), 16, Math.PI / 16);
  const glass = illuminated(LOOK.windowGlass, true);

  // 1. Base pavilion: stepped granite plinth, dark-glazed curtain wall (warmly lit at night), piers, folded roof.
  prism(m, podium, 0, metres(1.4), P.plinth, P.concrete);
  prism(m, pavilion, metres(1.4), metres(8.0), LOOK.windowGlass, P.concrete);
  for (const e of edgesOf(pavilion)) {
    opening(m, e, {
      at: e.length / 2, y: metres(1.8), width: e.length * .84, height: metres(5.6), head: "square",
      glass, frame: P.steelDark, mullions: 2, transoms: 1,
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
  // Subtle flush slip-form concrete horizontal seam rings for scale along the 190 m shaft.
  for (const h of [35, 70, 105, 140, 175]) {
    const t = h / 186, rCollar = metres(8.0 - t * 3.4) + .015;
    lathe(m, x, z, [[rCollar, metres(h)], [rCollar, metres(h + .55)]], 24, LOOK.concreteSeam);
  }
  // Subtle architectural night uplight bands at the shaft root and under the sphere neck collar.
  lathe(m, x, z, [[metres(7.85), metres(10.4)], [metres(7.78), metres(12.2)]], 24, selfLit(LOOK.uplight, true));
  lathe(m, x, z, [[metres(4.9), metres(188.8)], [metres(5.35), metres(191.2)]], 24, selfLit(LOOK.uplight, true));

  // 3. 32 m diamond-faceted stainless-steel sphere centred at 207 m (191 m to 223 m), illuminated at night.
  const sphereR = metres(16.0), sphereSides = 24;
  const lowerBands: [number, number][] = [
    [metres(5.2), metres(191.2)], [sphereR * .54, metres(193.0)], [sphereR * .78, metres(195.8)],
    [sphereR * .93, metres(199.0)], [sphereR * .985, metres(202.2)],
  ];
  for (let i = 0; i + 1 < lowerBands.length; i++) {
    drawFacetedBand(m, x, z, lowerBands[i]![0], lowerBands[i]![1], lowerBands[i + 1]![0], lowerBands[i + 1]![1], sphereSides, i, .06);
  }
  // Lower window sill rim and 203 m Observation Deck (Aussichtsetage) panoramic windows.
  lathe(m, x, z, [[sphereR * .992, metres(201.9)], [sphereR * .994, metres(202.3)]], sphereSides, P.steelDark);
  drawSphereWindows(m, x, z, sphereR * .986, metres(202.3), sphereR * 1.004, metres(205.5), sphereSides, glass);
  // Equatorial stainless-steel structural ring separating deck (203 m) and rotating restaurant (207 m).
  lathe(m, x, z, [[sphereR * 1.016, metres(205.5)], [sphereR * 1.016, metres(206.7)]], sphereSides, selfLit(LOOK.steelBelt, true));
  // Upper panoramic window band (207 m Sphere Restaurant / Telecafe) and brow rim.
  drawSphereWindows(m, x, z, sphereR * 1.003, metres(206.7), sphereR * .97, metres(209.8), sphereSides, glass);
  lathe(m, x, z, [[sphereR * .976, metres(209.7)], [sphereR * .972, metres(210.1)]], sphereSides, P.steelDark);
  // Upper diamond-faceted stainless-steel dome cap (210.1 m to 223 m).
  const upperBands: [number, number][] = [
    [sphereR * .97, metres(210.0)], [sphereR * .89, metres(213.4)], [sphereR * .72, metres(217.2)],
    [sphereR * .47, metres(220.6)], [metres(4.6), metres(223.0)],
  ];
  for (let i = 0; i + 1 < upperBands.length; i++) {
    drawFacetedBand(m, x, z, upperBands[i]![0], upperBands[i]![1], upperBands[i + 1]![0], upperBands[i + 1]![1], sphereSides, i + 4, .01);
  }

  // 4. Upper broadcast galleries & stepped equipment neck (223 m to 250 m).
  lathe(m, x, z, [[metres(4.75), metres(222.8)], [metres(4.8), metres(224.2)]], 20, selfLit(LOOK.uplight, true));
  lathe(m, x, z, [
    [metres(4.6), metres(223.0)], [metres(4.9), metres(227.5)], [metres(4.3), metres(235.0)],
    [metres(3.9), metres(244.0)], [metres(3.5), metres(250.0)],
  ], 20, P.concrete);
  for (const [h, rad] of [[227.5, 5.5], [235.0, 5.0], [243.5, 4.4]] as const) {
    lathe(m, x, z, [[metres(rad - .3), metres(h)], [metres(rad), metres(h + .5)], [metres(rad), metres(h + 1.4)], [metres(rad - .4), metres(h + 1.5)]], 20, P.steelDark);
  }
  lathe(m, x, z, [[metres(3.6), metres(249.2)], [metres(2.3), metres(250.4)]], 16, P.steel);

  // 5. 118 m red-and-white banded steel antenna mast (250 m to 368 m) + red aviation warning beacons.
  const bands = 9, mastBase = metres(250);
  for (let i = 0; i < bands; i++) {
    const t0 = i / bands, t1 = (i + 1) / bands;
    const y0 = mastBase + t0 * (FERNSEHTURM_TOP - mastBase);
    const y1 = mastBase + t1 * (FERNSEHTURM_TOP - mastBase);
    const r0 = metres(2.15 * (1 - t0 * .84));
    const r1 = metres(2.15 * (1 - (t1 === 1 ? .92 : t1 * .84)));
    lathe(m, x, z, [[r0, y0], [r1, y1]], 12, i % 2 === 0 ? LOOK.mastRed : LOOK.mastWhite);
  }
  for (const h of [263, 289, 315, 341, 361, 367.4]) {
    const t = (h - 250) / 118, br = metres(2.15 * (1 - t * .84)) + .26;
    lathe(m, x, z, [[br, metres(h) - .3], [br, metres(h) + .3]], 10, selfLit(LOOK.beaconRed, true));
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
    m.box(px, FLOOR, pz, .09, 1.35, .11, P.steelDark, a);
    const midA = (i + .5) * TAU / sides, mx = cx + (rOut - .04) * Math.cos(midA), mz = cz + (rOut - .04) * Math.sin(midA);
    const chord = rOut * TAU / sides * .86;
    if (inside(frame, mx, mz, .08)) {
      m.box(mx, FLOOR, mz, .12, .42, chord, P.steel, midA);
      m.box(mx, FLOOR + .44, mz, .04, .78, chord * .92, glass, midA);
      if (rail) {
        const rx = cx + (rOut - .32) * Math.cos(midA), rz = cz + (rOut - .32) * Math.sin(midA);
        if (inside(frame, rx, rz, .08)) {
          m.box(rx, FLOOR + .58, rz, .05, .05, chord * .94, LOOK.railSteel, midA);
          m.box(rx, FLOOR, rz, .04, .6, .04, LOOK.railSteel);
        }
      }
    }
  }
}

// The cafe's counter room comes from the furnishing kit (plan-furnish-cafe.ts); round the rest of the floor the kit's
// tables for two stand along the panoramic glass, each under a warm pendant, with an inner ring beside the walk.
function windowTables(frame: PlaceFrame, rooms: readonly PlanRoom[], cx: number, cz: number, r: number, k: number): MeshFace[] {
  const local = citySolids(), clear = roomPieces(frame, rooms).map(({ strip }) => strip);
  const [h0, h1] = frame.layout.hall;
  const free = (x: number, z: number): boolean => inside(frame, x, z, .55)
    && !clear.some(([l, rr, n, f]) => x > l - .7 && x < rr + .7 && z > n - .7 && z < f + .7);
  for (const [ring, off, walk] of [[r * .8, 0, true], [r * .52, .5, false]] as const) {
    const count = Math.floor(TAU * ring / (2.2 * k));
    for (let i = 0; i < count; i++) {
      const a = (i + off) * TAU / count, x = cx + ring * Math.cos(a), z = cz + ring * Math.sin(a);
      if ((walk || z < h0 - .4 || z > h1 + .4) && free(x, z)) cafeTable(local, x / k, z / k, a + Math.PI / 2, true);
    }
  }
  return local.faces.map((face) => ({ ...face, points: face.points.map(([x, y, z]) => [(x ?? 0) * k, (y ?? 0) * k, (z ?? 0) * k]) }));
}

/** Three-level interior fixtures for the Berliner Fernsehturm: base pavilion, 203 m observation deck, and 207 m Sphere cafe. */
export function fernsehturmFixtures(frame: PlaceFrame, floors: readonly (readonly PlanRoom[])[] = []): FloorFixtures[] {
  const [z0, z1] = frame.layout.hall, [x0, x1] = frame.layout.hallRun;
  const midX = 0, midZ = (z0 + z1) / 2, k = frame.layout.scale;
  const outerR = Math.min(Math.abs(x0), Math.abs(x1), 6.0) - .28;
  const glass = illuminated(LOOK.windowGlass, true);

  // Floor 0: Base pavilion (Eingangshalle, ticket counter, roped queue, central concrete lift core).
  const ground = citySolids();
  safeRing(ground, frame, midX, midZ, .9, outerR * .96, FLOOR, LOOK.terrazzo, 24);
  safeRing(ground, frame, midX, midZ, 1.5, 2.2, FLOOR + .004, LOOK.terrazzoAccent, 24);
  if (inside(frame, 0, midZ - 1.12, .6)) lathe(ground, 0, midZ - 1.12, [[.78, FLOOR], [.78, 2.0]], 16, P.concrete);
  if (inside(frame, x0 + 1.5, midZ - 1.35, .45)) {
    ground.box(x0 + 1.5, FLOOR, midZ - 1.35, 1.8, .72, .52, P.oak);
    ground.box(x0 + 1.5, FLOOR + .72, midZ - 1.35, 1.86, .06, .58, P.marble);
    ground.box(x0 + 1.5, FLOOR + 1.15, midZ - 1.55, 1.2, .36, .06, illuminated(P.lampWarm, true));
  }
  for (const side of [-1, 1]) {
    const qz = midZ + side * 1.05;
    for (let qx = x0 + 1.2; qx <= -1.1; qx += .85) {
      if (!inside(frame, qx, qz, .15)) continue;
      ground.box(qx, FLOOR, qz, .06, .62, .06, P.steelDark);
      if (qx + .85 <= -1.1 && inside(frame, qx + .42, qz, .12)) {
        ground.box(qx + .42, FLOOR + .52, qz, .82, .04, .03, LOOK.queueRope);
      }
    }
  }
  for (let i = 0; i < 12; i++) {
    const a = i * TAU / 12, px = outerR * .95 * Math.cos(a), pz = outerR * .95 * Math.sin(a);
    if (inside(frame, px, pz, .15)) ground.box(px, FLOOR, pz, .22, 1.85, .22, P.concrete, a);
  }

  // Floor 1: Observation deck at 203 m (Aussichtsetage, Bar 203, deck railing, panoramic windows, shaft guide rails).
  const deck = citySolids();
  safeRing(deck, frame, midX, midZ, 1.1, outerR, FLOOR, LOOK.deckFloor, 30);
  safeRing(deck, frame, midX, midZ, outerR - .9, outerR, FLOOR + .005, LOOK.deckTrim, 30);
  if (inside(frame, 0, midZ - 1.25, .6)) lathe(deck, 0, midZ - 1.25, [[.86, FLOOR], [.86, 2.0]], 16, P.steelDark);
  for (const dx of [-.52, .52]) {
    if (inside(frame, dx, midZ - .55, .12)) {
      deck.box(dx, -metres(202.2), midZ - .55, .07, metres(202.2), .07, P.steelDark);
    }
  }
  if (inside(frame, -2.6, midZ + 1.25, .5)) {
    deck.box(-2.6, FLOOR, midZ + 1.25, 2.1, .76, .58, LOOK.barDark);
    deck.box(-2.6, FLOOR + .76, midZ + 1.25, 2.18, .06, .64, P.marble);
    deck.box(-2.9, FLOOR + .82, midZ + 1.25, .36, .28, .28, P.steel);
    for (const sx of [-3.3, -2.6, -1.9]) {
      if (inside(frame, sx, midZ + .78, .16)) deck.box(sx, FLOOR, midZ + .78, .24, .54, .24, P.crimson);
    }
  }
  perimeterWindows(deck, frame, midX, midZ, outerR, glass, true);

  // Floor 2: Rotating Sphere Restaurant / Cafe at 207 m (Drehring, panoramic cafe tables, service bar, windows).
  const cafe = citySolids();
  safeRing(cafe, frame, midX, midZ, 1.0, 1.7, FLOOR, LOOK.cafeCore, 30);
  safeRing(cafe, frame, midX, midZ, 1.7, outerR * .98, FLOOR + .006, LOOK.woodRing, 30);
  if (inside(frame, 0, midZ - 1.25, .6)) lathe(cafe, 0, midZ - 1.25, [[.9, FLOOR], [.9, 1.9]], 16, P.oak);
  perimeterWindows(cafe, frame, midX, midZ, outerR, glass, false);

  return [
    {
      faces: ground.faces,
      labels: [
        { name: "Warteschlange", at: [x0 + 2.2, 1.0, midZ + 1.1] },
        { name: "Aufzüge (40 s)", at: [0, 1.4, midZ - .6] },
      ],
    },
    {
      faces: deck.faces,
      labels: [
        { name: "Aufzüge", at: [0, 1.4, midZ - .6] },
      ],
    },
    {
      faces: [...cafe.faces, ...windowTables(frame, floors[2] ?? [], midX, midZ, outerR, k)],
      labels: [
        { name: "Drehring", at: [-outerR * .72, 1.1, midZ] },
      ],
    },
  ];
}

const PAVILION_SPARES = [["waiting", "Wartebereich"], ["waiting", "Foyer"]] as const;
const DECK_SPARES = [["waiting", "Panoramadeck"], ["waiting", "Aussichtsgalerie"]] as const;
const CAFE_SPARES = [["cafe", "Fensterplätze"]] as const;

const FERNSEHTURM_LIFTS: readonly VerticalLink[] = [
  { id: "main-lift", kind: "lift", floors: [0, 1], at: [0, 0], rideSeconds: FERNSEHTURM_LIFT_SECONDS, capacity: FERNSEHTURM_LIFT_CAPACITY },
];

/** Bespoke MapLandmark for Berliner Fernsehturm: 368 m exterior, 3 floors (0 m, 203 m, 207 m), 40 s lift to sphere. */
export const FERNSEHTURM: MapLandmark = {
  top: 368 / CITY_UNIT + 2,
  noRoofName: true,
  draw: drawFernsehturm,
  plan(_map, b, own, name) {
    const { u } = orientedBox(b.rings[0] ?? []);
    const allPeople = own.flat().flatMap((r) => r.people);
    const deckStaff = allPeople.filter((p) => /technician|engineer|tower host|deck/i.test(p.role ?? "") && !/cafe/i.test(p.role ?? ""));
    const cafeStaff = allPeople.filter((p) => !deckStaff.includes(p));
    return {
      floors: [
        [room("reception", "Eingangshalle", 2), room("ticket-hall", "Kasse", 2)],
        [{ type: "cafe", name: "Bar 203", people: deckStaff, share: 2 }, room("waiting", "Aussichtsetage (203 m)", 2)],
        // The Sphere is one open coffee shop round the lift core, named after the place that runs it.
        [{ type: "cafe", name: name ?? "Sphere Café", people: cafeStaff, share: 4 }, room("cafe", "Fensterplätze", 3)],
      ],
      spare(floor, slot) {
        const list = floor === 0 ? PAVILION_SPARES : floor === 1 ? DECK_SPARES : CAFE_SPARES;
        const [type, name] = list[slot % list.length]!;
        return room(type, name);
      },
      storeys: 3,
      fill: false,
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
