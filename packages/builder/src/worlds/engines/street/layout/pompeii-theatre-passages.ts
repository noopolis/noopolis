// The vaulted access passages of the Large Theatre (VIII.7.20), as real geometry with floors and clear headroom:
//  - the crypta, the covered corridor under the summa cavea, with its four doors to the outside and six doors
//    (vomitoria) into the media cavea (Mau 1899 pp.143-144);
//  - the two parodoi, the vaulted passages into the orchestra, with the tribunalia on their vaults (Mau pp.142, 145).
// Counts of doors are attested. Widths, heights and the places of doors along the drum are reconstructed.
import { POMPEII_LM as C } from "./skin-pompeii-landmarks.ts";
import {
  CAVEA, CRYPTA_DOOR_ANGLES, STAIR_ANGLES, THEATRE_ORG_U, THEATRE_ORG_V, type Place, type TheatreFrame,
} from "./pompeii-theatre-frame.ts";
import { RIM_INNER_F } from "./pompeii-theatre-cavea.ts";
import {
  archedWall, arcSteps, frameAt, pairs, tread, wallRadial, type TheatreCtx,
} from "./pompeii-theatre-solids.ts";
import type { Point3 } from "./street-path-types.ts";

const A_FROM = (10 * Math.PI) / 180, A_TO = (170 * Math.PI) / 180;
const VAULT_STEPS = 8;

/** Clear sizes of the crypta, units. Used by the guard tests. */
export function cryptaClearance(fr: TheatreFrame): { width: number; height: number; doorHeight: number; doorWidth: number } {
  const width = fr.rMax * (CAVEA.cryptaF1 - CAVEA.cryptaF0);
  return { width, height: CAVEA.cryptaWall + width / 2, doorHeight: 0.55 + 0.3, doorWidth: 0.6 };
}

/** The covered corridor under the summa cavea with its vomitoria, its outer doors and its barrel vault. */
export function drawCrypta(c: TheatreCtx): void {
  const { rMax } = c.fr;
  const r0 = rMax * CAVEA.cryptaF0, r1 = rMax * CAVEA.cryptaF1, rc = (r0 + r1) / 2, rad = (r1 - r0) / 2;
  const floor = CAVEA.cryptaFloor, spring = floor + CAVEA.cryptaWall, deck = CAVEA.summaBase;
  const outerDoors = CRYPTA_DOOR_ANGLES.map((a) => ({ a, half: 0.3, spring: 0.55 }));
  const vomitoria = STAIR_ANGLES.map((a) => ({ a, half: 0.3, spring: 0.55 }));
  const at = (r: number, a: number, y: number): Point3 => { const [su, sv] = frameAt(r, a); return c.P(su, sv, y); };
  for (const [a, b] of pairs(arcSteps(A_FROM, A_TO, 0.12))) {
    tread(c, r0, r1, a, b, floor, C.limestone, 0.9);
    for (let k = 0; k < VAULT_STEPS; k++) {
      const t0 = Math.PI * (k / VAULT_STEPS), t1 = Math.PI * ((k + 1) / VAULT_STEPS);
      const rr = (t: number): number => rc - Math.cos(t) * rad, yy = (t: number): number => spring + Math.sin(t) * rad;
      c.m.face([at(rr(t0), a, yy(t0)), at(rr(t1), a, yy(t1)), at(rr(t1), b, yy(t1)), at(rr(t0), b, yy(t0))], C.plaster, 0.74 + 0.12 * Math.sin(t0));
    }
  }
  // Outer corridor wall with the four doors to the outside; inner wall with the six vomitoria, up to the summa deck.
  archedWall(c, r1, A_FROM, A_TO, floor, spring, outerDoors, C.plaster, 0.78);
  archedWall(c, r0, A_FROM, A_TO, floor, deck, vomitoria, C.tuff, 0.8);
  for (const [a, b] of [[0, A_FROM], [A_TO, Math.PI]] as const) {
    for (const [s0, s1] of pairs(arcSteps(a, b, 0.12))) {
      const [p0, p1] = [at(r0, s0, floor), at(r0, s1, floor)];
      c.m.face([p0, p1, at(r0, s1, deck), at(r0, s0, deck)], C.tuff, 0.8);
    }
  }
  // Close both ends of the corridor with a plain wall and the half-round of the vault above it.
  for (const a of [A_FROM, A_TO]) {
    wallRadial(c, a, r0, r1, floor, spring, C.plaster, 0.7);
    const fan: Point3[] = [at(r0, a, spring)];
    for (let k = 0; k <= VAULT_STEPS; k++) fan.push(at(rc - Math.cos((Math.PI * k) / VAULT_STEPS) * rad, a, spring + Math.sin((Math.PI * k) / VAULT_STEPS) * rad));
    c.m.face(fan, C.plaster, 0.7);
  }
  // The deck over the corridor and the strip behind the last summa row up to the rim.
  for (const [a, b] of pairs(arcSteps(0, Math.PI))) {
    tread(c, r0, rMax * 0.815, a, b, deck, C.limestone, 0.9);
    tread(c, rMax * 0.89, rMax * RIM_INNER_F, a, b, deck + 0.48, C.limestone, 0.9);
  }
}

/** Half width of a parodos, units (3.4 m wide), and where its centreline lies in the frame. */
export const PARODOS_HALF = 0.7;
export const PARODOS_V = THEATRE_ORG_V - PARODOS_HALF;
const PARODOS_WALL = 0.6, PARODOS_DECK = 1.72;

export interface ParodosSpan {
  readonly side: 1 | -1;
  /** Frame u of the outer door and of the end open to the orchestra. */
  readonly uOuter: number;
  readonly uInner: number;
}

/** The two parodoi, outer end pulled in to stay inside the baked footprint. */
export function parodosSpans(fr: TheatreFrame): ParodosSpan[] {
  return ([-1, 1] as const).map((side) => {
    const uInner = THEATRE_ORG_U + side * fr.rMax * CAVEA.orchestraF;
    let lo = 0, hi = fr.rMax * CAVEA.drumF;
    for (let k = 0; k < 10; k++) {
      const mid = (lo + hi) / 2;
      if (fr.inside(THEATRE_ORG_U + side * mid, THEATRE_ORG_V - 1.4) && fr.inside(THEATRE_ORG_U + side * mid, THEATRE_ORG_V)) lo = mid;
      else hi = mid;
    }
    return { side, uOuter: THEATRE_ORG_U + side * Math.max(lo, fr.rMax * CAVEA.orchestraF + 3), uInner };
  });
}

/** Clear sizes of a parodos, units. Used by the guard tests. */
export const parodosClearance = (): { width: number; height: number } => ({ width: PARODOS_HALF * 2, height: PARODOS_WALL + PARODOS_HALF });

/** Both parodoi with their vaults, outer arched doors, tribunalia, the satyr keystone and the architect's plaque. */
export function drawParodoi(c: TheatreCtx): void {
  const { fr } = c, floor = CAVEA.orchestraY, spring = floor + PARODOS_WALL;
  const p = (su: number, sv: number, y: number): Point3 => c.P(su, sv, y);
  const v0 = PARODOS_V - PARODOS_HALF, v1 = PARODOS_V + PARODOS_HALF;
  for (const span of parodosSpans(fr)) {
    const uo = span.uOuter, ui = span.uInner;
    c.m.face([p(uo, v0, floor), p(ui, v0, floor), p(ui, v1, floor), p(uo, v1, floor)], C.limestone, 0.9);
    for (const v of [v0, v1]) c.m.face([p(uo, v, floor), p(ui, v, floor), p(ui, v, spring), p(uo, v, spring)], C.tuff, v === v1 ? 0.8 : 0.72);
    for (let k = 0; k < VAULT_STEPS; k++) {
      const t0 = Math.PI * (k / VAULT_STEPS), t1 = Math.PI * ((k + 1) / VAULT_STEPS);
      const vv = (t: number): number => PARODOS_V - Math.cos(t) * PARODOS_HALF, yy = (t: number): number => spring + Math.sin(t) * PARODOS_HALF;
      c.m.face([p(uo, vv(t0), yy(t0)), p(ui, vv(t0), yy(t0)), p(ui, vv(t1), yy(t1)), p(uo, vv(t1), yy(t1))], C.plaster, 0.74 + 0.12 * Math.sin(t0));
    }
    // The deck over the vault, level with the tribunal.
    c.m.face([p(uo, v0 - 0.12, PARODOS_DECK), p(ui, v0 - 0.12, PARODOS_DECK), p(ui, v1 + 0.0, PARODOS_DECK), p(uo, v1 + 0.0, PARODOS_DECK)], C.limestone, 0.94);
    // Outer end wall of the building at this end, with the round-arched door of the parodos.
    const lat = (v: number, y: number): Point3 => p(uo, v, y);
    const wallTop = 3.9, ga = PARODOS_HALF;
    c.m.face([lat(v0 - 0.12, 0), lat(v0, 0), lat(v0, wallTop), lat(v0 - 0.12, wallTop)], C.tuff, 0.78);
    c.m.face([lat(v0 - 1.6, 0), lat(v0 - 0.12, 0), lat(v0 - 0.12, wallTop), lat(v0 - 1.6, wallTop)], C.tuff, 0.84);
    for (let k = 0; k < VAULT_STEPS; k++) {
      const t0 = Math.PI * (k / VAULT_STEPS), t1 = Math.PI * ((k + 1) / VAULT_STEPS);
      const x0 = PARODOS_V - Math.cos(t0) * ga, x1 = PARODOS_V - Math.cos(t1) * ga;
      c.m.face([lat(x0, spring + Math.sin(t0) * ga), lat(x1, spring + Math.sin(t1) * ga), lat(x1, wallTop), lat(x0, wallTop)], C.tuff, 0.84);
    }
    // East end: the architect's plaque (Mau p.150); west end: the satyr's head on the keystone (Mau pp.142, 152).
    const east = span.side === fr.eastSign;
    const crown = spring + ga, ou = span.side * 0.06;
    if (east) {
      c.m.face([p(uo + ou, PARODOS_V - 0.45, crown + 0.4), p(uo + ou, PARODOS_V + 0.45, crown + 0.4), p(uo + ou, PARODOS_V + 0.45, crown + 0.7), p(uo + ou, PARODOS_V - 0.45, crown + 0.7)], C.marble, 0.95);
    } else {
      const hv = (dv: number, y: number): Point3 => p(uo + span.side * 0.2, PARODOS_V + dv, y);
      c.m.face([hv(-0.16, crown - 0.1), hv(0.16, crown - 0.1), hv(0.16, crown + 0.22), hv(-0.16, crown + 0.22)], C.tuffDark, 0.9);
    }
    // Tribunal over the vault beside the orchestra: platform, parapet and two bisellia (reconstructed seats).
    const t0u = ui + span.side * 0.1, t1u = ui + span.side * 2.0;
    const tv0 = v0 - 0.12, tv1 = v1;
    c.m.face([p(t0u, tv0, PARODOS_DECK + 0.02), p(t1u, tv0, PARODOS_DECK + 0.02), p(t1u, tv1, PARODOS_DECK + 0.02), p(t0u, tv1, PARODOS_DECK + 0.02)], C.marble, 0.97);
    c.m.face([p(t0u, tv0, PARODOS_DECK), p(t1u, tv0, PARODOS_DECK), p(t1u, tv0, PARODOS_DECK + 0.4), p(t0u, tv0, PARODOS_DECK + 0.4)], C.marbleShade, 0.8);
    c.m.face([p(t0u, tv0, PARODOS_DECK), p(t0u, tv1, PARODOS_DECK), p(t0u, tv1, PARODOS_DECK + 0.4), p(t0u, tv0, PARODOS_DECK + 0.4)], C.marbleShade, 0.74);
    for (const k of [0.3, 0.8]) {
      const su = (t0u + t1u) / 2 + span.side * (k - 0.55), sv = (tv0 + tv1) / 2;
      c.m.face([p(su - 0.2, sv - 0.17, PARODOS_DECK + 0.3), p(su + 0.2, sv - 0.17, PARODOS_DECK + 0.3), p(su + 0.2, sv + 0.17, PARODOS_DECK + 0.3), p(su - 0.2, sv + 0.17, PARODOS_DECK + 0.3)], C.marble, 0.98);
    }
  }
}

/** The tribunalia seat spots (frame u, v, y) for the magistrate and the priestesses, for the audience table. */
export function tribunalSpots(fr: TheatreFrame): { side: 1 | -1; su: number; sv: number; y: number }[] {
  return parodosSpans(fr).flatMap((span) => [0.55, 1.35].map((k) => ({
    side: span.side, su: span.uInner + span.side * k, sv: PARODOS_V - 0.1, y: PARODOS_DECK + 0.3,
  })));
}

/** A place mapper for the exterior: frame point and height to map coordinates on a floor at `y0`. */
export const exteriorPlace = (fr: TheatreFrame, y0: number): Place => (su, sv, y) => {
  const [x, z] = fr.at(su, sv);
  return [x, y0 + y, z];
};
