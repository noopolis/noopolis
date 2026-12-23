// Emporium quay cutaway, a reconstruction: the 142 x 18 m Marmorata quay is excavated only as walls and ramps, so
// the stacks, cranes and customs post are typical of the trade (Dressel 20 oil, Luna and Numidian marble, grain
// sacks) and are labelled so. Drawn in the exterior's frame: the lower apron toward the Tiber (-v), the brick
// terrace inland (+v).
import { ancientPaint, citySolids, type FloorFixtures, type PlaceFrame } from "../../../shared/layout/index.ts";
import { lathe } from "./city-landmark-kit.ts";
import { CITY_UNIT as M } from "./city-map-format.ts";
import { planKit } from "./rome-aventine-plan-frame.ts";
import { ROME_BRICK_LOOK, ROME_MARBLE_LOOK, ROME_STONES, ROME_TRAVERTINE_LOOK } from "./skin-rome-landmarks.ts";

export function emporiumQuayFixtures(frame: PlaceFrame): FloorFixtures[] {
  const m = citySolids(), k = planKit(frame, m), B = ROME_BRICK_LOOK, S = ROME_STONES;
  const trav = ancientPaint("limestone", ROME_TRAVERTINE_LOOK.stone), brick = ancientPaint("latericium", B.brick);
  const marble = ancientPaint("whiteMarble", ROME_MARBLE_LOOK.marble), giallo = ancientPaint("colouredMarble", S.gialloAntico);
  const terra = ancientPaint("terracotta", B.roof), timber = ancientPaint("timber", ROME_TRAVERTINE_LOOK.timber);
  const bronze = ancientPaint("bronze", S.bronze), sack = "#d4c39e", { halfU } = k;

  k.slab(-halfU, halfU, -9, 0, 0, trav, 0.08);
  k.slab(-halfU, halfU, 0, 9, 0.1, brick, 0.1);
  // Quay edge: travertine bollards pierced for the hawsers, every 11 m along the Tiber side.
  for (let u = -60.5; u <= 60.5; u += 11) {
    k.box(u, -8.2, 0, 1.2, 1.2, 0.9, trav);
    k.box(u, -8.2, 0.9, 0.4, 0.4, 0.22, bronze);
  }
  // Dressel 20 oil amphorae, stacked three high in rows on the lower apron, each row tied by a timber rail.
  const amphora = (u: number, v: number, h: number) => {
    const [x, z] = k.at(u, v);
    lathe(m, x, z, [[0.1 / M, k.y(h)], [0.3 / M, k.y(h + 0.3)], [0.27 / M, k.y(h + 0.6)], [0.11 / M, k.y(h + 0.82)]], 7, terra);
  };
  for (const u0 of [-58, -30, 24, 52]) {
    k.box(u0 + 3, -3.6, 0, 7, 2.6, 0.18, timber);
    for (let layer = 0; layer < 3; layer++) {
      for (let i = 0; i < 5 - layer; i++) for (const v of [-4.4, -2.8]) amphora(u0 + 1 + i * 1.2 + layer * 0.6, v, 0.18 + layer * 0.7);
    }
  }
  // Marble blocks quarried at Luna and in Numidia and Proconnesos, stacked beside the cranes.
  for (let i = 0; i < 8; i++) {
    const u = -62 + i * 17;
    k.box(u, 3.4, 0.2, 3.6, 2.2, 1.8, i % 2 ? giallo : marble);
    if (i % 3 === 0) k.box(u, 3.4, 2.0, 2.4, 1.6, 1.3, marble);
  }
  // Three treadwheel cranes at the water's edge: two masts, a jib and the walking drum.
  for (const u of [-40, 2, 40]) {
    for (const side of [-1, 1]) k.box(u + side * 0.7, -6.1, 0, 0.3, 0.3, 6.4, timber);
    k.box(u, -7.2, 6.2, 0.35, 4.6, 0.3, timber);
    k.disc(u + 1.5, -5.4, 1.5, 0.3, timber, 12);
    k.box(u + 1.5, -5.4, 0.3, 0.3, 0.3, 2.8, timber);
  }
  // Grain sacks carried up from the barges, and the customs post (statio) with its tiled roof.
  for (let i = 0; i < 12; i++) k.box(-20 + (i % 6) * 1.1, 6.2 + Math.floor(i / 6) * 0.9, 0.2, 0.9, 0.6, 0.45, sack);
  k.box(14, 5.3, 0.2, 9, 5, 3.4, brick);
  k.box(14, 5.3, 3.6, 10, 6, 0.4, terra);

  const lab = (name: string, u: number, v: number, y: number) => {
    const [x, z] = k.at(u, v);
    return { name, at: [x, y, z] as [number, number, number] };
  };
  return [{ faces: m.faces, labels: [
    lab("Dressel 20 oil amphorae, stacked (typical)", -30, -3.6, 1.4),
    lab("Marble blocks from Luna and Numidia (typical)", -28, 3.4, 1.6),
    lab("Treadwheel crane (reconstructed)", 2, -6.1, 2.6),
    lab("Customs post, statio (reconstructed)", 14, 5.3, 1.8),
  ] }];
}
