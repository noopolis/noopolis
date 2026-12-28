// The Large Theatre of Pompeii (VIII.7.20) as one shared frame and one shared cavea profile.
// The exterior drawing, the cutaway interior, the passages, the velarium and the seated audience all take their
// numbers from here, so a seat, a stair and a socket stand where the walls say. Lengths are map units (2.4 m).
// Sources: Mau 1899 ch. XXI (pp. 141-153, public domain) for the parts and counts; the proportions below are
// reconstructed to fit the baked footprint and are labelled so (see pompeii-theatre-records.ts).
import { inFootprint } from "../../../shared/layout/index.ts";
import { edgesOf } from "./city-landmark-kit.ts";
import type { Point2, Point3 } from "./street-path-types.ts";

/** Where the orchestra centre lies in the stage-edge frame (units). Same numbers the first exterior used. */
export const THEATRE_ORG_U = -0.5;
export const THEATRE_ORG_V = 7.6;
const RAY_COUNT = 16;

export interface TheatreFrame {
  /** Frame point (along the stage edge, inward) to a map point. */
  readonly at: (su: number, sv: number) => Point2;
  readonly yaw: number;
  /** Length of the stage run, 0.9 of the longest footprint edge. */
  readonly stageLen: number;
  /** Radius of the cavea drum, units, fitted inside the footprint. */
  readonly rMax: number;
  /** Frame (su, sv) of a point at radius fraction `f` of the drum and angle `a` (0 along +u, PI/2 straight back). */
  readonly polar: (f: number, a: number) => Point2;
  /** True when a frame point lies inside the baked footprint. */
  readonly inside: (su: number, sv: number) => boolean;
  /** +1 when the +u end of the stage run is the eastern one (larger map x), else -1. */
  readonly eastSign: 1 | -1;
}

/** The stage-edge frame of the Large Theatre: the longest footprint edge is the stage side, the cavea opens inward. */
export function theatreFrame(outer: readonly Point2[]): TheatreFrame {
  const edges = edgesOf(outer);
  const se = edges.reduce((best, e) => (e.length > best.length ? e : best), edges[0]!);
  const u = se.u, inN: Point2 = [-se.n[0], -se.n[1]];
  const mid: Point2 = [(se.a[0] + se.b[0]) / 2, (se.a[1] + se.b[1]) / 2];
  const at = (su: number, sv: number): Point2 => [mid[0] + u[0] * su + inN[0] * sv, mid[1] + u[1] * su + inN[1] * sv];
  const rayMax = (ang: number): number => {
    const du = Math.cos(ang), dv = Math.sin(ang);
    let lo = 0, hi = 18;
    for (let k = 0; k < 12; k++) {
      const r = (lo + hi) / 2;
      if (inFootprint(at(THEATRE_ORG_U + du * r, THEATRE_ORG_V + dv * r), [outer])) lo = r;
      else hi = r;
    }
    return Math.max(2.5, lo - 0.12);
  };
  let rMax = 14;
  for (let i = 0; i <= RAY_COUNT; i++) rMax = Math.min(rMax, rayMax((i * Math.PI) / RAY_COUNT));
  const polar = (f: number, a: number): Point2 => [THEATRE_ORG_U + Math.cos(a) * rMax * f, THEATRE_ORG_V + Math.sin(a) * rMax * f];
  const inside = (su: number, sv: number): boolean => inFootprint(at(su, sv), [outer]);
  return { at, yaw: Math.atan2(u[1], u[0]), stageLen: se.length * 0.9, rMax, polar, inside, eastSign: u[0] >= 0 ? 1 : -1 };
}

/** Puts a frame point at a height (units above the stage-side floor) into the coordinates the solids use. */
export type Place = (su: number, sv: number, y: number) => Point3;

export type CaveaZone = "ima" | "diazoma" | "media" | "summa";

export interface CaveaRow {
  readonly zone: CaveaZone;
  /** Radius fractions of the drum, inner and outer edge of the tread. */
  readonly f0: number;
  readonly f1: number;
  /** Tread height (units above the orchestra level) and the height of the row below it. */
  readonly y: number;
  readonly below: number;
}

/** Radius fractions and heights of the cavea. Counts come from Mau pp.143-144: ima 4 ledges, media 20 rows, summa at most 4. */
export const CAVEA = {
  orchestraF: 0.36,
  orchestraY: 0.16,
  /** Crypta (covered corridor under the summa cavea): inner and outer radius fraction, floor height. */
  cryptaF0: 0.8,
  cryptaF1: 0.885,
  cryptaFloor: 3.55,
  cryptaWall: 0.9,
  /** Outer face of the drum and its rim height. */
  drumF: 0.955,
  rimY: 7.0,
  summaBase: 5.5,
} as const;

function buildRows(): CaveaRow[] {
  const rows: CaveaRow[] = [];
  let below: number = CAVEA.orchestraY;
  for (let i = 0; i < 4; i++) {
    const y = CAVEA.orchestraY + (i + 1) * 0.16;
    rows.push({ zone: "ima", f0: 0.36 + i * 0.01625, f1: 0.36 + (i + 1) * 0.01625, y, below });
    below = y;
  }
  rows.push({ zone: "diazoma", f0: 0.425, f1: 0.455, y: 0.95, below });
  below = 0.95;
  for (let i = 0; i < 20; i++) {
    const y = 0.95 + (i + 1) * 0.13;
    rows.push({ zone: "media", f0: 0.455 + i * 0.0172, f1: 0.455 + (i + 1) * 0.0172, y, below });
    below = y;
  }
  below = CAVEA.summaBase;
  for (let i = 0; i < 4; i++) {
    const y = CAVEA.summaBase + (i + 1) * 0.12;
    rows.push({ zone: "summa", f0: 0.815 + i * 0.01875, f1: 0.815 + (i + 1) * 0.01875, y, below });
    below = y;
  }
  return rows;
}

export const CAVEA_ROWS: readonly CaveaRow[] = buildRows();

/** Height of a decurion's chair in the orchestra, units. */
export const CHAIR_H = 0.19;

/** The chairs of the decurions in three arcs inside the horseshoe (Mau p.143): one list serves the drawing and the audience. */
export function orchestraChairs(fr: TheatreFrame): { arc: number; su: number; sv: number }[] {
  return [0, 1, 2].flatMap((arc) => {
    const rm = 0.2 + arc * 0.045, count = Math.floor((Math.PI * 0.8 * fr.rMax * rm * 2.4) / 1.6);
    return Array.from({ length: count }, (_, k) => {
      const [su, sv] = fr.polar(rm, (0.1 + 0.8 * ((k + 0.5) / count)) * Math.PI);
      return { arc, su, sv };
    });
  });
}

/** Six stairs divide the media cavea into five wedges (cunei) with a small block at each end (Mau pp.143-144). Radians. */
export const STAIR_ANGLES: readonly number[] = [28, 52.8, 77.6, 102.4, 127.2, 152].map((d) => (d * Math.PI) / 180);
/** Half width of a cavea stair in units (1.3 m wide). */
export const STAIR_HALF = 0.27;

/** Four doors lead into the crypta from outside (Mau p.144); their places along the drum are reconstructed. Radians. */
export const CRYPTA_DOOR_ANGLES: readonly number[] = [38, 76, 104, 142].map((d) => (d * Math.PI) / 180);

/** Height of the walking surface at drum fraction `f` on the cavea ramp, for audits. */
export function caveaHeightAt(f: number): number {
  for (const r of CAVEA_ROWS) if (f >= r.f0 - 1e-9 && f <= r.f1 + 1e-9) return r.y;
  if (f < CAVEA.orchestraF) return CAVEA.orchestraY;
  if (f <= CAVEA.cryptaF1) return CAVEA.cryptaFloor;
  return CAVEA.rimY;
}
