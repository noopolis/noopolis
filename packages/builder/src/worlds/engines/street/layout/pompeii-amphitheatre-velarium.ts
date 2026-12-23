// The awning (velum) of the Amphitheatre: linen sails between the masts of the outer wall, on the side the afternoon
// sun comes from, held out over the seats by ropes. Attested: the awning itself, promised in painted notices of games
// ("vela erunt"), the pierced corbels its masts stood in, and sails hung over one side of the bowl in the painting of
// the riot of AD 59. Reconstructed: how many sails, their cut, the ring of rope they hang from and the furled state.
import type { CitySolids } from "../../../shared/layout/index.ts";
import { AMPHITHEATRE_PLAN as P, bayAngles, mToU, type AmphitheatreFrame } from "./pompeii-amphitheatre-plan.ts";
import type { VelariumState } from "./pompeii-theatre-velarium.ts";
import type { Point3 } from "./street-path-types.ts";

/** Radii from the arena's edge and heights over the arena, metres: the masts' tops, and the ring of rope over the middle range. */
export const MAST = { rM: 32.6, topM: 19.7 }, ROPE_RING = { rM: 13.5, hM: 17.6 } as const;
/** The bays between which sails hang: from the east side of the south entrance round to the west (0 is SSE, 15 WSW). */
export const SAIL_BAYS = { from: -8, to: 16 } as const;
const LINEN = "#ece4d0", LINEN_ALT = "#dccfb2", STRIPE = "#a9543f", ROPE = "#8f7a55", ROLL = "#d9ceb4";
const SAG_M = 1.5, ROPE_W_M = 0.07;

export function drawAmphitheatreVelarium(m: CitySolids, f: AmphitheatreFrame, state: VelariumState): void {
  const at = (rM: number, theta: number, hM: number): Point3 => { const [x, z] = f.ringAt(rM, theta); return [x - f.cx, mToU(hM), z - f.cz]; };
  const rope = (a: Point3, b: Point3, sagM = 0, steps = 1): void => {
    const w = mToU(ROPE_W_M) / 2, on = (t: number): Point3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t - mToU(sagM) * Math.sin(Math.PI * t), a[2] + (b[2] - a[2]) * t];
    const len = Math.hypot(b[0] - a[0], b[2] - a[2]) || 1, nx = (-(b[2] - a[2]) / len) * w, nz = ((b[0] - a[0]) / len) * w;
    for (let i = 0; i < steps; i++) {
      const [p, q] = [on(i / steps), on((i + 1) / steps)];
      m.face([[p[0], p[1] - w, p[2]], [q[0], q[1] - w, q[2]], [q[0], q[1] + w, q[2]], [p[0], p[1] + w, p[2]]], ROPE, 0.9);
      m.face([[p[0] - nx, p[1], p[2] - nz], [q[0] - nx, q[1], q[2] - nz], [q[0] + nx, q[1], q[2] + nz], [p[0] + nx, p[1], p[2] + nz]], ROPE, 0.9);
    }
  };
  if (state === "deployed") for (let i = 0; i < P.bays; i += 2) {
    const mid = bayAngles(i)[1], next = bayAngles(i + 2)[1];
    rope(at(MAST.rM, mid, MAST.topM), at(ROPE_RING.rM, mid, ROPE_RING.hM), 0.5, 4);
    rope(at(ROPE_RING.rM, mid, ROPE_RING.hM), at(ROPE_RING.rM, next, ROPE_RING.hM));
  }
  for (let i = SAIL_BAYS.from; i < SAIL_BAYS.to; i += 2) {
    const a0 = bayAngles(i)[1], a1 = bayAngles(i + 2)[1];
    if (state === "furled") {
      const [p, q] = [at(MAST.rM - 0.3, a0, MAST.topM - 0.5), at(MAST.rM - 0.3, a1, MAST.topM - 0.5)], thick = mToU(0.34), steps = 6;
      // Rolled up under its rope, hanging a little between the ties.
      const on = (t: number, up: number): Point3 => [p[0] + (q[0] - p[0]) * t, p[1] - mToU(0.5) * Math.sin(Math.PI * t) + up, p[2] + (q[2] - p[2]) * t];
      for (let k = 0; k < steps; k++) m.face([on(k / steps, -thick), on((k + 1) / steps, -thick), on((k + 1) / steps, 0), on(k / steps, 0)], ROLL, 0.95);
      continue;
    }
    // From rope to rope and from the masts to the ring, slack in both directions; the edge to the arena is cut in a bow.
    const across = 6, along = 6;
    const point = (u: number, w: number): Point3 => {
      const t = 0.03 + 0.94 * u, bow = 4 * t * (1 - t), out = 0.02 + (0.96 - 0.09 * bow) * w;
      const r = MAST.rM + (ROPE_RING.rM - MAST.rM) * out, h = MAST.topM + (ROPE_RING.hM - MAST.topM) * out - 0.5 * Math.sin(Math.PI * out);
      const [a, b] = [at(r, a0, h), at(r, a1, h)], belly = mToU(SAG_M) * bow * (0.35 + 0.65 * Math.sin(Math.PI * Math.min(1, out + 0.08)));
      return [a[0] + (b[0] - a[0]) * t, a[1] - belly, a[2] + (b[2] - a[2]) * t];
    };
    for (let k = 0; k < across; k++) for (let j = 0; j < along; j++) {
      const paint = j === along - 1 ? STRIPE : ((i / 2) & 1) ? LINEN_ALT : LINEN;
      m.face([point(k / across, j / along), point((k + 1) / across, j / along), point((k + 1) / across, (j + 1) / along), point(k / across, (j + 1) / along)], paint, 0.96 + 0.04 * Math.cos((k / across) * Math.PI * 2));
    }
  }
}
