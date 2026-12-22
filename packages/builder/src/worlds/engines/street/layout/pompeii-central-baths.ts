// Central Baths (IX.4.5, urn:p-lod:id:r9-i4-p5): a building site in AD 79. Built from the excavated P-LOD room outlines.
// Sources: P-LOD space.ttl (CC BY 4.0); Mau 1899 ch. XXIX, pp. 208 to 211 (Gutenberg 42715), plan Fig. 94, Fig. 95.
// Attested (Mau): the baths were under construction at the eruption; shops on the Stabian and Nola street frontage; the
// palaestra not yet cleared of the demolished houses; the excavated swimming tank; a low wall round the old impluvium
// with a feed pipe; a stylobate ready on one side; two small rooms at an entrance (ticket office, cloak room); a store
// room with four booths; apodyterium, tepidarium and caldarium with three large windows on the palaestra; hollow floors
// and walls built; basins without marble linings; no furnaces; NO frigidarium (a deep cold basin stood in the dressing
// room); a round laconicum with four niches; a garden court with pillars begun and a sundial foundation.
// Reconstructed: which outline is which Mau room (by position and size), doorways, wall and pit sizes, every item of
// building-site equipment (scaffolds, brick stacks, mortar troughs, timber, column drums, rubble), roofing state.
import type { CitySolids, FloorFixtures, PlaceFrame, Point2 } from "../../../shared/layout/index.ts";
import { landmarkBaseY, lathe, prism, retainingPlinth } from "./city-landmark-kit.ts";
import type { CityMap, MapBuilding } from "./city-map-data.ts";
import { CITY_UNIT as M } from "./city-map-format.ts";
import { CENTRAL_SPACES } from "./pompeii-bath-plod-spaces.ts";
import { drawHalls, type HallJob, type HallSpec } from "./pompeii-bath-halls.ts";
import { bathNotes } from "./pompeii-bath-records.ts";
import { orientedRect, ringCentroid, ringOf, rectPoint, type OrientedRect } from "./pompeii-bath-hall-kit.ts";
import { drawScaffold, drawSiteClutter } from "./pompeii-central-baths-site.ts";
import {
  createWorkBridge, drawHypocaustPilaeGrid, drawNatatioPool, drawPraefurniumCore, newSolids, OPEN_GROUND, type WorkBridge,
} from "./pompeii-work-leisure-kit.ts";
import { noteHeightM } from "./pompeii-theatre-notes.ts";
import { CENTRAL_BATHS } from "./pompeii-venue-schedule.ts";
import { POMPEII_LM as C } from "./skin-pompeii-landmarks.ts";

const bare = (id: string, label: string | undefined, heightM: number, fit?: HallSpec["fit"], floor: string = C.tuffDark): HallSpec => ({
  id, ...(label && { label }), floor, heightM, upper: C.brick, dado: C.brickDark, bare: true, ...(fit && { fit }),
});

type Fit = NonNullable<HallSpec["fit"]>;
const pilae = (lift = 0.62): Fit => (br, m, r) => drawHypocaustPilaeGrid(br, m, r.cx, r.cz, r.yaw, r.longM - 0.6, r.shortM - 0.6, lift);
/** [attested] A basin dug but not yet lined with marble (Mau ch. XXIX). */
const dryBasin = (uFrac: number, wM: number, dM: number): Fit => (br, m, r) => {
  const [x, z] = rectPoint(r, r.longM * uFrac, 0);
  br.box(m, x, z, wM, 0.5, dM, r.yaw, C.tuffDark, 0.02);
  br.box(m, x, z, wM - 0.5, 0.1, dM - 0.5, r.yaw, C.sandDark, 0.46);
};
const both = (...fits: Fit[]): Fit => (br, m, r, ring) => fits.forEach((f) => f(br, m, r, ring));

/** Room ids are P-LOD space ids; their Mau letters are noted. Space 9 is not a frigidarium: Mau says there was none. */
export const CENTRAL_HALLS: readonly HallSpec[] = [
  bare("9", "Apodyterium (Unfinished)", 3.5, both(dryBasin(0.2, 3.2, 2.4), (br, m, r) => br.box(m, ...rectPoint(r, -r.longM * 0.1, r.shortM / 2 - 0.5), r.longM * 0.5, 0.42, 0.44, r.yaw, C.travertine, 0.02) )),
  bare("10", "Tepidarium (Exposed Hypocaust)", 3.5, pilae()),
  bare("11", "Laconicum (Unfinished)", 3.4, pilae(0.55)),
  bare("12", "Caldarium (Exposed Hypocaust)", 3.7, both(pilae(0.68), (br, m, r) => {
    // [attested] A basin at each end, still unlined, and a smaller one mid-wall in place of the labrum (Mau ch. XXIX).
    for (const u of [-1, 1]) { const [x, z] = rectPoint(r, u * (r.longM / 2 - 1.2), 0); br.box(m, x, z, 2.2, 0.72, r.shortM - 1.0, r.yaw, C.brickDark, 0.04); }
  })),
  bare("13", "Praefurnium (Unfinished)", 3.2, (br, m, r) => drawPraefurniumCore(br, m, r.cx, r.cz, r.yaw, Math.min(r.longM - 1, 5.6), Math.min(r.shortM - 1, 3.6), true)),
  bare("8", "Store Room (Mau i, l)", 3.0),
  bare("4", "Shops and Booths (Mau k, m, n, o)", 2.9), bare("5", undefined, 2.9), bare("6", undefined, 2.9), bare("7", undefined, 2.9),
  bare("3", "Entrance Rooms (Mau b, c)", 2.9), bare("1", undefined, 2.9),
  ...["14", "15", "16", "17", "18", "19", "21", "22", "23", "24", "25", "26"].map((id) => bare(id, id === "22" ? "Service Rooms and Water Closet (Mau e)" : undefined, 2.8)),
];

export const CENTRAL_DOORS: HallJob["doors"] = [
  ["2", "8", 2.4], ["8", "9", 2.4], ["9", "10", 2.0], ["10", "12", 2.0], ["10", "11", 1.6], ["11", "12", 1.6],
  ["12", "13", 1.6], ["2", "3", 1.6], ["3", "4", 1.4], ["2", "1", 1.6],
];

const JOB: HallJob = { spaces: CENTRAL_SPACES, halls: CENTRAL_HALLS, doors: CENTRAL_DOORS, thickM: 0.55 };

/** Dry excavation for the swimming tank (Mau h): in the NW part of the palaestra, long side along the wall. */
export const CENTRAL_PIT: { at: Point2; yaw: number; longM: number; shortM: number } = { at: [-70.1, -26.7], yaw: -0.878, longM: 15, shortM: 8.6 };
/** The low mason's wall round the old impluvium, with its feed pipe (Mau ch. XXIX). */
export const CENTRAL_IMPLUVIUM_WALL: Point2 = [-68.0, -18.0];
/** Pillar bases of the short colonnade begun at one end of the garden court (space 20), and the sundial foundation. */
export const CENTRAL_COURT_PILLARS: readonly [Point2, Point2, number] = [[-57.2, -36.0], [-49.5, -26.0], 5];
/** Square foundation of the sundial near the opposite corner of the garden court (Mau ch. XXIX). */
export const CENTRAL_SUNDIAL: Point2 = [-48.6, -24.8];

const rect2 = (ring: readonly Point2[]): OrientedRect => orientedRect(ring);

/** The open yard as it stood: the dug tank, the material and scaffolds, and the pillars begun in the garden court. */
function drawYard(br: WorkBridge, m: CitySolids, labels: FloorFixtures["labels"]): void {
  const pal = ringOf(CENTRAL_SPACES, "2");
  // [attested] The excavation for the swimming tank (Mau h), dry, with the water channel cut toward the closet.
  drawNatatioPool(br, m, CENTRAL_PIT.at[0], CENTRAL_PIT.at[1], CENTRAL_PIT.yaw, CENTRAL_PIT.longM, CENTRAL_PIT.shortM, false);
  drawSiteClutter(br, m, labels, { pit: CENTRAL_PIT, impluvium: CENTRAL_IMPLUVIUM_WALL, palaestra: pal, sundial: CENTRAL_SUNDIAL, suite: ringCentroid(ringOf(CENTRAL_SPACES, "10")) });
  for (const id of ["9", "10", "12"]) drawScaffold(br, m, rect2(ringOf(CENTRAL_SPACES, id)), pal);
  br.colRow(m, CENTRAL_COURT_PILLARS[0], CENTRAL_COURT_PILLARS[1], CENTRAL_COURT_PILLARS[2], 1.3, 0.3, "doric", C.brickDark, C.brickDark, 0.02);
}

export function centralBathsCutaway(map: CityMap, b: MapBuilding): (frame: PlaceFrame) => FloorFixtures[] {
  const outer = b.rings[0] ?? [];
  return (frame) => {
    const m: CitySolids = newSolids(), labels: FloorFixtures["labels"] = [];
    const br = createWorkBridge(frame, map, b);
    br.pave(m, outer, C.sandDark, 0);
    const pal = ringOf(CENTRAL_SPACES, "2"), court = ringOf(CENTRAL_SPACES, "20");
    br.pave(m, pal, C.arenaSand, 0.03, 0.9);
    br.pave(m, court, C.sandDark, 0.03, 0.9);
    labels.push({ name: "Palaestra (Unfinished in AD 79)", at: br.pt([-66.0, -24.0], 1.2) });
    labels.push({ name: "Dry Natatio Pit (Unfinished)", at: br.pt(CENTRAL_PIT.at, 1.1) });
    drawYard(br, m, labels);
    labels.push({ name: "Garden Court (Pillars Begun)", at: br.pt(ringCentroid(court), 1.2) });
    bathNotes(CENTRAL_BATHS).forEach((name, i) => labels.push({ name, at: br.pt([-66.0, -24.0], noteHeightM(i)) }));
    drawHalls(br, m, labels, JOB);
    return [{ faces: m.faces, labels }];
  };
}

/** Exterior: bare brick shells of the surveyed rooms, no plaster, no roof but a few rafters; the palaestra stays open ground. */
export function drawCentralBathsUnfinished(m: CitySolids, map: CityMap, b: MapBuilding): number {
  const outer = b.rings[0] ?? [], base = landmarkBaseY(map, b);
  retainingPlinth(m, map, outer, base, C.tuff);
  prism(m, outer, base, base + 0.12, C.tuff, C.arenaSand);
  const y = base + 0.12;
  const heights: Record<string, number> = { "9": 2.6, "10": 2.6, "11": 2.5, "12": 2.8, "13": 2.4, "8": 2.2 };
  let top = y + 1.2;
  for (const h of CENTRAL_HALLS) {
    const eave = y + (heights[h.id] ?? 2.0);
    prism(m, ringOf(CENTRAL_SPACES, h.id), y, eave, C.brick, C.brickDark);
    top = Math.max(top, eave);
  }
  // A few timber rafters laid across the caldarium, the rest of the suite open to the sky.
  const cald = rect2(ringOf(CENTRAL_SPACES, "12"));
  for (let i = 0; i < 4; i++) {
    const [x, z] = rectPoint(cald, (i - 1.5) * 2.2, 0);
    m.box(x, y + 2.8, z, 0.1, 0.1, cald.shortM / M, C.timber, cald.yaw + Math.PI / 2);
  }
  // Rotunda of the laconicum with its four niches, unroofed.
  const [lx, lz] = ringCentroid(ringOf(CENTRAL_SPACES, "11"));
  lathe(m, lx, lz, [[1.5, y + 2.5], [1.5, y + 2.62]], 14, C.brickDark);
  // The same yard as in the opened building, so the people at work stand by their work.
  drawYard(createWorkBridge(OPEN_GROUND, map, b), m, []);
  return top + 0.3;
}

export type { WorkBridge };
