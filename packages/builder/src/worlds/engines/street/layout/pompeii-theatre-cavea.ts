// The seating bowl and the drum of the Large Theatre (VIII.7.20): ima, media and summa cavea in their rows, the six
// cavea stairs, the outer drum with its blind arcade, the mast sockets of the velarium and the stairs up the outside.
// Row counts and the stair count are attested (Mau 1899 pp.143-144); radii and heights are reconstructed proportions.
import { POMPEII_LM as C } from "./skin-pompeii-landmarks.ts";
import {
  CAVEA, CAVEA_ROWS, CRYPTA_DOOR_ANGLES, STAIR_ANGLES, STAIR_HALF, type CaveaRow,
} from "./pompeii-theatre-frame.ts";
import {
  archedWall, arcSteps, blockAt, pairs, tread, wallArc, wallRadial, type TheatreCtx,
} from "./pompeii-theatre-solids.ts";

/** Basalt blocks with round mast holes on the inside of the rim: Mau p.144 (modern rebuilding of the wall is doubted). */
export const SOCKET_COUNT = 33;
export const SOCKET_Y = 6.55;
const SOCKET_FROM = (6 * Math.PI) / 180, SOCKET_TO = (174 * Math.PI) / 180;
/** Radius fraction of the inside face of the rim wall. */
export const RIM_INNER_F = 0.895;

const zoneColour = (z: CaveaRow["zone"]): string => (z === "summa" ? C.travertine : z === "diazoma" ? C.limestone : C.marble);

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
    const seat = zoneColour(row.zone), light = 0.97 - (i % 2) * 0.05;
    for (const span of rowSpans(rMax, (row.f0 + row.f1) / 2)) {
      const col = span.stair ? C.travertine : seat;
      for (const [a, b] of pairs(arcSteps(span.a0, span.a1))) {
        tread(c, r0, r1, a, b, row.y, col, span.stair ? 0.9 : light);
        wallArc(c, r0, a, b, row.below, row.y, span.stair ? C.limestone : C.marbleShade, 0.82);
      }
    }
    // The ends of each row close against the lateral walls.
    for (const a of [0, Math.PI]) wallRadial(c, a, r0, r1, 0, row.y, C.tuff, 0.78);
  });
}

/** The outer face of the drum: tuff wall with a blind arcade, a string course at the crypta floor, the rim and its cap. */
export function drawDrum(c: TheatreCtx): void {
  const { rMax } = c.fr;
  const rOut = rMax * CAVEA.drumF, rIn = rMax * RIM_INNER_F;
  const doors = CRYPTA_DOOR_ANGLES.map((a) => ({ a, half: 0.3, spring: 0.55, sill: CAVEA.cryptaFloor }));
  // Outer face: floor to the crypta floor level is the arcade storey; above it the plain wall to the rim.
  archedWall(c, rOut, 0, Math.PI, 0, CAVEA.rimY, doors, C.tuff, 0.84);
  const bays = 30;
  for (let k = 0; k < bays; k++) {
    const a0 = (Math.PI * (k + 0.22)) / bays, a1 = (Math.PI * (k + 0.78)) / bays;
    const aMid = (a0 + a1) / 2;
    if (CRYPTA_DOOR_ANGLES.some((d) => { const { from, to } = flightSpan(d); return aMid > Math.min(from, to) - 0.05 && aMid < Math.max(from, to) + 0.05; })) continue;
    // Blind arch: a dark panel just proud of the wall (reconstructed, bay spacing from the arcade the piers carry).
    wallArc(c, rOut * 1.002, a0, a1, 0.12, 2.3, C.tuffDark, 0.7);
    const head = arcSteps(a0, a1, (a1 - a0) / 4);
    for (const [s0, s1] of pairs(head)) wallArc(c, rOut * 1.002, s0, s1, 2.3, 2.62, C.tuffDark, 0.7);
  }
  // String course on the face and a cap on the rim.
  wallArc(c, rOut * 1.004, 0, Math.PI, 3.45, 3.62, C.travertine, 0.9);
  wallArc(c, rOut * 1.004, 0, Math.PI, CAVEA.rimY - 0.2, CAVEA.rimY, C.travertine, 0.92);
  for (const [a, b] of pairs(arcSteps(0, Math.PI))) {
    tread(c, rIn, rOut * 1.004, a, b, CAVEA.rimY, C.travertine, 0.96);
    wallArc(c, rIn, a, b, CAVEA.summaBase + 0.5, CAVEA.rimY, C.plaster, 0.8);
  }
  for (const a of [0, Math.PI]) wallRadial(c, a, rIn, rOut * 1.004, 0, CAVEA.rimY, C.tuff, 0.78);
}

/** Angles of the mast sockets along the rim, evenly spaced over the semicircle. Spacing is reconstructed. */
export const socketAngles = (): number[] =>
  Array.from({ length: SOCKET_COUNT }, (_, i) => SOCKET_FROM + ((SOCKET_TO - SOCKET_FROM) * i) / (SOCKET_COUNT - 1));

/** Basalt blocks with round mast holes on the inside of the rim wall (Mau p.144). Count and spacing are reconstructed. */
export function drawMastSockets(c: TheatreCtx): void {
  const rIn = c.fr.rMax * RIM_INNER_F;
  for (const a of socketAngles()) {
    blockAt(c, rIn - 0.16, a, 0.36, 0.34, SOCKET_Y - 0.2, SOCKET_Y + 0.2, C.basalt);
    // The mast hole, a dark square seen from above and on the block's inner face.
    blockAt(c, rIn - 0.24, a, 0.12, 0.14, SOCKET_Y + 0.2, SOCKET_Y + 0.215, C.shade);
  }
}

/** Number of steps of one outside flight and the rise of each, units. */
export const FLIGHT_STEPS = 24;

/** Where one outside flight starts and ends along the drum: the door angle and the angle the flight climbs from. */
export function flightSpan(doorAngle: number): { from: number; to: number } {
  const dir = doorAngle < Math.PI / 2 ? -1 : 1;
  return { from: doorAngle + dir * 0.43, to: doorAngle };
}

/** Steep stairs hugging the outside of the drum, one up to each crypta door (Mau p.144: a steep passage from Stabian Street). */
export function drawOutsideFlights(c: TheatreCtx): void {
  const { rMax } = c.fr;
  const r0 = rMax * CAVEA.drumF * 1.004, r1 = rMax * 0.995;
  for (const door of CRYPTA_DOOR_ANGLES) {
    const { from, to } = flightSpan(door);
    const rise = CAVEA.cryptaFloor / FLIGHT_STEPS;
    for (let s = 0; s < FLIGHT_STEPS; s++) {
      const a0 = from + ((to - from) * s) / FLIGHT_STEPS, a1 = from + ((to - from) * (s + 1)) / FLIGHT_STEPS;
      const y = rise * (s + 1);
      tread(c, r0, r1, a0, a1, y, C.limestone, 0.9);
      wallArc(c, r1, a0, a1, rise * s, y, C.tuff, 0.74);
      wallArc(c, r0, a0, a1, rise * s, y, C.tuff, 0.74);
    }
    // The landing at the door, level with the corridor floor, and the parapet on the outer edge of the flight.
    const [aA, aB] = from < to ? [to, to + 0.07] : [to - 0.07, to];
    tread(c, r0, r1, aA, aB, CAVEA.cryptaFloor, C.limestone, 0.9);
    for (const [s0, s1] of pairs(arcSteps(Math.min(from, to), Math.max(from, to), 0.05))) {
      const t = (a: number): number => Math.abs((a - from) / (to - from));
      wallArc(c, r1, s0, s1, 0.1, CAVEA.cryptaFloor * Math.max(t(s0), t(s1)) + 0.5, C.tuff, 0.7);
    }
  }
}
