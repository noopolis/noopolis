// The small openings and steps the crowd of the Amphitheatre uses: a door from each straight entrance into the vaulted
// corridor on either side, steps from the lower walk up the dividing wall at each aisle of the middle range, and the
// steps in the doors under the boxes. That these ways exist is attested (Mau 1899 pp. 216 to 218); sizes and the exact
// places of the corridor doors are reconstructed.
import type { CitySolids, Material } from "../../../shared/layout/index.ts";
import { drawArchedPortal } from "./pompeii-amphitheatre-cavea.ts";
import { AMPHITHEATRE_PLAN as P, AMPH_MAT as MAT, bayAngles, mToU, type AmphitheatreFrame } from "./pompeii-amphitheatre-plan.ts";
import { MEDIA_SCALAE } from "./pompeii-amphitheatre-seats.ts";
import { BOX_FLOOR_M, CRYPTA_DOOR, DOOR_STEPS, WALL_STEPS } from "./pompeii-amphitheatre-ways-in.ts";

/** A solid step on a ring: its front, sides and tread between two shares of a bay. */
function ringStep(m: CitySolids, f: AmphitheatreFrame, bay: number, s0: number, s1: number, r0: number, r1: number, front: "in" | "out", y0: number, y1: number, tread: Material): void {
  const [a0, , a1] = bayAngles(bay), aL = a0 + (a1 - a0) * s0, aR = a0 + (a1 - a0) * s1;
  const iL = f.ringAt(r0, aL), iR = f.ringAt(r0, aR), oL = f.ringAt(r1, aL), oR = f.ringAt(r1, aR), [p, q] = front === "in" ? [iL, iR] : [oR, oL];
  const wall = (a: readonly [number, number], b: readonly [number, number], light: number): void =>
    m.face([[a[0], y0, a[1]], [b[0], y0, b[1]], [b[0], y1, b[1]], [a[0], y1, a[1]]], MAT.greyTuffDark!, light);
  wall([p[0], p[1]], [q[0], q[1]], 0.78);
  wall([iL[0], iL[1]], [oL[0], oL[1]], 0.84);
  wall([oR[0], oR[1]], [iR[0], iR[1]], 0.84);
  m.face([[oL[0], y1, oL[1]], [oR[0], y1, oR[1]], [iR[0], y1, iR[1]], [iL[0], y1, iL[1]]], tread, 0.92);
}

export function drawAmphitheatreDoors(m: CitySolids, f: AmphitheatreFrame): void {
  const { wallV, halfW, crownM } = CRYPTA_DOOR;
  for (const u of [CRYPTA_DOOR.north, CRYPTA_DOOR.south]) for (const side of [-1, 1] as const) {
    const y = f.tunnelFloorY(u, side * wallV), front = side * (wallV - 0.06), back = side * (wallV - 0.02), w = halfW * side;
    drawArchedPortal(m, f.at(u + w, front), f.at(u - w, front), f.at(u + w, back), f.at(u - w, back), y, y + mToU(crownM - 0.6), y + mToU(crownM),
      y + mToU(crownM + 0.24), 0.86, MAT.brick!, MAT.greyTuff!, true);
  }
  const walkY = f.arenaY + mToU(3.88);
  for (const bay of MEDIA_SCALAE) for (const [r0, r1, top] of WALL_STEPS) ringStep(m, f, bay, 0.36, 0.64, r0, r1, "in", walkY, f.arenaY + mToU(top), MAT.limestone!);

  const terraceY = f.extY + mToU(P.lowerWallHeightM), floorY = f.arenaY + mToU(BOX_FLOOR_M);
  for (let bay = 1; bay < P.bays; bay += 3) {
    for (const [r0, r1, share] of DOOR_STEPS) ringStep(m, f, bay, 0.345, 0.655, r0, r1, "out", terraceY, terraceY + (floorY - terraceY) * share, MAT.sarno!);
    ringStep(m, f, bay, 0.345, 0.655, 31.65, 32.03, "out", terraceY, floorY, MAT.sarno!);
  }
}
