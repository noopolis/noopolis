// The velarium (velum) of the Large Theatre: the linen awning stretched from masts set in basalt blocks on the inside
// of the rim to the roof of the stage (Mau 1899 p.144; park guide p.113: adopted in the Augustan works, used on warm days).
// Attested: the basalt blocks with round mast holes (their ancient date is doubted because the upper wall was rebuilt
// in modern times). Reconstructed: the sail panels, the masts, the ropes, the anchor line on the stage and the furled state.
import { POMPEII_LM as C } from "./skin-pompeii-landmarks.ts";
import { THEATRE_ORG_U } from "./pompeii-theatre-frame.ts";
import { FRONS_TOP } from "./pompeii-theatre-ad79.ts";
import { RIM_INNER_F, SOCKET_Y, socketAngles } from "./pompeii-theatre-cavea.ts";
import { blockAt, frameAt, type TheatreCtx } from "./pompeii-theatre-solids.ts";
import type { Point3 } from "./street-path-types.ts";

export type VelariumState = "deployed" | "furled";

/** Mast top height and where the sails hang from, units above the stage-side floor. */
export const MAST_TOP = 8.0;
const LINEN = "#ece4d0", LINEN_ALT = "#e0d6bf", ROLL = "#d9ceb4";
const SAG = 0.28;

/** The masts, sail panels (deployed) or rolled bundles (furled) of the awning. */
export function drawVelarium(c: TheatreCtx, state: VelariumState): void {
  const { rMax } = c.fr;
  const rMast = rMax * RIM_INNER_F - 0.1;
  const angles = socketAngles();
  for (const a of angles) blockAt(c, rMast, a, 0.1, 0.1, SOCKET_Y - 0.15, MAST_TOP, C.timber);
  const pt = (su: number, sv: number, y: number): Point3 => c.P(su, sv, y);
  for (let i = 0; i + 1 < angles.length; i++) {
    const a0 = angles[i]!, a1 = angles[i + 1]!, col = i % 2 ? LINEN_ALT : LINEN;
    if (state === "furled") {
      blockAt(c, rMast - 0.12, (a0 + a1) / 2, 0.22, (a1 - a0) * rMast * 0.92, MAST_TOP - 0.55, MAST_TOP - 0.3, ROLL);
      continue;
    }
    // Each panel runs from its two mast tops to its two anchor points on the line along the front of the stage roof.
    const top = (a: number): [number, number] => frameAt(rMast, a);
    const anchor = (a: number): [number, number] => [THEATRE_ORG_U + Math.cos(a) * rMax * RIM_INNER_F, 1.0];
    const strips = 4;
    for (let k = 0; k < strips; k++) {
      const s0 = k / strips, s1 = (k + 1) / strips;
      const along = (a: number, s: number): Point3 => {
        const [tu, tv] = top(a), [au, av] = anchor(a);
        return pt(tu + (au - tu) * s, tv + (av - tv) * s, MAST_TOP + (FRONS_TOP - MAST_TOP) * s - SAG * Math.sin(Math.PI * s));
      };
      c.m.face([along(a0, s0), along(a1, s0), along(a1, s1), along(a0, s1)], col, 1);
    }
  }
}

/** Highest sail point over the cavea for a state, units; the furled bundles stay at the rim. For audits. */
export const velariumLowest = (state: VelariumState): number => (state === "deployed" ? FRONS_TOP - SAG : MAST_TOP - 0.55);
