// Baths of Caracalla cutaway, a reconstruction after the published plan (Delbrueck, Hoffmann, Ward-Perkins): only
// the walls, the pools and the great rooms' footprints survive. Metres in the exterior frame: u along the 220 m long
// side, v across it with +v to the south-west, the natatio to the north-east (-v) and the caldarium rotunda to the
// south-west. Every dimension here is the one the exterior draws; the finishes, benches and niche statues are inferred.
import { ancientPaint, citySolids, type FloorFixtures, type Material, type PlaceFrame } from "../../../shared/layout/index.ts";
import { standingStatue } from "./ancient-statue-kit.ts";
import { lathe } from "./city-landmark-kit.ts";
import { CITY_UNIT as M } from "./city-map-format.ts";
import { planKit, PLAN_FLOOR } from "./rome-aventine-plan-frame.ts";
import { ROME_BRICK_LOOK, ROME_MARBLE_LOOK, ROME_STONES } from "./skin-rome-landmarks.ts";

const FRIG_V0 = -39, FRIG_V1 = -13, TEP_V1 = 10, WALL_H = 3.4;
const WING = 52, PAL_V0 = -57, PAL_V1 = 32.85, CALDARIUM_V = 50.35, CALDARIUM_R = 17.5;

export function caracallaFixtures(frame: PlaceFrame): FloorFixtures[] {
  const m = citySolids(), k = planKit(frame, m), L = ROME_MARBLE_LOOK, B = ROME_BRICK_LOOK, S = ROME_STONES;
  const marble = ancientPaint("whiteMarble", L.marble), porphyry = ancientPaint("colouredMarble", S.porphyry);
  const giallo = ancientPaint("colouredMarble", S.gialloAntico), granite = ancientPaint("limestone", S.greyGranite);
  const gilt = ancientPaint("bronze", S.giltBronze), brick = ancientPaint("latericium", B.brick);
  const trav = ancientPaint("limestone", L.stone), sand = ancientPaint("cocciopesto", "#d9c28f");
  const hypocaust = ancientPaint("cocciopesto", "#b86a4e"), tesserae = ancientPaint("tesserae", "#e4dccb");
  const { halfU, halfV } = k;
  const wall = (u0: number, v0: number, u1: number, v1: number, h = WALL_H) => k.wall(u0, v0, u1, v1, 1.6, h, brick);
  // A wall along u or v that leaves doorways at the given gaps (centre, half-width).
  const run = (alongU: boolean, fixed: number, from: number, to: number, gaps: readonly (readonly [number, number])[] = []) => {
    const piece = (a: number, b: number) => (alongU ? wall(a, fixed, b, fixed) : wall(fixed, a, fixed, b));
    let a = from;
    for (const [c, w] of [...gaps].sort((p, q) => p[0] - q[0])) {
      if (c - w > a) piece(a, c - w);
      a = c + w;
    }
    if (to > a) piece(a, to);
  };
  const floor = (u0: number, u1: number, v0: number, v1: number, color: Material) => k.slab(u0, u1, v0, v1, 0.02, color);
  const statue = (u: number, v: number, faceU: number, faceV: number, heightM: number, pose: "athlete" | "draped" | "standing",
    attribute: "none" | "scroll" | "sceptre" | "patera", plinth = 1.1, body = marble) => {
    standingStatue(m, {
      at: k.at(u, v), y: PLAN_FLOOR + 0.02 / M, yaw: k.heading(faceU, faceV), heightM, pose, attribute, body,
      accent: gilt, pedestalH: plinth, pedestalStone: giallo,
    });
  };

  // The whole block rests on a travertine slab; each great room lays its own finish above it.
  k.slab(-halfU, halfU, -halfV, halfV, 0, trav, 0.04);
  rooms();

  function rooms(): void {
    // Natatio: the open-air pool, 52 x 23 m, behind a screen of columns and niche statues.
    k.pool(-26, 26, -64, -41, marble, B.water, 0.6);
    for (let i = 0; i < 7; i++) k.column(-24 + i * 8, -65.5, 0, 0.55, 13.5, "corinthian", granite, marble);
    wall(-34, -67.5, 34, -67.5, 9);
    for (let i = 0; i < 8; i++) statue(-21 + i * 6, -66.2, 0, 1, 3.1, i % 2 ? "draped" : "standing", "none", 0.9);
    // Frigidarium: 58 x 26 m, eight granite columns carrying the groin vault, a cold pool in each corner.
    floor(-29, 29, FRIG_V0 + 1, FRIG_V1 - 1, tesserae);
    floor(-14, 14, FRIG_V0 + 6, FRIG_V1 - 6, giallo);
    run(true, FRIG_V0, -30, 30, [[0, 8]]);
    run(true, FRIG_V1, -30, 30, [[0, 8]]);
    for (const side of [-1, 1]) {
      for (const v of [-33, -19]) k.pool(side * 23.5 - 4.5, side * 23.5 + 4.5, v - 4, v + 4, marble, B.water, 0.7);
      for (const u of [8, 16]) for (const v of [-33, -19]) k.column(side * u, v, 0, 0.9, 12.5, "corinthian", granite, marble);
      statue(side * 27.5, -26, -side, 0, side < 0 ? 3.17 : 3.42, side < 0 ? "athlete" : "draped", side < 0 ? "none" : "scroll");
    }
    // Tepidarium and the two warm side halls with heated pools.
    floor(-18, 18, FRIG_V1 + 1, TEP_V1 - 1, porphyry);
    run(true, TEP_V1, -30, 30, [[0, 8]]);
    for (const side of [-1, 1]) {
      run(false, side * 18, FRIG_V1, TEP_V1, [[(FRIG_V1 + TEP_V1) / 2, 5]]);
      k.pool(side * 24 - 4.5, side * 24 + 4.5, -10, 7, marble, B.water, 0.6);
    }
    // Vestibule and the two circular laconica (dry-heat rooms over a hypocaust floor).
    for (const side of [-1, 1]) {
      lathe(m, k.at(side * 19, 21)[0], k.at(side * 19, 21)[1], [[6.5 / M, k.y(0)], [6.5 / M, k.y(3.4)]], 14, brick);
      k.disc(side * 19, 21, 6.2, 0.02, hypocaust, 14);
      run(false, side * 8, TEP_V1, PAL_V1 - 2, [[18, 4]]);
    }
    floor(-8, 8, TEP_V1 + 1, PAL_V1 - 1, porphyry);
    // Caldarium: the 35 m rotunda, five heated basins round a porphyry labrum, entrance on its north axis.
    caldarium();
    // Lateral wings: apodyteria with benches on the north side, the apsed sweating rooms south of them.
    for (const side of [-1, 1]) {
      run(false, side * 30, FRIG_V0, 24.85, [[-26, 3], [-2, 3], [18, 3]]);
      run(false, side * WING, FRIG_V0, 24.85, [[-26, 4], [-2, 4]]);
      run(true, FRIG_V1, side * 30, side * WING, [[side * 41, 3]]);
      floor(side * 31, side * 51, FRIG_V0 + 1, FRIG_V1 - 1, giallo);
      k.box(side * 50, -26, 0, 1.0, 22, 0.5, trav);
      for (const v of [-37.2, -14.8]) k.box(side * 41, v, 0, 18, 1.0, 0.5, trav);
      k.disc(side * 41, -2, 8, 0.02, hypocaust, 16);
    }
    palaestrae();
  }

  function caldarium(): void {
    const cv = CALDARIUM_V, r = CALDARIUM_R;
    k.disc(0, cv, r - 1, 0.02, porphyry, 28);
    k.disc(0, cv, r - 6, 0.04, tesserae, 24);
    const [lx, lz] = k.at(0, cv);
    lathe(m, lx, lz, [[2.8 / M, k.y(0)], [2.8 / M, k.y(1.1)], [2.3 / M, k.y(1.1)]], 16, porphyry);
    k.disc(0, cv, 2.3, 1.1, B.water, 16);
    for (const deg of [-150, -30, 30, 90, 150]) {
      const a = (deg * Math.PI) / 180, du = Math.cos(a), dv = Math.sin(a), cu = du * 12.4, cw = cv + dv * 12.4;
      k.box(cu, cw, 0, 7, 3.6, 0.7, marble, Math.atan2(du, -dv));
      k.box(cu, cw, 0.6, 6, 2.6, 0.15, B.water, Math.atan2(du, -dv));
    }
    const segments = 26;
    for (let i = 0; i < segments; i++) {
      const a0 = (i / segments) * Math.PI * 2, a1 = ((i + 1) / segments) * Math.PI * 2, mid = (a0 + a1) / 2;
      if (Math.abs(mid - Math.PI * 1.5) < 0.3) continue;
      const p = (a: number): [number, number] => [Math.cos(a) * (r - 0.8), cv + Math.sin(a) * (r - 0.8)];
      wall(...p(a0), ...p(a1), 6);
    }
  }

  function palaestrae(): void {
    for (const side of [-1, 1]) {
      const u0 = side * (WING + 1), u1 = side * 100, lo = Math.min(u0, u1), hi = Math.max(u0, u1);
      floor(lo, hi, PAL_V0, PAL_V1, sand);
      for (let i = 0; i <= 6; i++) {
        const u = lo + 3 + (i * (hi - lo - 6)) / 6;
        for (const v of [PAL_V0 + 3, PAL_V1 - 3]) k.column(u, v, 0, 0.45, 7, "ionic", marble, marble);
      }
      for (let j = 1; j < 11; j++) {
        const v = PAL_V0 + 3 + (j * (PAL_V1 - PAL_V0 - 6)) / 11;
        for (const u of [lo + 3, hi - 3]) k.column(u, v, 0, 0.45, 7, "ionic", marble, marble);
      }
      wall(side * 101, PAL_V0 + 14, side * 101, PAL_V1 - 14, 5);
    }
    // The Farnese Bull (Toro Farnese, found in the baths in 1545): a marble group on a stepped base in the east court.
    const bx = 76, bv = -12.5;
    k.box(bx, bv, 0, 9, 9, 0.5, trav);
    k.box(bx, bv, 0.5, 6, 6, 1.3, giallo);
    k.box(bx, bv, 1.8, 3.6, 2.6, 0.9, marble);
    k.box(bx + 0.4, bv, 2.7, 2.6, 1.2, 1.1, marble);
    k.box(bx + 1.7, bv, 3.2, 0.9, 0.8, 0.8, marble);
    for (const [du, dv] of [[-1.6, -1.4], [-1.6, 1.4], [1.1, 1.6]] as const) {
      statue(bx + du, bv + dv, 0, -Math.sign(dv), 2.5, "athlete", "none", 0, marble);
    }
  }

  const lab = (name: string, u: number, v: number, y = 1.5) => {
    const [x, z] = k.at(u, v);
    return { name, at: [x, y, z] as [number, number, number] };
  };
  return [{ faces: m.faces, labels: [
    lab("Natatio, open-air pool (reconstructed)", 0, -52),
    lab("Frigidarium, cold hall (reconstructed)", 0, -26, 2.2),
    lab("Farnese Hercules and Flora (reconstructed placing)", -27.5, -26, 2.0),
    lab("Tepidarium and heated pools (reconstructed)", 0, -2),
    lab("Caldarium rotunda, 35 m (reconstructed)", 0, CALDARIUM_V, 1.8),
    lab("Palaestra with the Farnese Bull (reconstructed placing)", 76, -12.5, 1.7),
    lab("Apodyterium, changing rooms (reconstructed)", -41, -26),
  ] }];
}
