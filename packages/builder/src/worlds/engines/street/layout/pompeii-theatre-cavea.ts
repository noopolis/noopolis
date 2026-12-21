// The seating bowl and the drum of the Large Theatre (VIII.7.20): ima, media and summa cavea in their rows, the six
// cavea stairs, the thick outer drum with blind arcade and deep crypta door reveals, mast sockets and outside flights.
// Row counts and the stair count are attested (Mau 1899 pp.143-144); radii and heights are reconstructed proportions.
import type { Material } from "../../../shared/layout/index.ts";
import {
  CAVEA, CAVEA_ROWS, CRYPTA_DOOR_ANGLES, STAIR_ANGLES, STAIR_HALF, type CaveaRow,
} from "./pompeii-theatre-frame.ts";
import { THEATRE_MAT as M } from "./pompeii-theatre-materials.ts";
import {
  arcSteps, blockAt, frameAt, pairs, thickArcBand, thickArchedWall, tread, wallArc, wallRadial, type TheatreCtx,
} from "./pompeii-theatre-solids.ts";

/** Basalt blocks with round mast holes on the inside of the rim: Mau p.144 (modern rebuilding of the wall is doubted). */
export const SOCKET_COUNT = 33;
export const SOCKET_Y = 6.55;
const SOCKET_FROM = (6 * Math.PI) / 180, SOCKET_TO = (174 * Math.PI) / 180;
/** Radius fraction of the inside face of the rim wall. */
export const RIM_INNER_F = 0.895;

const zoneMaterial = (z: CaveaRow["zone"]): Material => (z === "summa" ? M.sarno : z === "diazoma" ? M.limestone : M.marble);

/** Angle spans of one row: seat wedges and the stair strips between them. */
function rowSpans(rMax: number, f: number): { a0: number; a1: number; stair: boolean }[] {
  const g = STAIR_HALF / (rMax * f);
  const out: { a0: number; a1: number; stair: boolean }[] = [];
  let a = 0;
  for (const s of STAIR_ANGLES) {
    out.push({ a0: a, a1: s - g, stair: false }, { a0: s - g, a1: s + g, stair: true });
    a = s + g;
  }
  out.push({ a0: a, a1: Math.PI, stair: false });
  return out;
}

/** The ima, diazoma, media and summa rows with the cavea stairs between the cunei. */
export function drawCavea(c: TheatreCtx): void {
  const { rMax } = c.fr;
  CAVEA_ROWS.forEach((row, i) => {
    const r0 = rMax * row.f0, r1 = rMax * row.f1;
    const seat = zoneMaterial(row.zone), light = 0.97 - (i % 2) * 0.05;
    for (const span of rowSpans(rMax, (row.f0 + row.f1) / 2)) {
      const col = span.stair ? M.sarno : seat;
      for (const [a, b] of pairs(arcSteps(span.a0, span.a1))) {
        tread(c, r0, r1, a, b, row.y, col, span.stair ? 0.9 : light);
        wallArc(c, r0, a, b, row.below, row.y, span.stair ? M.limestone : M.marbleShade, 0.82);
      }
    }
    // The ends of each row close solidly against the lateral retaining walls.
    for (const a of [0, Math.PI]) wallRadial(c, a, r0, r1, 0, row.y, M.greyTuff, 0.78);
  });
}

/** The thick outer drum: tuff lower arcade, deep crypta door reveals, segmented string course, and capped rim wall. */
export function drawDrum(c: TheatreCtx): void {
  const { rMax } = c.fr;
  const rOut = rMax * CAVEA.drumF, rCryptaOut = rMax * CAVEA.cryptaF1, rIn = rMax * RIM_INNER_F;
  const rBaseIn = rMax * CAVEA.cryptaF0;
  const doors = CRYPTA_DOOR_ANGLES.map((a) => ({ a, half: 0.3, spring: 0.55 }));

  // Lower storey (ground to crypta floor): solid curved outer drum and radial end closures.
  for (const [a, b] of pairs(arcSteps(0, Math.PI))) {
    wallArc(c, rOut, a, b, 0, CAVEA.cryptaFloor, M.greyTuff, 0.84);
  }
  for (const a of [0, Math.PI]) wallRadial(c, a, rBaseIn, rOut, 0, CAVEA.cryptaFloor, M.greyTuff, 0.78);

  // Blind arcade recesses along the lower drum (reconstructed, skipping the four outside stair spans).
  const bays = 30;
  for (let k = 0; k < bays; k++) {
    const a0 = (Math.PI * (k + 0.22)) / bays, a1 = (Math.PI * (k + 0.78)) / bays;
    const aMid = (a0 + a1) / 2;
    if (CRYPTA_DOOR_ANGLES.some((d) => { const { from, to } = flightSpan(d); return aMid > Math.min(from, to) - 0.05 && aMid < Math.max(from, to) + 0.05; })) continue;
    wallArc(c, rOut + 0.04, a0, a1, 0.12, 2.3, M.tuffRecess, 0.72);
    for (const [s0, s1] of pairs(arcSteps(a0, a1, (a1 - a0) / 4))) wallArc(c, rOut + 0.04, s0, s1, 2.3, 2.62, M.tuffRecess, 0.72);
  }

  // Crypta storey (cryptaFloor to summaBase): full-thickness curved wall (rCryptaOut..rOut) with deep door reveals and soffits.
  thickArchedWall(c, rCryptaOut, rOut, 0, Math.PI, CAVEA.cryptaFloor, CAVEA.summaBase, doors, {
    outer: M.greyTuff, inner: M.plaster, reveal: M.incertum, sill: M.limestone, outerLight: 0.84, innerLight: 0.78,
  }, { closeEnds: true });

  // Upper rim wall (summaBase to rimY): full-thickness wall (rIn..rOut) with plaster inner backing and limestone cap.
  for (const [a, b] of pairs(arcSteps(0, Math.PI))) {
    wallArc(c, rOut, a, b, CAVEA.summaBase, CAVEA.rimY, M.greyTuff, 0.84);
    wallArc(c, rIn, a, b, CAVEA.summaBase + 0.46, CAVEA.rimY, M.plaster, 0.8);
    tread(c, rIn, rOut + 0.06, a, b, CAVEA.rimY, M.limestone, 0.96);
    tread(c, rCryptaOut, rIn, a, b, CAVEA.summaBase + 0.48, M.limestone, 0.9);
  }
  for (const a of [0, Math.PI]) {
    wallRadial(c, a, rIn, rOut + 0.06, CAVEA.summaBase, CAVEA.rimY, M.greyTuff, 0.78);
    wallRadial(c, a, rCryptaOut, rIn, CAVEA.summaBase, CAVEA.summaBase + 0.48, M.greyTuff, 0.78);
  }

  // Segmented projecting string course and rim cornice (following arcSteps so no chord ever spans the bowl).
  thickArcBand(c, rOut, rOut + 0.06, 0, Math.PI, 3.44, 3.6, M.limestone, M.limestone, { capTop: true, capBottom: true, closeEnds: true });
  thickArcBand(c, rOut, rOut + 0.06, 0, Math.PI, CAVEA.rimY - 0.2, CAVEA.rimY, M.limestone, M.limestone, { capTop: true, capBottom: true, closeEnds: true });
}

/** Angles of the mast sockets along the rim, evenly spaced over the semicircle. Spacing is reconstructed. */
export const socketAngles = (): number[] =>
  Array.from({ length: SOCKET_COUNT }, (_, i) => SOCKET_FROM + ((SOCKET_TO - SOCKET_FROM) * i) / (SOCKET_COUNT - 1));

/** Basalt blocks with round mast holes on the inside of the rim wall (Mau p.144). Count and spacing are reconstructed. */
export function drawMastSockets(c: TheatreCtx): void {
  const rIn = c.fr.rMax * RIM_INNER_F;
  for (const a of socketAngles()) {
    blockAt(c, rIn - 0.04, a, 0.16, 0.34, SOCKET_Y - 0.2, SOCKET_Y + 0.2, M.basalt);
    // The mast hole, a dark square seen from above and on the block's inner face.
    blockAt(c, rIn - 0.06, a, 0.1, 0.14, SOCKET_Y + 0.2, SOCKET_Y + 0.215, M.basaltDark);
  }
}

/** Number of steps of one outside flight and the rise of each, units. */
export const FLIGHT_STEPS = 24;

/** Where one outside flight starts and ends along the drum: the door angle and the angle the flight climbs from. */
export function flightSpan(doorAngle: number): { from: number; to: number } {
  const dir = doorAngle < Math.PI / 2 ? -1 : 1;
  return { from: doorAngle + dir * 0.43, to: doorAngle };
}

/** Steep solid masonry stairs hugging the outside of the drum, with thick capped parapets up to each crypta door. */
export function drawOutsideFlights(c: TheatreCtx): void {
  const { rMax } = c.fr;
  const r0 = rMax * CAVEA.drumF + 0.05, r1 = rMax * 0.995, rParIn = r1 - 0.12;
  const pt = (r: number, a: number, y: number) => { const [su, sv] = frameAt(r, a); return c.P(su, sv, y); };
  for (const door of CRYPTA_DOOR_ANGLES) {
    const { from, to } = flightSpan(door);
    const rise = CAVEA.cryptaFloor / FLIGHT_STEPS;
    for (let s = 0; s < FLIGHT_STEPS; s++) {
      const a0 = from + ((to - from) * s) / FLIGHT_STEPS, a1 = from + ((to - from) * (s + 1)) / FLIGHT_STEPS;
      const yPrev = rise * s, y = rise * (s + 1);
      tread(c, r0, rParIn, a0, a1, y, M.sarno, 0.9);
      wallRadial(c, a0, r0, rParIn, yPrev, y, M.incertum, 0.78);
      // Solid masonry substructure to ground on both outer and inner flanks of the stair.
      wallArc(c, r1, a0, a1, 0, y, M.greyTuff, 0.78);
      wallArc(c, r0, a0, a1, 0, y, M.incertum, 0.7);
    }
    // Landing at the crypta door with solid masonry base to ground.
    const [aA, aB] = from < to ? [to, to + 0.07] : [to - 0.07, to];
    tread(c, r0, rParIn, aA, aB, CAVEA.cryptaFloor, M.limestone, 0.92);
    wallArc(c, r1, aA, aB, 0, CAVEA.cryptaFloor, M.greyTuff, 0.78);
    wallArc(c, r0, aA, aB, 0, CAVEA.cryptaFloor, M.incertum, 0.7);
    const aLandEnd = from < to ? aB : aA;
    wallRadial(c, aLandEnd, r0, r1, 0, CAVEA.cryptaFloor + 0.5, M.greyTuff, 0.76);
    wallRadial(c, from, r0, r1, 0, 0.5, M.greyTuff, 0.74);

    // Thick outer parapet (rParIn..r1) with outer face, inner face and sloped limestone coping cap.
    const parY = (a: number): number => {
      const t = Math.max(0, Math.min(1, (a - from) / (to - from)));
      return CAVEA.cryptaFloor * t + 0.5;
    };
    const [spanMin, spanMax] = from < to ? [from, aB] : [aA, from];
    for (const [s0, s1] of pairs(arcSteps(spanMin, spanMax, 0.05))) {
      const y0 = parY(s0), y1 = parY(s1);
      const base0 = Math.max(0, y0 - 0.5), base1 = Math.max(0, y1 - 0.5);
      c.m.face([pt(r1, s0, base0), pt(r1, s1, base1), pt(r1, s1, y1), pt(r1, s0, y0)], M.greyTuff, 0.74);
      c.m.face([pt(rParIn, s0, base0), pt(rParIn, s1, base1), pt(rParIn, s1, y1), pt(rParIn, s0, y0)], M.incertum, 0.7);
      c.m.face([pt(rParIn, s0, y0), pt(r1, s0, y0), pt(r1, s1, y1), pt(rParIn, s1, y1)], M.limestone, 0.94);
    }
  }
}
