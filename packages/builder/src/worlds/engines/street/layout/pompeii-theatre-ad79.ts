// The Large Theatre of Pompeii (VIII.7.20) as drawn from outside: open to the sky, the bowl and drum of
// pompeii-theatre-cavea.ts, the vaulted passages of pompeii-theatre-passages.ts, the stage, articulated scaenae frons
// and enclosed postscaenium backstage corridor. No roof stands over the cavea: the velarium is a separate mesh.
// Sources: Mau 1899 ch. XXI (public domain). The stage roof left no trace (Mau p.146), so none is drawn.
import { withBuildingFinishes } from "./ancient-finishes.ts";
import { prism, retainingPlinth, landmarkBaseY } from "./city-landmark-kit.ts";
import type { CityMap, MapBuilding } from "./city-map-data.ts";
import { drawCavea, drawDrum, drawMastSockets, drawOutsideFlights } from "./pompeii-theatre-cavea.ts";
import { CAVEA, CHAIR_H, orchestraChairs, theatreFrame, type TheatreFrame } from "./pompeii-theatre-frame.ts";
import { THEATRE_MAT as M } from "./pompeii-theatre-materials.ts";
import { drawCrypta, drawParodoi, exteriorPlace, PERIMETER_WALL_T, VERSURA_V } from "./pompeii-theatre-passages.ts";
import { arcSteps, boxFrame, frameWall, pairs, tread, type TheatreCtx } from "./pompeii-theatre-solids.ts";
import { citySolids, type CitySolids } from "../../../shared/layout/index.ts";

/** Height of the scaenae frons above the stage-side floor, units, and the plinth under the whole building. */
export const FRONS_TOP = 5.35;
export const THEATRE_PLINTH = 0.12;
/** Height of the pulpitum floor: about 1.35 m, a little over the three feet Mau gives (p.147). */
export const STAGE_TOP = 0.5625;
/** Highest point: the tops of the awning masts. */
export const THEATRE_REACH = 8.2;

/** The full orchestra floor, the half toward the cavea and the horseshoe toward the stage, with the decurions' chairs. */
export function drawOrchestra(c: TheatreCtx): void {
  const r = c.fr.rMax * CAVEA.orchestraF;
  for (const [a, b] of pairs(arcSteps(0, 2 * Math.PI))) tread(c, 0, r, a, b, CAVEA.orchestraY, M.marble, 0.96);
  for (const chair of orchestraChairs(c.fr)) boxFrame(c, chair.su, chair.sv, 0.18, 0.18, CAVEA.orchestraY, CAVEA.orchestraY + CHAIR_H, M.timber);
}

/**
 * Pulpitum, articulated scaenae frons with real recessed doorways (valva regia + hospitalia), enclosed postscaenium
 * backstage corridor with rear perimeter wall, and side wing returns meeting the versurae (Mau pp.145-147).
 */
export function drawStage(c: TheatreCtx): void {
  const { stageLen } = c.fr;
  const uHalf = stageLen / 2, fronsV0 = 1.05, fronsV1 = 1.85, fronsBody = FRONS_TOP - 0.3;
  const rearV0 = 0.05, rearV1 = 0.35, postTop = 3.6, wingTop = 3.9;
  const doorTop = STAGE_TOP + 2.25;
  const doors = [-0.28, 0, 0.28].map((k) => ({ su: k * stageLen, half: k === 0 ? 0.55 : 0.4 }));

  // Scaenae frons: solid latericium brick piers between the three real recessed doorways, lintels and terracotta coping.
  let uCursor = -uHalf;
  for (const d of doors) {
    const d0 = d.su - d.half, d1 = d.su + d.half;
    frameWall(c, uCursor, d0, fronsV0, fronsV1, 0, fronsBody, M.brick, M.limestone);
    // Plinth and stone threshold beneath each doorway opening, plus lintel with soffit above it.
    frameWall(c, d0, d1, fronsV0, fronsV1, 0, STAGE_TOP, M.brickDark, M.limestone);
    frameWall(c, d0, d1, fronsV0, fronsV1, doorTop, fronsBody, M.brick, M.limestone, { capBottom: true });
    // Deep recessed timber door leaf set toward the backstage face so the opening reads with full jamb/lintel depth.
    frameWall(c, d0 + 0.04, d1 - 0.04, fronsV0 + 0.04, fronsV0 + 0.16, STAGE_TOP, doorTop - 0.02, M.timberDark, M.timberDark);
    // Projecting marble aedicula pilasters and coloured marble pediment cornice flanking each stage door.
    for (const s of [-1, 1] as const) {
      const pu = d.su + s * (d.half + 0.14);
      frameWall(c, pu - 0.1, pu + 0.1, fronsV1, fronsV1 + 0.16, STAGE_TOP, doorTop + 0.35, M.marble, M.marble);
    }
    frameWall(c, d0 - 0.24, d1 + 0.24, fronsV1, fronsV1 + 0.2, doorTop + 0.35, doorTop + 0.52, M.colouredMarble, M.marble, { capBottom: true });
    uCursor = d1;
  }
  frameWall(c, uCursor, uHalf, fronsV0, fronsV1, 0, fronsBody, M.brick, M.limestone);
  frameWall(c, -uHalf - 0.08, uHalf + 0.08, fronsV0 - 0.08, fronsV1 + 0.1, fronsBody, FRONS_TOP, M.terracotta, M.terracotta, { capBottom: true });

  // Enclosed postscaenium (backstage corridor) behind the scaenae frons: cocciopesto floor, rear wall with doors, roof.
  c.m.face([c.P(-uHalf, rearV1, 0.04), c.P(uHalf, rearV1, 0.04), c.P(uHalf, fronsV0, 0.04), c.P(-uHalf, fronsV0, 0.04)], M.cocciopesto, 0.88);
  let rCursor = -uHalf;
  for (const d of doors) {
    const d0 = d.su - 0.36, d1 = d.su + 0.36, rDoorTop = 1.6;
    frameWall(c, rCursor, d0, rearV0, rearV1, 0, postTop, M.incertum, M.limestone);
    frameWall(c, d0, d1, rearV0, rearV1, rDoorTop, postTop, M.incertum, M.limestone, { capBottom: true });
    frameWall(c, d0 + 0.04, d1 - 0.04, rearV1 - 0.1, rearV1, 0.04, rDoorTop - 0.02, M.timberDark, M.timberDark);
    rCursor = d1;
  }
  frameWall(c, rCursor, uHalf, rearV0, rearV1, 0, postTop, M.incertum, M.limestone);
  // Postscaenium side returns (closed ends) and roof cap over the corridor.
  for (const side of [-1, 1] as const) {
    const s0 = side < 0 ? -uHalf : uHalf - PERIMETER_WALL_T;
    const s1 = side < 0 ? -uHalf + PERIMETER_WALL_T : uHalf;
    frameWall(c, s0, s1, rearV1, fronsV0, 0, postTop, M.incertum, M.limestone);
    // Stage flank wing return walls extending forward from the scaenae frons to meet the versurae cleanly.
    frameWall(c, s0, s1, fronsV1, VERSURA_V + PERIMETER_WALL_T, 0, wingTop, M.greyTuff, M.limestone);
  }
  frameWall(c, -uHalf - 0.06, uHalf + 0.06, rearV0 - 0.04, fronsV0, postTop, postTop + 0.16, M.terracotta, M.terracotta, { capBottom: true });

  // Pulpitum wooden stage deck flush with the scaenae frons (sv = 1.85..3.93) and brick hyposcaenium front wall.
  const pulpHalf = uHalf - PERIMETER_WALL_T;
  frameWall(c, -pulpHalf, pulpHalf, fronsV1, 3.93, 0, STAGE_TOP, M.timberDark, M.timber);
  frameWall(c, -pulpHalf, pulpHalf, 3.93, 4.05, 0, STAGE_TOP, M.brick, M.marble);
  for (let n = -3; n <= 3; n++) {
    const nu = n * (pulpHalf * 0.28);
    frameWall(c, nu - 0.34, nu + 0.34, 4.05, 4.11, 0.06, STAGE_TOP - 0.08, M.brickDark, M.limestone);
  }
}

/** The bowl, passages and drum: what the exterior and the cutaway interior share. */
export function drawTheatreBowl(c: TheatreCtx): void {
  drawOrchestra(c);
  drawCavea(c);
  drawCrypta(c);
  drawParodoi(c);
  drawDrum(c);
  drawOutsideFlights(c);
  drawMastSockets(c);
}

/** Everything of the Large Theatre except its plinth, into any solids and place mapper. */
export function drawTheatreKit(c: TheatreCtx): void {
  drawTheatreBowl(c);
  drawStage(c);
}

/** Large Theatre exterior (VIII.7.20): bowl, passages, drum and stage on the baked footprint, open to the sky. */
export function drawLargeTheatre(m: CitySolids, map: CityMap, b: MapBuilding): number {
  const outer = b.rings[0] ?? [], base = landmarkBaseY(map, b);
  return withBuildingFinishes(m, map.city, b, () => {
    retainingPlinth(m, map, outer, base, M.greyTuff);
    prism(m, outer, base, base + THEATRE_PLINTH, M.greyTuff, M.limestone);
    const y0 = base + THEATRE_PLINTH, fr: TheatreFrame = theatreFrame(outer);
    drawTheatreKit({ m, P: exteriorPlace(fr, y0), fr });
    return y0 + THEATRE_REACH;
  });
}

/** The exterior solids of a theatre building, for audits that look at the mesh. */
export function largeTheatreSolids(map: CityMap, b: MapBuilding): CitySolids {
  const m = citySolids();
  drawLargeTheatre(m, map, b);
  return m;
}
