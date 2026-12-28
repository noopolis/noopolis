// Forum Baths (VII.5.2, urn:p-lod:id:r7-i5-p2) interior in AD 79, built from the excavated P-LOD room outlines.
// Sources: P-LOD space.ttl (CC BY 4.0); Mau 1899 ch. XXVIII (Gutenberg 42715), plan Fig. 91, Figs. 92 and 93.
// Attested: the court with a colonnade on three sides that Mau says was a garden and not a palaestra, the men's
// apodyterium with benches and no niches, the round domed frigidarium, the tepidarium with Vaccula's bronze brazier and
// Atlantes between niches, the caldarium with alveus and labrum in the schola, the long narrow furnace room with three
// cylindrical tanks, the women's apodyterium with its cold basin, tepidarium and caldarium. Reconstructed: which
// outline is which room, the doorway positions, vault heights, the garden planting.
import type { CitySolids, FloorFixtures, PlaceFrame, Point2 } from "../../../shared/layout/index.ts";
import type { CityMap, MapBuilding } from "./city-map-data.ts";
import { FORUM_SPACES } from "./pompeii-bath-plod-spaces.ts";
import { HALL, drawHalls, type HallJob, type HallSpec } from "./pompeii-bath-halls.ts";
import { bathNotes } from "./pompeii-bath-records.ts";
import { orientedRect, ringCentroid, ringOf, rectPoint } from "./pompeii-bath-hall-kit.ts";
import {
  FLOOR_FOR, apodyteriumFittings, caldariumFittings, coldBasinFittings, frigidariumFittings, tepidariumFittings,
} from "./pompeii-bath-hall-fixtures.ts";
import { createWorkBridge, newSolids } from "./pompeii-work-leisure-kit.ts";
import { noteHeightM } from "./pompeii-theatre-notes.ts";
import { FORUM_BATHS } from "./pompeii-venue-schedule.ts";
import { POMPEII_LM as C } from "./skin-pompeii-landmarks.ts";

const w = (id: string, label: string | undefined, kind: keyof typeof FLOOR_FOR, heightM: number, extra: Partial<HallSpec> = {}): HallSpec => ({
  id, ...(label && { label }), floor: FLOOR_FOR[kind]!, heightM, upper: HALL.white, dado: HALL.red, ...extra,
});

/** [attested] Three cylindrical tanks in a row, for hot, lukewarm and cold water (Mau ch. XXVII, XXVIII). */
const tankRow: HallSpec["fit"] = (br, m, r) => {
  for (let i = 0; i < 3; i++) {
    const [x, z] = rectPoint(r, (i - 1) * Math.min(3.2, r.longM * 0.26), 0);
    br.lathe(m, x, z, [[0.34, 0.02], [0.36, 0.5], [0.34, 1.7], [0.26, 1.85], [0, 1.9]], 12, C.bronze);
    br.box(m, x, z, 0.6, 0.5, 0.5, r.yaw, "#382820", 0.02);
  }
};

export const FORUM_HALLS: readonly HallSpec[] = [
  // Men's baths, Mau I to IV: buppercase apodyterium (I), cuppercase frigidarium (II), duppercase tepidarium (III), euppercase caldarium (IV).
  w("buppercase", "Apodyterium", "apodyterium", 3.7, { vault: "barrel", fit: apodyteriumFittings(false) }),
  w("cuppercase", "Frigidarium", "frigidarium", 3.5, { vault: "dome", fit: (br, m, r, ring) => frigidariumFittings(ring)(br, m, r) }),
  w("duppercase", "Tepidarium", "tepidarium", 3.5, { vault: "barrel", fit: tepidariumFittings({ brazier: true, basin: false }) }),
  w("euppercase", "Caldarium", "caldarium", 3.9, { vault: "barrel", upper: HALL.yellow, dado: C.marbleShade, fit: caldariumFittings({ heater: false }) }),
  w("fuppercase", "Corridor from the Court (Mau a)", "plain", 3.0),
  w("luppercase", "Praefurnium & Hypocaust", "service", 3.2, { fit: tankRow }),
  w("auppercase", "Street Entrance (Mau A')", "plain", 3.0),
  // Women's baths, Mau 1 to 4: h apodyterium with the cold basin, g tepidarium, f caldarium, l waiting room.
  w("h", "Women's Apodyterium", "womens", 3.4, { vault: "barrel", fit: (br, m, r, ring, doors) => { apodyteriumFittings(false, true)(br, m, r, ring, doors); coldBasinFittings(br, m, r); } }),
  w("g", "Women's Tepidarium", "tepidarium", 3.3, { vault: "barrel", fit: tepidariumFittings({ brazier: false, basin: false }) }),
  w("f", "Women's Caldarium", "caldarium", 3.5, { vault: "barrel", fit: caldariumFittings({ heater: false }) }),
  w("l", "Waiting Room for Attendants", "plain", 2.9),
  ...["a", "b", "d", "e", "j"].map((id) => w(id, id === "d" ? "Furnace Court Rooms" : undefined, "service", 3.0, { dado: HALL.stone })),
];

export const FORUM_DOORS: HallJob["doors"] = [
  ["buppercase", "cuppercase"], ["buppercase", "duppercase"], ["duppercase", "euppercase"],
  ["luppercase", "buppercase", 1.2], ["h", "g"], ["auppercase", "luppercase", 1.4], ["guppercase", "fuppercase"], ["guppercase", "auppercase"],
];

/** [reconstructed] Doorways placed by hand: the corridor from the street north of the baths into the men's apodyterium, the
 *  street door of the court, the women's waiting room with its street door (Mau ch. XXVIII, room 5), and the passage
 *  between the women's tepidarium and caldarium that the outlines show. */
export const FORUM_OPENINGS: NonNullable<HallJob["openings"]> = [
  ["buppercase", undefined, -157.1, 21.52, 1.5], ["auppercase", undefined, -160.2, 39.3, 1.4],
  ["l", "h", -169.4, 26.43, 1.2], ["l", undefined, -171.2, 25.7, 0.95], ["g", "f", -166.65, 28.12, 1.1],
];

export const FORUM_JOB: HallJob = { spaces: FORUM_SPACES, halls: FORUM_HALLS, doors: FORUM_DOORS, openings: FORUM_OPENINGS };

/** Court edges that carry the colonnade (Mau: north and west sides slender columns, east side pillars with arches). */
export const COURT_COLUMN_SIDES: readonly [Point2, Point2, number][] = [
  [[-153.4, 29.1], [-151.3, 34.4], 5], [[-151.9, 34.9], [-158.4, 38.6], 6], [[-159.0, 38.0], [-162.0, 32.4], 4],
];

export function forumBathCutaway(map: CityMap, b: MapBuilding): (frame: PlaceFrame) => FloorFixtures[] {
  const outer = b.rings[0] ?? [];
  return (frame) => {
    const m: CitySolids = newSolids(), labels: FloorFixtures["labels"] = [];
    const br = createWorkBridge(frame, map, b);
    br.pave(m, outer, C.travertine, 0);
    // [attested] The court: Mau ch. XXVIII says it was a garden, not a palaestra, with a colonnade on three sides.
    const court = ringOf(FORUM_SPACES, "guppercase"), [gx, gz] = ringCentroid(court);
    br.pave(m, court, C.limestone, 0.05, 0.96);
    br.pave(m, court.map(([x, z]): Point2 => [gx + (x - gx) * 0.6, gz + (z - gz) * 0.6]), C.garden, 0.11, 0.95);
    for (const [a, c, count] of COURT_COLUMN_SIDES) br.colRow(m, a, c, count, 3.1, 0.24, "doric", C.limestone, C.marbleShade, 0.02);
    // [reconstructed] A stone bench along the wall side of the court (Mau mentions benches on the north side).
    const rect = orientedRect(court), [bx, bz] = rectPoint(rect, 0, -(rect.shortM / 2 - 0.2));
    br.box(m, bx, bz, rect.longM * 0.5, 0.42, 0.44, rect.yaw, C.travertine, 0.05);
    labels.push({ name: "Colonnaded Garden Court", at: br.pt([gx, gz], 1.2) });
    bathNotes(FORUM_BATHS).forEach((name, i) => labels.push({ name, at: br.pt([gx, gz], noteHeightM(i)) }));
    drawHalls(br, m, labels, FORUM_JOB);
    return [{ faces: m.faces, labels }];
  };
}
