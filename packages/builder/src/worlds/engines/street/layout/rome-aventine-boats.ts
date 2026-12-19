// River craft of the AD 320 Tiber at the Emporium: the towed grain and wine barge (navis caudicaria, as on the Ostia
// and Isola Sacra reliefs) with its mast, steering oars and cargo, and a small rowed lighter. The type is attested by
// reliefs and by Seneca; the hull lines, cargo and crew here are a reconstruction, drawn at true size.
import { ancientPaint, inFootprint, type CitySolids, type Material } from "../../../shared/layout/index.ts";
import { ancientFrame } from "./ancient-frame.ts";
import { prism } from "./city-landmark-kit.ts";
import type { CityMap } from "./city-map-data.ts";
import { CITY_UNIT as M } from "./city-map-format.ts";
import { WATER_Y } from "./city-map-levels.ts";
import { ROME_BRICK_LOOK, ROME_MARBLE_LOOK, ROME_TRAVERTINE_LOOK } from "./skin-rome-landmarks.ts";
import type { Point2 } from "./street-path-types.ts";

export interface BoatSpec {
  /** Where the hull centre floats, in world units. */
  at: Point2;
  /** World heading of the bow, radians. */
  heading: number;
  lengthM: number;
  beamM: number;
  cargo: "amphorae" | "marble" | "none";
  /** Mast and furled sail. */
  mast: boolean;
  /** Oars along each side (a rowed lighter). */
  oars: number;
  crew: number;
}

const FREEBOARD = 1.2;

/** The hull's outline in boat metres, bow at +u: a blunt, flat-floored river barge with a pointed bow. */
const hullRing = (a: number, b: number): [number, number][] => [
  [a, 0], [a * 0.82, b * 0.62], [a * 0.5, b], [-a * 0.7, b], [-a, b * 0.78], [-a, -b * 0.78], [-a * 0.7, -b], [a * 0.5, -b], [a * 0.82, -b * 0.62],
];

export function drawBoat(m: CitySolids, spec: BoatSpec): void {
  const T = ROME_TRAVERTINE_LOOK, B = ROME_BRICK_LOOK;
  const timber = ancientPaint("timber", T.timber), deck = ancientPaint("timber", "#a77d52"), pitch = "#3b2f27";
  const terra = ancientPaint("terracotta", B.roof), marble = ancientPaint("whiteMarble", ROME_MARBLE_LOOK.marble);
  const canvas = "#e6dcc3", tunic = ["#b9442f", "#d8c9a0", "#4f6a8f"], skin = "#c99974";
  const fr = ancientFrame(m, spec.at, WATER_Y, spec.heading);
  const a = spec.lengthM / 2, b = spec.beamM / 2;
  const ring = hullRing(a, b).map(([u, v]) => fr.at(u, v));
  prism(m, ring, WATER_Y - 0.12, WATER_Y + FREEBOARD / M, timber, deck);
  prism(m, hullRing(a * 0.96, b * 0.86).map(([u, v]) => fr.at(u, v)), WATER_Y + FREEBOARD / M, WATER_Y + (FREEBOARD + 0.05) / M, pitch, pitch);
  // Gunwale strake and the raised stern post of a river barge.
  fr.box(-a, 0, 0.9, 0.35, 0.35, 2.2, timber);
  fr.box(a * 0.95, 0, 0.9, 0.3, 0.3, 1.1, timber);
  if (spec.mast) {
    fr.box(a * 0.25, 0, FREEBOARD, 0.34, 0.34, 8.4, timber);
    fr.box(a * 0.25, 0, FREEBOARD + 7.4, 0.22, 7.0, 0.22, timber);
    fr.box(a * 0.25, 0, FREEBOARD + 6.0, 0.07, 6.2, 1.5, canvas);
    // Two steering oars hung over the quarters.
    for (const side of [-1, 1]) fr.box(-a - 0.5, side * (b * 0.82), FREEBOARD - 0.5, 4.0, 0.22, 0.3, timber);
  }
  if (spec.cargo === "amphorae") {
    for (let i = 0; i < 4; i++) for (const side of [-1, 1]) {
      const u = -a * 0.45 + i * 1.5;
      fr.box(u, side * b * 0.4, FREEBOARD, 1.2, 1.1, 0.95, terra);
      fr.box(u, side * b * 0.4, FREEBOARD + 0.95, 1.0, 0.9, 0.8, terra);
    }
  } else if (spec.cargo === "marble") {
    fr.box(-a * 0.1, 0, FREEBOARD, a * 0.9, b * 1.3, 1.1, marble);
    fr.box(-a * 0.1, 0, FREEBOARD + 1.1, a * 0.6, b * 1.0, 0.9, marble);
  }
  for (let i = 0; i < spec.oars; i++) for (const side of [-1, 1]) {
    fr.box(-a * 0.3 + i * 1.4, side * (b + 1.1), FREEBOARD + 0.2, 0.12, 2.6, 0.1, timber);
  }
  for (let i = 0; i < spec.crew; i++) {
    const u = a * 0.55 - i * 2.4, v = (i % 2 ? -1 : 1) * b * 0.25;
    fr.box(u, v, FREEBOARD, 0.5, 0.35, 1.2, tunic[i % tunic.length] as Material);
    fr.box(u, v, FREEBOARD + 1.2, 0.26, 0.26, 0.28, skin);
  }
}

/** The boats of the Emporium: placed in the Tiber off the quay, each kept only where its hull floats on mapped water. */
export function drawEmporiumBoats(m: CitySolids, map: CityMap, at: (u: number, v: number) => Point2, yaw: number): void {
  const berths: readonly (readonly [u: number, v: number, spec: Pick<BoatSpec, "lengthM" | "beamM" | "cargo" | "mast" | "oars" | "crew">])[] = [
    [-46, -22, { lengthM: 21, beamM: 5.6, cargo: "amphorae", mast: true, oars: 0, crew: 3 }],
    [-6, -22.5, { lengthM: 24, beamM: 6.0, cargo: "marble", mast: true, oars: 0, crew: 3 }],
    [36, -21, { lengthM: 12, beamM: 3.2, cargo: "none", mast: false, oars: 3, crew: 4 }],
    [62, -22, { lengthM: 18, beamM: 5.0, cargo: "amphorae", mast: true, oars: 0, crew: 2 }],
  ];
  for (const [u, v, spec] of berths) {
    const centre = at(u, v), c = Math.cos(yaw), s = Math.sin(yaw);
    const floats = [[1, 0], [-1, 0], [0, 1], [0, -1]].every(([du = 0, dv = 0]) => {
      const p: Point2 = [centre[0] + (c * du * spec.lengthM / 2 - s * dv * spec.beamM / 2) / M, centre[1] + (s * du * spec.lengthM / 2 + c * dv * spec.beamM / 2) / M];
      return map.water.some((rings) => inFootprint(p, rings));
    });
    if (floats) drawBoat(m, { ...spec, at: centre, heading: yaw });
  }
}
