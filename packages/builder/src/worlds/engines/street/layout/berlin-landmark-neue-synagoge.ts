// Neue Synagoge (Eduard Knoblauch & Friedrich August Stueler, 1866) on Oranienburger Strasse: Moorish Revival
// yellow brick and terracotta banded facade, triple arched entrance portal, twin flanking octagonal domed towers
// (36.8m), octagonal clerestory drum and iconic gilded ribbed main dome with Star of David finial (50.2m).
import { citySolids, illuminated, type CitySolids } from "../../../shared/layout/city-solids.ts";
import { earClip, keyhole, orientedBox, ringArea } from "../../../shared/layout/footprint-geometry.ts";
import type { FloorFixtures, PlaceFrame } from "../../../shared/layout/place-frame.ts";
import { band, centreOf, colonnade, edgesOf, lathe, opening, pilaster, polygon, prism, walls } from "./amsterdam-landmark-kit.ts";
import { metres, piecesOf } from "./berlin-landmark-civic.ts";
import { FLOOR_Y, hallBoxOf, hallSlabs, insidePlan, roomCycle, safeRing, TAU } from "./berlin-landmark-helpers.ts";
import type { MapLandmark } from "./city-landmark-types.ts";
import type { CityMap, MapBuilding } from "./city-map-data.ts";
import { CITY_UNIT } from "./city-map-format.ts";
import { room } from "./city-map-rooms.ts";
import { BERLIN_PALETTE as P, NEUE_SYNAGOGE_FINISH } from "./skin-berlin-landmarks.ts";
import type { Point2, Point3 } from "./street-path-types.ts";

export const NEUE_SYNAGOGE_HEIGHT = metres(50.2);

/** A ribbed gilded Moorish cupola over (cx, cz) with bulbous profile, prominent ribs and lantern finial. */
function drawGildedMoorishDome(
  m: CitySolids, cx: number, cz: number, r: number, baseY: number, domeTop: number, finialTop: number, ribs: number, main: boolean,
): void {
  const h = domeTop - baseY;
  // Slightly bulbous Moorish dome profile: widens slightly above spring line before curving smoothly to the apex.
  const profile: readonly [number, number][] = [
    [r * 1.0, baseY],
    [r * 1.09, baseY + h * 0.22],
    [r * 1.04, baseY + h * 0.44],
    [r * 0.84, baseY + h * 0.68],
    [r * 0.52, baseY + h * 0.86],
    [r * 0.18, domeTop],
  ];
  // Lower scalloped glazed/skylit drum band visible between the gilded dome ribs.
  lathe(m, cx, cz, [
    [r * 0.99, baseY],
    [r * 1.07, baseY + h * 0.22],
    [r * 1.02, baseY + h * 0.44],
  ], ribs, illuminated(P.glassDome, true), Math.PI / ribs);
  // Upper luminous burnished gold dome shell.
  lathe(m, cx, cz, profile.slice(2), ribs, P.goldBright, Math.PI / ribs);
  // Prominent gilded ribs rising from the base collar all the way to the crown ring.
  const ribW = main ? 0.16 : 0.1;
  for (let i = 0; i < ribs; i++) {
    const a = i * TAU / ribs, ca = Math.cos(a), sa = Math.sin(a), tx = -sa * ribW, tz = ca * ribW;
    for (let k = 0; k + 1 < profile.length; k++) {
      const [r0, y0] = profile[k]!, [r1, y1] = profile[k + 1]!;
      const p0: Point3 = [cx + (r0 + 0.1) * ca, y0, cz + (r0 + 0.1) * sa];
      const p1: Point3 = [cx + (r1 + 0.1) * ca, y1, cz + (r1 + 0.1) * sa];
      m.face([[p0[0] - tx, p0[1], p0[2] - tz], [p0[0] + tx, p0[1], p0[2] + tz], [p1[0] + tx, p1[1], p1[2] + tz], [p1[0] - tx, p1[1], p1[2] - tz]], P.goldBright, 0.98);
    }
  }
  // Golden base collar ring and scalloped crown lantern + finial.
  lathe(m, cx, cz, [[r * 1.06, baseY - 0.1], [r * 1.08, baseY + 0.24], [r * 1.02, baseY + 0.35]], ribs, P.gold, Math.PI / ribs);
  lathe(m, cx, cz, [[r * 0.24, domeTop - 0.1], [r * 0.2, domeTop + metres(0.9)], [0, domeTop + metres(1.4)]], 8, P.goldBright);
  m.box(cx, domeTop + metres(1.1), cz, 0.1, finialTop - domeTop - metres(1.1), 0.1, P.goldBright);
  if (main) {
    // Gilded orb and six-pointed Star of David finial at the 50.2m apex.
    const sy = finialTop - metres(0.95), sr = metres(0.85);
    lathe(m, cx, cz, [[0, sy - sr * 1.1], [sr * 0.45, sy - sr * 0.7], [0, sy - sr * 0.3]], 8, P.goldBright);
    m.face([[cx - sr, sy - sr * 0.45, cz], [cx + sr, sy - sr * 0.45, cz], [cx, sy + sr * 0.95, cz]], P.goldBright, 1);
    m.face([[cx - sr, sy + sr * 0.45, cz], [cx + sr, sy + sr * 0.45, cz], [cx, sy - sr * 0.95, cz]], P.goldBright, 1);
    m.face([[cx, sy - sr * 0.45, cz - sr], [cx, sy - sr * 0.45, cz + sr], [cx, sy + sr * 0.95, cz]], P.goldBright, 1);
    m.face([[cx, sy + sr * 0.45, cz - sr], [cx, sy + sr * 0.45, cz + sr], [cx, sy - sr * 0.95, cz]], P.goldBright, 1);
  }
}

/** Neue Synagoge exterior: yellow & glazed brick Moorish facade, terracotta bands, twin towers and gilded main dome. */
export function drawNeueSynagoge(m: CitySolids, map: CityMap, b: MapBuilding): number {
  const parts = piecesOf(map, b), outer = b.rings[0] ?? [];
  const plinth = metres(2.8), cornice = metres(21.3);

  // Main yellow-brick building body with rusticated sandstone plinth and flat roof terrace.
  walls(m, outer, 0, plinth, P.plinth);
  walls(m, outer, plinth, cornice, P.ochreBrick);
  for (const tri of earClip(keyhole(b.rings))) m.face(tri.map(([x, z]): Point3 => [x, cornice, z]), P.zinc, 0.9);

  // Locate the main dome and two flanking towers from OSM parts to identify the Oranienburger Strasse street front.
  const domes = parts.filter((p) => p.roof === "dome").sort((a, c) => ringArea(c.rings[0] ?? []) - ringArea(a.rings[0] ?? []));
  const mainDome = domes[0];
  const sideTowers = domes.slice(1, 3);
  const [dx, dz] = mainDome ? centreOf(mainDome.rings[0] ?? []) : b.centre;

  // Street outward normal: from main dome toward the midpoint of the two front flanking towers on Oranienburger Strasse.
  let frontOut: Point2 = [0, 1];
  if (sideTowers.length === 2) {
    const t0 = centreOf(sideTowers[0]!.rings[0] ?? []), t1 = centreOf(sideTowers[1]!.rings[0] ?? []);
    const vx = (t0[0] + t1[0]) / 2 - dx, vz = (t0[1] + t1[1]) / 2 - dz, d = Math.hypot(vx, vz) || 1;
    frontOut = [vx / d, vz / d];
  }

  // Polychrome Moorish-revival yellow brick, horizontal terracotta & glazed-brick stripes and horseshoe arches.
  for (const e of edgesOf(outer, 0.9)) {
    band(m, e, plinth, 0.22, 0.14, P.terracotta);
    // Signature horizontal terracotta and glazed brick decorative bands running across the yellow brick facade.
    for (const h of [metres(5.6), metres(8.2), metres(12.4), metres(16.6), metres(18.8)]) {
      band(m, e, h, metres(0.42), 0.1, P.terracotta);
    }
    band(m, e, metres(19.3), metres(0.32), 0.12, P.glazeBlue);
    band(m, e, cornice - 0.35, 0.42, 0.28, P.terracotta);
    // Delicate crenellated Moorish parapet atop the main cornice.
    band(m, e, cornice + 0.04, metres(0.85), 0.18, P.ochreBrick);
    const merlons = Math.max(2, Math.round(e.length / metres(1.3)));
    for (let k = 0; k < merlons; k++) {
      pilaster(m, e, (k + 0.5) * e.length / merlons, cornice + metres(0.85), metres(0.45), 0.24, 0.18, P.terracotta);
    }

    const isFront = e.n[0] * frontOut[0] + e.n[1] * frontOut[1] > 0.55;
    if (isFront && e.length > metres(7)) {
      // Triple horseshoe-arched entrance portal + three tall Moorish arched upper facade windows.
      band(m, e, plinth + 0.12, 0.14, 0.22, illuminated(P.lampWarm, true));
      for (let i = 0; i < 3; i++) {
        const at = (i + 0.5) * e.length / 3;
        opening(m, e, {
          at, y: metres(0.6), width: Math.min(e.length * 0.22, metres(3.0)), height: metres(4.6), head: "round",
          glass: P.door, frame: P.terracotta, mullions: 1,
        });
        opening(m, e, {
          at, y: metres(8.8), width: Math.min(e.length * 0.24, metres(3.2)), height: metres(7.4), head: "round",
          glass: illuminated(P.glass, true), frame: P.terracotta, mullions: 1, transoms: 2,
        });
      }
    } else if (e.length > metres(3.5)) {
      const bays = Math.max(1, Math.round(e.length / metres(4.4))), step = e.length / bays;
      for (let i = 0; i < bays; i++) {
        for (const [sill, h] of [[metres(4.0), metres(3.6)], [metres(10.0), metres(5.6)]] as const) {
          opening(m, e, {
            at: (i + 0.5) * step, y: sill, width: Math.min(step * 0.44, metres(1.8)), height: h, head: "round",
            glass: illuminated(P.glass, (i + Math.round(sill)) % 3 === 0), frame: P.terracotta, mullions: 1,
          });
        }
      }
    }
  }

  // Central octagonal yellow-brick & terracotta clerestory drum (21.3..31.5m) supporting the gilded main dome.
  const dr = metres(7.8), drumBase = cornice, drumTop = metres(31.5), domeTop = metres(46.2);
  const oct = polygon(dx, dz, dr, 8, Math.PI / 8);
  prism(m, oct, drumBase, drumTop, P.ochreBrick, P.terracotta);
  for (const e of edgesOf(oct)) {
    band(m, e, drumBase, metres(0.8), 0.18, P.terracotta);
    band(m, e, drumBase + metres(7.4), metres(0.5), 0.18, P.terracotta);
    band(m, e, drumBase + metres(8.0), metres(0.32), 0.16, P.glazeBlue);
    band(m, e, drumTop - 0.3, 0.34, 0.24, P.gold);
    // Twin Moorish arched clerestory windows on each octagonal drum face.
    for (const frac of [0.32, 0.68]) {
      opening(m, e, {
        at: e.length * frac, y: drumBase + metres(1.6), width: e.length * 0.28, height: metres(5.2), head: "round",
        glass: illuminated(P.glass, true), frame: P.terracotta, mullions: 1,
      });
    }
  }
  // Delicate Moorish colonnette arcade around the upper drum gallery.
  colonnade(m, dx, dz, dr * 1.03, 16, drumTop - metres(2.1), metres(1.8), 0.14, P.ochreBrick, Math.PI / 16);
  drawGildedMoorishDome(m, dx, dz, dr * 0.98, drumTop, domeTop, NEUE_SYNAGOGE_HEIGHT, 16, true);

  // Two smaller flanking domed octagonal towers on Oranienburger Strasse (rising to 36.8m).
  for (const tower of sideTowers) {
    const [tx, tz] = centreOf(tower.rings[0] ?? []);
    const tr = metres(2.55), baseShaft = metres(24.0), pavilionTop = metres(30.6), cupolaTop = metres(34.6), finialTop = metres(36.8);
    const tBase = polygon(tx, tz, tr * 1.15, 4, Math.atan2(frontOut[1], frontOut[0]) + Math.PI / 4);
    prism(m, tBase, 0, baseShaft, P.ochreBrick, P.terracotta);
    for (const e of edgesOf(tBase)) {
      band(m, e, baseShaft - 0.24, 0.28, 0.2, P.terracotta);
      band(m, e, metres(14), metres(0.4), 0.12, P.terracotta);
      opening(m, e, { at: e.length / 2, y: metres(9), width: e.length * 0.42, height: metres(4.4), head: "round", glass: illuminated(P.glass, true), frame: P.terracotta });
    }
    // Open octagonal Moorish belfry pavilion crowned by a gilded ribbed cupola.
    const tOct = polygon(tx, tz, tr, 8, Math.PI / 8);
    prism(m, tOct, baseShaft, pavilionTop, P.ochreBrick, P.terracotta);
    for (const e of edgesOf(tOct)) {
      band(m, e, pavilionTop - 0.22, 0.24, 0.18, P.gold);
      opening(m, e, { at: e.length / 2, y: baseShaft + metres(1.0), width: e.length * 0.48, height: metres(4.4), head: "round", glass: illuminated(P.glass, true), frame: P.terracotta });
    }
    colonnade(m, tx, tz, tr * 1.04, 8, baseShaft + metres(0.4), pavilionTop - baseShaft - metres(0.8), 0.12, P.ochreBrick, Math.PI / 8);
    drawGildedMoorishDome(m, tx, tz, tr * 0.98, pavilionTop, cupolaTop, finialTop, 12, false);
  }
  return NEUE_SYNAGOGE_HEIGHT;
}

/** Neue Synagoge modest interior: Centrum Judaicum entrance vestibule, memorial sanctuary outline and dome gallery. */
export function neueSynagogeFixtures(frame: PlaceFrame): FloorFixtures[] {
  const { x0, x1, midX, midZ, spanX, spanZ } = hallBoxOf(frame);
  const ground = citySolids();
  hallSlabs(ground, frame, P.sandstonePale, P.ochreBrick, 1.3);
  safeRing(ground, frame, midX, midZ, 0, Math.min(spanX, spanZ) * 0.28, FLOOR_Y + 0.01, P.terracotta, 16);
  for (const dx of [-1.4, 1.4]) {
    if (insidePlan(frame, midX + dx, midZ, 0.38)) {
      ground.box(midX + dx, FLOOR_Y, midZ, 0.9, 0.85, 0.55, P.oak);
    }
  }
  // Memorial stone benches flanking the historic vestibule axis.
  for (const side of [-1, 1]) {
    const bz = midZ + side * Math.min(1.8, spanZ * 0.28);
    if (insidePlan(frame, x0 + spanX * 0.25, bz, 0.35)) ground.box(x0 + spanX * 0.25, FLOOR_Y, bz, 1.4, 0.42, 0.45, P.sandstone);
  }

  const upper = citySolids();
  hallSlabs(upper, frame, P.marble, P.sandstonePale, 1.4);
  safeRing(upper, frame, midX, midZ, Math.min(spanX, spanZ) * 0.18, Math.min(spanX, spanZ) * 0.3, FLOOR_Y + 0.01, P.gold, 16);
  if (insidePlan(frame, x1 - spanX * 0.25, midZ, 0.4)) {
    upper.box(x1 - spanX * 0.25, FLOOR_Y, midZ, 1.2, 0.82, 0.65, P.oak);
  }

  return [
    {
      faces: ground.faces,
      labels: [
        { name: "Eingangshalle", at: [x0 + spanX * 0.25, 0.9, midZ] },
        { name: "Centrum Judaicum", at: [midX, 1.1, midZ] },
      ],
    },
    {
      faces: upper.faces,
      labels: [{ name: "Kuppelgalerie", at: [midX, 1.1, midZ] }],
    },
  ];
}

export const NEUE_SYNAGOGE_LANDMARK: MapLandmark = {
  top: 51.5 / CITY_UNIT,
  draw: drawNeueSynagoge,
  plan(_map, b) {
    const { u } = orientedBox(b.rings[0] ?? []);
    return {
      floors: [
        [room("reception", "Eingangshalle", 2), room("gallery", "Centrum Judaicum", 3)],
        [room("gallery", "Kuppelgalerie", 2), room("chapel", "Gedenkraum", 2)],
      ],
      spare: roomCycle([["gallery", "Ausstellung"], ["gallery", "Archiv"], ["chapel", "Gedenkraum"]]),
      storeys: 2,
      eave: metres(21.3),
      axis: u,
      hall: { width: 7.5, through: b.centre },
      finish: NEUE_SYNAGOGE_FINISH,
      what: "Knoblauch and Stüler's Moorish Revival synagogue on Oranienburger Straße with its gilded dome",
      fixtures: neueSynagogeFixtures,
    };
  },
};
