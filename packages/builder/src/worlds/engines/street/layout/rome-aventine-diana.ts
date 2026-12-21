// Temple of Diana Aventina cutaway, a reconstruction: the temple is known from the Forma Urbis fragment and from
// Dionysius (4.26) and Livy (1.45) on the federal law, not from excavation. The plan reads the exterior's own frame
// (front, steps and colonnade toward +u), cut 4.5 m above the podium so the cella can be seen into.
import { ancientPaint, citySolids, type FloorFixtures, type PlaceFrame } from "../../../shared/layout/index.ts";
import { standingStatue } from "./ancient-statue-kit.ts";
import { CITY_UNIT as M } from "./city-map-format.ts";
import { planKit, PLAN_FLOOR } from "./rome-aventine-plan-frame.ts";
import { ROME_MARBLE_LOOK, ROME_STONES } from "./skin-rome-landmarks.ts";

const PODIUM = 3.8, CUT = 4.5, COLUMN_R = 0.68;

export function dianaFixtures(frame: PlaceFrame): FloorFixtures[] {
  const m = citySolids(), k = planKit(frame, m, false), L = ROME_MARBLE_LOOK, S = ROME_STONES;
  const marble = ancientPaint("whiteMarble", L.marble), trav = ancientPaint("limestone", L.stone);
  const giallo = ancientPaint("colouredMarble", S.gialloAntico), gilt = ancientPaint("bronze", S.giltBronze);
  const bronze = ancientPaint("bronze", S.bronze), wood = ancientPaint("timber", "#8a5a36");
  const { halfU: hu, halfV: hv } = k;
  const stairU = hu * 0.68, cellaU0 = -hu * 0.68, cellaU1 = hu * 0.18, cellaV = hv * 0.62;

  // Podium: the stone core, a marble top, five steps and cheek walls on the +u front.
  k.slab(-hu, hu, -hv, hv, 0, trav, 0.05);
  k.box((-hu + stairU) / 2, 0, 0, stairU + hu, 2 * hv, PODIUM, trav);
  k.slab(-hu, stairU, -hv, hv, PODIUM, marble, 0.12);
  for (let s = 0; s < 5; s++) {
    const u0 = stairU + ((hu - stairU) * s) / 5, u1 = stairU + ((hu - stairU) * (s + 1)) / 5;
    k.box((u0 + u1) / 2, 0, 0, u1 - u0, hv * 1.56, PODIUM * (1 - (s / 5) * 0.84), marble);
  }
  for (const side of [-1, 1]) k.box((stairU + hu) / 2, side * hv * 0.89, 0, hu - stairU, hv * 0.22, PODIUM, trav);

  // Octastyle colonnade, eight by eleven, on the stylobate.
  const frontU = stairU - COLUMN_R - 0.22, backU = -hu + COLUMN_R + 0.28, flankV = hv - COLUMN_R - 0.22;
  for (let i = 0; i < 8; i++) {
    const v = -flankV + (2 * flankV * i) / 7;
    k.stub(frontU, v, PODIUM, COLUMN_R, CUT, marble);
    k.stub(backU, v, PODIUM, COLUMN_R, CUT, marble);
  }
  for (let i = 1; i < 10; i++) {
    const u = frontU + ((backU - frontU) * i) / 10;
    for (const side of [-1, 1]) k.stub(u, side * flankV, PODIUM, COLUMN_R, CUT, marble);
  }

  // Cella: marble walls with a 4.4 m door on the +u front, a floor of giallo, two interior colonnades.
  const wall = (u0: number, v0: number, u1: number, v1: number) => k.wall(u0, v0, u1, v1, 1.3, CUT, marble, PODIUM);
  wall(cellaU0, -cellaV, cellaU0, cellaV);
  wall(cellaU0, -cellaV, cellaU1, -cellaV);
  wall(cellaU0, cellaV, cellaU1, cellaV);
  wall(cellaU1, -cellaV, cellaU1, -2.2);
  wall(cellaU1, 2.2, cellaU1, cellaV);
  k.slab(cellaU0 + 0.65, cellaU1 - 0.65, -cellaV + 0.65, cellaV - 0.65, PODIUM + 0.1, giallo, 0.04);
  k.slab(cellaU0 + 3, cellaU1 - 3, -cellaV + 3, cellaV - 3, PODIUM + 0.14, marble, 0.04);
  for (let i = 0; i < 5; i++) {
    for (const side of [-1, 1]) k.stub(cellaU0 + 5 + i * 4.2, side * (cellaV - 3.4), PODIUM, 0.55, CUT, marble);
  }

  // The cult image: an archaic Ephesian xoanon (gilded wood, about 4.2 m on a 1.2 m base) at the back of the cella.
  standingStatue(m, {
    at: k.at(cellaU0 + 3.2, 0), y: PLAN_FLOOR + (PODIUM + 0.2) / M, yaw: k.heading(1, 0), heightM: 4.2,
    pose: "draped", attribute: "bow", headgear: "diadem", body: wood, drapery: gilt, accent: gilt,
    pedestalH: 1.2, pedestalStone: marble,
  });
  k.box(cellaU0 + 7.2, 0, PODIUM + 0.2, 1.6, 1.6, 1.0, marble);
  k.box(cellaU0 + 7.2, 0, PODIUM + 1.2, 1.9, 1.9, 0.12, gilt);
  // The bronze pillar bearing the federal law (the Lex Icilia, 456 BC) in the pronaos, and a tripod beside it.
  k.box(frontU - 5, 0, PODIUM, 0.55, 0.55, 2.4, bronze);
  for (const side of [-1, 1]) k.box(frontU - 5, side * 4, PODIUM, 0.5, 0.5, 1.0, bronze);

  const lab = (name: string, u: number, v: number, y: number) => {
    const [x, z] = k.at(u, v);
    return { name, at: [x, y, z] as [number, number, number] };
  };
  return [{ faces: m.faces, labels: [
    lab("Cult statue of Diana, a reconstruction", cellaU0 + 3.2, 0, 2.6),
    lab("Cella (reconstructed), cut 4.5 m above the podium", cellaU0 + 12, 0, 1.8),
    lab("Lex Icilia pillar in the pronaos (reconstructed)", frontU - 5, 0, 1.5),
    lab("Octastyle colonnade (reconstructed)", frontU, 8, 2.4),
  ] }];
}
