// The vaulted access passages of the Large Theatre (VIII.7.20), as thick, revealed geometry with floors and headroom:
//  - the crypta, the covered corridor under the summa cavea, with four deep outer doors (drawn by drawDrum) and six
//    thick-walled vomitoria into the media cavea (Mau 1899 pp.143-144);
//  - the two parodoi, vaulted passages into the orchestra with thick portals, tribunalia and versura wing walls.
// Counts of doors are attested. Widths, heights and the places of doors along the drum are reconstructed.
import {
  CAVEA, STAIR_ANGLES, THEATRE_ORG_U, THEATRE_ORG_V, type Place, type TheatreFrame,
} from "./pompeii-theatre-frame.ts";
import { RIM_INNER_F } from "./pompeii-theatre-cavea.ts";
import { THEATRE_MAT as M } from "./pompeii-theatre-materials.ts";
import {
  arcSteps, boxFrame, frameAt, frameWall, pairs, thickArchedWall, tread, wallRadial, type TheatreCtx,
} from "./pompeii-theatre-solids.ts";
import type { Point3 } from "./street-path-types.ts";

const A_FROM = (10 * Math.PI) / 180, A_TO = (170 * Math.PI) / 180;
const VAULT_STEPS = 8;
/** Radial thickness of the inner vomitorium wall separating the crypta from the media cavea, units (~38 cm). */
const VOMITORIUM_WALL_T = 0.16;

/** Clear sizes of the crypta, units. Used by the guard tests. */
export function cryptaClearance(fr: TheatreFrame): { width: number; height: number; doorHeight: number; doorWidth: number } {
  const width = fr.rMax * (CAVEA.cryptaF1 - CAVEA.cryptaF0);
  return { width, height: CAVEA.cryptaWall + width / 2, doorHeight: 0.55 + 0.3, doorWidth: 0.6 };
}

/** The covered corridor under the summa cavea with its six thick-walled vomitoria and barrel vault. */
export function drawCrypta(c: TheatreCtx): void {
  const { rMax } = c.fr;
  const r0 = rMax * CAVEA.cryptaF0, r0In = r0 + VOMITORIUM_WALL_T, r1 = rMax * CAVEA.cryptaF1;
  const rc = (r0In + r1) / 2, rad = (r1 - r0In) / 2;
  const floor = CAVEA.cryptaFloor, spring = floor + CAVEA.cryptaWall, deck = CAVEA.summaBase;
  const vomitoria = STAIR_ANGLES.map((a) => ({ a, half: 0.3, spring: 0.55 }));
  const at = (r: number, a: number, y: number): Point3 => { const [su, sv] = frameAt(r, a); return c.P(su, sv, y); };

  for (const [a, b] of pairs(arcSteps(A_FROM, A_TO, 0.12))) {
    tread(c, r0In, r1, a, b, floor, M.limestone, 0.9);
    for (let k = 0; k < VAULT_STEPS; k++) {
      const t0 = Math.PI * (k / VAULT_STEPS), t1 = Math.PI * ((k + 1) / VAULT_STEPS);
      const rr = (t: number): number => rc - Math.cos(t) * rad, yy = (t: number): number => spring + Math.sin(t) * rad;
      c.m.face([at(rr(t0), a, yy(t0)), at(rr(t1), a, yy(t1)), at(rr(t1), b, yy(t1)), at(rr(t0), b, yy(t0))], M.plaster, 0.74 + 0.12 * Math.sin(t0));
    }
  }

  // Thick inner wall with six vomitoria (grey tuff toward media cavea, plaster inside crypta, incertum reveals).
  // Outer crypta wall and its four deep outer doors (r1..rOut) are drawn solidly by drawDrum.
  thickArchedWall(c, r0, r0In, A_FROM, A_TO, floor, deck, vomitoria, {
    outer: M.plaster, inner: M.greyTuff, reveal: M.incertum, sill: M.limestone, cap: M.limestone, outerLight: 0.78, innerLight: 0.8,
  }, { capTop: true, step: 0.12 });

  // Solid flank walls closing the drum ends between 0..A_FROM and A_TO..PI (r0..r1).
  for (const [a, b] of [[0, A_FROM], [A_TO, Math.PI]] as const) {
    for (const [s0, s1] of pairs(arcSteps(a, b, 0.12))) {
      c.m.face([at(r0, s0, floor), at(r0, s1, floor), at(r0, s1, deck), at(r0, s0, deck)], M.greyTuff, 0.8);
      tread(c, r0, r1, s0, s1, deck, M.limestone, 0.9);
    }
  }
  for (const a of [0, Math.PI]) wallRadial(c, a, r0, r1, floor, deck, M.greyTuff, 0.78);

  // Close both ends of the corridor with a plain wall and the half-round tympanum of the vault above it.
  for (const a of [A_FROM, A_TO]) {
    wallRadial(c, a, r0In, r1, floor, spring, M.plaster, 0.72);
    const fan: Point3[] = [at(r0In, a, spring)];
    for (let k = 0; k <= VAULT_STEPS; k++) {
      fan.push(at(rc - Math.cos((Math.PI * k) / VAULT_STEPS) * rad, a, spring + Math.sin((Math.PI * k) / VAULT_STEPS) * rad));
    }
    c.m.face(fan, M.plaster, 0.72);
  }

  // The deck over the corridor and the strip behind the last summa row up to the rim.
  for (const [a, b] of pairs(arcSteps(0, Math.PI))) {
    tread(c, r0, rMax * 0.815, a, b, deck, M.limestone, 0.9);
    tread(c, rMax * 0.89, rMax * RIM_INNER_F, a, b, deck + 0.48, M.limestone, 0.9);
  }
}

/** Half width of a parodos, units (3.4 m wide), and where its centreline lies in the frame. */
export const PARODOS_HALF = 0.7;
export const PARODOS_V = THEATRE_ORG_V - PARODOS_HALF;
const PARODOS_WALL = 0.6, PARODOS_DECK = 1.72;
/** Thickness of the outer parodos portal wall and versura wing walls, units (~67 cm). */
export const PERIMETER_WALL_T = 0.28;
/** Frame v coordinate of the versura wing wall connecting each parodos flank to the stage building. */
export const VERSURA_V = 4.85;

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

/** Both parodoi with vaults, thick arched portals, closed spandrels, thick tribunalia parapets and versura wing walls. */
export function drawParodoi(c: TheatreCtx): void {
  const { fr } = c, floor = CAVEA.orchestraY, spring = floor + PARODOS_WALL;
  const p = (su: number, sv: number, y: number): Point3 => c.P(su, sv, y);
  const v0 = PARODOS_V - PARODOS_HALF, v1 = PARODOS_V + PARODOS_HALF;
  const wallTop = 3.9, ga = PARODOS_HALF, crown = spring + ga;

  for (const span of parodosSpans(fr)) {
    const uo = span.uOuter, ui = span.uInner;
    const uIn = uo - span.side * PERIMETER_WALL_T;
    const uLo = Math.min(uo, uIn), uHi = Math.max(uo, uIn);
    const uSpanLo = Math.min(uIn, ui), uSpanHi = Math.max(uIn, ui);

    // Parodos floor, thick front retaining wall (v0 - 0.16..v0), rear plaster liner (offset 0.02 off cavea wall), vault and deck.
    c.m.face([p(uo, v0, floor), p(ui, v0, floor), p(ui, v1, floor), p(uo, v1, floor)], M.limestone, 0.9);
    frameWall(c, uSpanLo, uSpanHi, v0 - 0.16, v0, 0, PARODOS_DECK, M.greyTuff, M.limestone);
    c.m.face([p(uIn, v1 - 0.02, floor), p(ui, v1 - 0.02, floor), p(ui, v1 - 0.02, spring), p(uIn, v1 - 0.02, spring)], M.plaster, 0.8);
    for (let k = 0; k < VAULT_STEPS; k++) {
      const t0 = Math.PI * (k / VAULT_STEPS), t1 = Math.PI * ((k + 1) / VAULT_STEPS);
      const vv = (t: number): number => PARODOS_V - Math.cos(t) * ga, yy = (t: number): number => spring + Math.sin(t) * ga;
      c.m.face([p(uIn, vv(t0), yy(t0)), p(ui, vv(t0), yy(t0)), p(ui, vv(t1), yy(t1)), p(uIn, vv(t1), yy(t1))], M.plaster, 0.74 + 0.12 * Math.sin(t0));
      // Close the inner orchestra-side spandrel between the vault extrados and the tribunal deck.
      c.m.face([p(ui, vv(t0), yy(t0)), p(ui, vv(t1), yy(t1)), p(ui, vv(t1), PARODOS_DECK), p(ui, vv(t0), PARODOS_DECK)], M.greyTuff, 0.82);
    }
    // Deck over the vault, level with the tribunal.
    c.m.face([p(uIn, v0 - 0.16, PARODOS_DECK), p(ui, v0 - 0.16, PARODOS_DECK), p(ui, v1, PARODOS_DECK), p(uIn, v1, PARODOS_DECK)], M.limestone, 0.94);

    // Thick outer end wall (uLo..uHi, sv = VERSURA_V..v1, height 0..wallTop) with real parodos arch reveal and cap.
    frameWall(c, uLo, uHi, VERSURA_V, v0, 0, wallTop, M.greyTuff, M.limestone);
    // Doorway jamb reveals at v0 and v1 from floor to spring.
    c.m.face([p(uLo, v0, floor), p(uHi, v0, floor), p(uHi, v0, spring), p(uLo, v0, spring)], M.incertum, 0.74);
    c.m.face([p(uLo, v1, floor), p(uHi, v1, floor), p(uHi, v1, spring), p(uLo, v1, spring)], M.incertum, 0.78);
    // Arch head on outer face (uo), inner face (uIn), barrel soffit (uo..uIn), and top coping cap (uLo..uHi at wallTop).
    for (let k = 0; k < VAULT_STEPS; k++) {
      const t0 = Math.PI * (k / VAULT_STEPS), t1 = Math.PI * ((k + 1) / VAULT_STEPS);
      const x0 = PARODOS_V - Math.cos(t0) * ga, x1 = PARODOS_V - Math.cos(t1) * ga;
      const y0 = spring + Math.sin(t0) * ga, y1 = spring + Math.sin(t1) * ga;
      c.m.face([p(uo, x0, y0), p(uo, x1, y1), p(uo, x1, wallTop), p(uo, x0, wallTop)], M.greyTuff, 0.84);
      c.m.face([p(uIn, x0, y0), p(uIn, x1, y1), p(uIn, x1, wallTop), p(uIn, x0, wallTop)], M.incertum, 0.76);
      c.m.face([p(uIn, x0, y0), p(uo, x0, y0), p(uo, x1, y1), p(uIn, x1, y1)], M.incertum, 0.74 + 0.1 * Math.sin((t0 + t1) / 2));
      c.m.face([p(uLo, x0, wallTop), p(uHi, x0, wallTop), p(uHi, x1, wallTop), p(uLo, x1, wallTop)], M.limestone, 0.96);
    }
    // Seal rear edge of the outer portal wall against the cavea drum at v1.
    c.m.face([p(uLo, v1, 0), p(uHi, v1, 0), p(uHi, v1, wallTop), p(uLo, v1, wallTop)], M.greyTuff, 0.78);

    // Versura wing wall closing the flank between the parodos portal and the stage building side return.
    const stageEdge = span.side * (fr.stageLen / 2);
    frameWall(c, Math.min(stageEdge, uo), Math.max(stageEdge, uo), VERSURA_V, VERSURA_V + PERIMETER_WALL_T, 0, wallTop, M.greyTuff, M.limestone);

    // East end: architect's plaque (Mau p.150); west end: satyr's head keystone (Mau pp.142, 152) as shallow 3D relief.
    const east = span.side === fr.eastSign;
    if (east) {
      const pu0 = Math.min(uo, uo + span.side * 0.08), pu1 = Math.max(uo, uo + span.side * 0.08);
      frameWall(c, pu0, pu1, PARODOS_V - 0.45, PARODOS_V + 0.45, crown + 0.4, crown + 0.7, M.marble, M.marble);
    } else {
      const ku0 = Math.min(uo, uo + span.side * 0.16), ku1 = Math.max(uo, uo + span.side * 0.16);
      frameWall(c, ku0, ku1, PARODOS_V - 0.16, PARODOS_V + 0.16, crown - 0.1, crown + 0.22, M.tuffRecess, M.tuffRecess);
    }

    // Tribunal over the vault beside the orchestra: marble platform, thick capped parapet and two bisellia stools.
    const t0u = ui + span.side * 0.1, t1u = ui + span.side * 2.0;
    const tv0 = v0 - 0.12, tv1 = v1, parT = 0.14, parTop = PARODOS_DECK + 0.42;
    c.m.face([p(t0u, tv0, PARODOS_DECK + 0.02), p(t1u, tv0, PARODOS_DECK + 0.02), p(t1u, tv1, PARODOS_DECK + 0.02), p(t0u, tv1, PARODOS_DECK + 0.02)], M.marble, 0.97);
    frameWall(c, Math.min(t0u, t1u), Math.max(t0u, t1u), tv0, tv0 + parT, PARODOS_DECK, parTop, M.marbleShade, M.marble);
    const r0u = t0u, r1u = t0u + span.side * parT;
    frameWall(c, Math.min(r0u, r1u), Math.max(r0u, r1u), tv0 + parT, tv1, PARODOS_DECK, parTop, M.marbleShade, M.marble);
    for (const seat of tribunalSpots(fr).filter((t) => t.side === span.side)) boxFrame(c, seat.su, seat.sv, SEAT_SIDE, SEAT_SIDE, PARODOS_DECK + 0.02, seat.y, M.marble);
  }
}

/** Height of a bisellium over the marble of the tribunal, units. */
export const TRIBUNAL_SEAT = 0.2;
/** How wide and deep it is: no deeper than a thigh is long, so the legs hang in front of it. */
const SEAT_SIDE = 0.18;

/** The two bisellia of each tribunal (frame u, v, and the seat height): drawn as stools and sat on by the magistrate and
 *  the priestesses, so a figure never hovers. One list serves the drawing and the audience table. */
export function tribunalSpots(fr: TheatreFrame): { side: 1 | -1; su: number; sv: number; y: number }[] {
  return parodosSpans(fr).flatMap((span) => [0.8, 1.35].map((k) => ({
    side: span.side, su: span.uInner + span.side * k, sv: PARODOS_V - 0.1, y: PARODOS_DECK + 0.02 + TRIBUNAL_SEAT,
  })));
}

/** A place mapper for the exterior: frame point and height to map coordinates on a floor at `y0`. */
export const exteriorPlace = (fr: TheatreFrame, y0: number): Place => (su, sv, y) => {
  const [x, z] = fr.at(su, sv);
  return [x, y0 + y, z];
};
