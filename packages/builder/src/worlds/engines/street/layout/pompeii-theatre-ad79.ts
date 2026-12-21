// The Large Theatre of Pompeii (VIII.7.20) as drawn from outside: open to the sky, the bowl and drum of
// pompeii-theatre-cavea.ts, the vaulted passages of pompeii-theatre-passages.ts, the stage and the scaenae frons.
// No roof stands over the cavea: the awning (velum) is a separate, scheduled mesh (pompeii-theatre-velarium.ts).
// Sources: Mau 1899 ch. XXI (public domain). The stage roof left no trace (Mau p.146), so none is drawn.
import { prism, retainingPlinth, landmarkBaseY } from "./city-landmark-kit.ts";
import type { CityMap, MapBuilding } from "./city-map-data.ts";
import { drawCavea, drawDrum, drawMastSockets, drawOutsideFlights } from "./pompeii-theatre-cavea.ts";
import { CAVEA, theatreFrame, type TheatreFrame } from "./pompeii-theatre-frame.ts";
import { drawCrypta, drawParodoi, exteriorPlace } from "./pompeii-theatre-passages.ts";
import { arcSteps, boxFrame, pairs, tread, type TheatreCtx } from "./pompeii-theatre-solids.ts";
import { citySolids, type CitySolids } from "../../../shared/layout/index.ts";
import { POMPEII_LM as C } from "./skin-pompeii-landmarks.ts";

/** Height of the scaenae frons above the stage-side floor, units, and the plinth under the whole building. */
export const FRONS_TOP = 5.35;
export const THEATRE_PLINTH = 0.12;
/** Height of the pulpitum floor: about 1.35 m, a little over the three feet Mau gives (p.147). */
export const STAGE_TOP = 0.5625;
/** Highest point: the tops of the awning masts. */
export const THEATRE_REACH = 8.2;

/** The full orchestra floor, the half toward the cavea and the horseshoe toward the stage. */
export function drawOrchestra(c: TheatreCtx): void {
  const r = c.fr.rMax * CAVEA.orchestraF;
  for (const [a, b] of pairs(arcSteps(0, 2 * Math.PI))) tread(c, 0, r, a, b, CAVEA.orchestraY, C.marble, 0.96);
}

/** Pulpitum, scaenae frons and its three doors (Mau p.146: three doors, niches, wooden floor 120 by 24 Oscan feet). */
export function drawStage(c: TheatreCtx): void {
  const { stageLen } = c.fr;
  boxFrame(c, 0, 1.0, stageLen, 1.4, 0, FRONS_TOP - 0.3, C.brick);
  boxFrame(c, 0, 1.0, stageLen, 1.5, FRONS_TOP - 0.3, FRONS_TOP, C.terracotta);
  boxFrame(c, 0, 2.9, stageLen * 0.94, 2.2, 0, STAGE_TOP, C.wood);
  // The three doors of the stage front: the royal door in the middle, a guest door at each side.
  for (const k of [-0.28, 0, 0.28]) {
    const su = k * stageLen, half = k === 0 ? 0.55 : 0.4;
    c.m.face([c.P(su - half, 1.71, STAGE_TOP), c.P(su + half, 1.71, STAGE_TOP), c.P(su + half, 1.71, STAGE_TOP + 2.2), c.P(su - half, 1.71, STAGE_TOP + 2.2)], C.shade, 0.7);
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
  retainingPlinth(m, map, outer, base, C.tuff);
  prism(m, outer, base, base + THEATRE_PLINTH, C.tuff, C.travertine);
  const y0 = base + THEATRE_PLINTH, fr: TheatreFrame = theatreFrame(outer);
  drawTheatreKit({ m, P: exteriorPlace(fr, y0), fr });
  return y0 + THEATRE_REACH;
}

/** The exterior solids of a theatre building, for audits that look at the mesh. */
export function largeTheatreSolids(map: CityMap, b: MapBuilding): CitySolids {
  const m = citySolids();
  drawLargeTheatre(m, map, b);
  return m;
}
