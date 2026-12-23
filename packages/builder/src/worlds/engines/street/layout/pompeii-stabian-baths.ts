// Stabian Baths (VII.1.8, urn:p-lod:id:r7-i1-p8) interior in AD 79, built from the excavated P-LOD room outlines.
// Sources: P-LOD space.ttl (CC BY 4.0); Mau 1899 ch. XXVII (Gutenberg 42715), plan Fig. 86, Plate V, Fig. 87.
// Attested: three-sided colonnaded palaestra, the bowling strip on the west side with two stone balls and the players'
// room, the swimming tank, men's rooms (anteroom, apodyterium with benches and niches, round domed frigidarium,
// tepidarium with a late basin, caldarium with alveus and labrum support), women's rooms, furnace room, NW cubicles
// not in use in AD 79. Reconstructed: which outline is which room (by position and size), doorway positions,
// vault heights, wall colours beyond Mau's "white with a red base", all fittings other than those Mau names.
import type { CitySolids, FloorFixtures, PlaceFrame, Point2 } from "../../../shared/layout/index.ts";
import type { CityMap, MapBuilding } from "./city-map-data.ts";
import { STABIAN_SPACES } from "./pompeii-bath-plod-spaces.ts";
import { HALL, drawHalls, type HallJob, type HallSpec } from "./pompeii-bath-halls.ts";
import { bathNotes } from "./pompeii-bath-records.ts";
import { ringOf, orientedRect, rectPoint } from "./pompeii-bath-hall-kit.ts";
import {
  FLOOR_FOR, apodyteriumFittings, caldariumFittings, frigidariumFittings, furnaceFittings, openHypocaust, tepidariumFittings,
} from "./pompeii-bath-hall-fixtures.ts";
import { createWorkBridge, drawNatatioPool, newSolids } from "./pompeii-work-leisure-kit.ts";
import { noteHeightM } from "./pompeii-theatre-notes.ts";
import { STABIAN_BATHS } from "./pompeii-venue-schedule.ts";
import { POMPEII_LM as C } from "./skin-pompeii-landmarks.ts";

const w = (id: string, label: string | undefined, kind: keyof typeof FLOOR_FOR, heightM: number, extra: Partial<HallSpec> = {}): HallSpec => ({
  id, ...(label && { label }), floor: FLOOR_FOR[kind]!, heightM, upper: HALL.white, dado: HALL.red, ...extra,
});

const NICHE_ROOM = apodyteriumFittings(true);

/** Every outline of the baths drawn as a roofed room (the court, the colonnade and the swimming tank are drawn apart). */
export const STABIAN_HALLS: readonly HallSpec[] = [
  // Men's baths, Mau I to VIII. Room 2 = apodyterium VI, 4 = frigidarium V, 3 = tepidarium VII, 5 = caldarium VIII.
  w("2", "Apodyterium", "apodyterium", 3.7, { vault: "barrel", fit: NICHE_ROOM }),
  w("4", "Frigidarium", "frigidarium", 3.5, { vault: "dome", fit: (br, m, r, ring) => frigidariumFittings(ring)(br, m, r) }),
  w("3", "Tepidarium", "tepidarium", 3.5, { vault: "barrel", fit: tepidariumFittings({ brazier: false, basin: true }) }),
  w("5", "Caldarium", "caldarium", 3.9, { vault: "barrel", fit: caldariumFittings({ heater: false }) }),
  w("1", "Servants' Waiting Room", "plain", 3.0),
  w("1a", undefined, "plain", 2.9), w("1b", undefined, "plain", 2.9), w("1c", undefined, "plain", 2.9),
  w("2a", "Shop on Via Stabiana", "shop", 3.0), w("2b", undefined, "shop", 3.0), w("2c", undefined, "shop", 3.0),
  // Furnace room IX between the men's and women's baths (8), draught passage and service room (7, 6).
  w("8", "Praefurnium & Hypocaust", "service", 3.4, { fit: furnaceFittings }),
  w("7", undefined, "service", 3.0, { fit: (br, m, r) => openHypocaust(br, m, r) }),
  w("6", undefined, "service", 3.0),
  // Women's baths: 12 anteroom, 11 apodyterium, 10 tepidarium, 9 caldarium with its bronze heater.
  w("12", "Women's Anteroom", "plain", 3.0),
  w("11", "Women's Apodyterium", "womens", 3.4, { vault: "barrel", fit: NICHE_ROOM }),
  w("10", "Women's Tepidarium", "tepidarium", 3.3, { vault: "barrel", fit: tepidariumFittings({ brazier: false, basin: false }) }),
  w("9", "Women's Caldarium", "caldarium", 3.5, { vault: "barrel", fit: caldariumFittings({ heater: true }) }),
  // North-west cubicles for private baths, not heated and not in use in AD 79 (Mau ch. XXVII).
  ...["n1", "n2", "n3", "n4", "n5", "j", "k", "l", "lprime", "m", "mprime", "o", "oprime", "p", "pprime", "q", "r", "s", "t", "u"]
    .map((id) => w(id, id === "n5" ? "Private Bath Cubicles (not in use in AD 79)" : undefined, "plain", 2.8, id.startsWith("n") ? { dado: HALL.stone, fit: hipBath } : { dado: HALL.stone })),
  // West wing round the swimming tank: halls E (south, e and f) and G (north, g), players' room K (h), side room (h3).
  w("f", "Swimming-Tank Hall E", "plain", 3.1, { fit: wallBench }), w("e", undefined, "plain", 3.1, { fit: wallBench }),
  w("g", "Swimming-Tank Hall G", "plain", 3.1, { fit: wallBench }),
  w("h", "Players' Room (Mau K)", "plain", 2.9), w("h3", undefined, "plain", 2.9),
  w("a", "Main Entrance (Mau A)", "apodyterium", 3.2),
];

function hipBath(br: Parameters<NonNullable<HallSpec["fit"]>>[0], m: CitySolids, r: ReturnType<typeof orientedRect>): void {
  // [reconstructed] A masonry hip bath (Mau: "small rooms intended for private baths", not heated).
  br.box(m, r.cx, r.cz, Math.min(1.5, r.longM - 0.5), 0.55, Math.min(0.9, r.shortM - 0.4), r.yaw, C.plaster, 0.03);
  br.box(m, r.cx, r.cz, Math.min(1.1, r.longM - 0.9), 0.06, Math.min(0.55, r.shortM - 0.8), r.yaw, C.water, 0.54);
}

function wallBench(br: Parameters<NonNullable<HallSpec["fit"]>>[0], m: CitySolids, r: ReturnType<typeof orientedRect>): void {
  const [x, z] = rectPoint(r, 0, r.shortM / 2 - 0.45);
  br.box(m, x, z, Math.max(1.2, r.longM - 1.0), 0.42, 0.44, r.yaw, C.travertine, 0.02);
}

export const STABIAN_DOORS: HallJob["doors"] = [
  ["1", "2"], ["2", "3"], ["3", "5"], ["4", "3"], ["8", "5", 1.4], ["7", "5", 1.2],
  ["11", "10"], ["10", "9"], ["9", "7", 1.2], ["8", "7", 1.4],
  ["f", "e"], ["g", "h"], ["b", "1"], ["b", "a"],
];

/** [reconstructed] Doorways placed by hand: the short passage from the anteroom into the frigidarium that the outline of
 *  room 4 shows, the street door of the main entrance, and the women's own door from the side street (Mau ch. XXVII:
 *  two entrances from the side streets by corridors). */
export const STABIAN_OPENINGS: NonNullable<HallJob["openings"]> = [
  ["1", "4", -30.97, 47.97, 0.95], ["a", undefined, -32.1, 55.05, 2.0], ["12", undefined, -36.4, 31.27, 1.5], ["12", "11", -39.55, 34.0, 1.3],
];

export const STABIAN_JOB: HallJob = { spaces: STABIAN_SPACES, halls: STABIAN_HALLS, doors: STABIAN_DOORS, openings: STABIAN_OPENINGS };

/** Colonnade runs of the three portico sides (Mau: colonnade on three sides, the west side is the bowling strip). */
export const STABIAN_PORTICO_RUNS: readonly [Point2, Point2, number][] = [
  [[-39.8, 39.4], [-32.9, 50.6], 12],
  [[-41.2, 56.1], [-32.9, 50.8], 9],
  [[-43.5, 41.3], [-39.9, 39.2], 5],
];

/** [attested] The bowling strip: smooth pavement with a raised margin on the west side of the court (Mau ch. XXVII). */
export const STABIAN_BOWLING_STRIP: readonly Point2[] = [[-45.6, 44.7], [-41.8, 55.2], [-40.6, 54.8], [-44.4, 44.3]];

export function stabianBathCutaway(map: CityMap, b: MapBuilding): (frame: PlaceFrame) => FloorFixtures[] {
  const outer = b.rings[0] ?? [];
  return (frame) => {
    const m: CitySolids = newSolids(), labels: FloorFixtures["labels"] = [];
    const br = createWorkBridge(frame, map, b);
    br.pave(m, outer, C.travertine, 0);
    // [attested] Sandy palaestra (space c), colonnade on three sides, swimming tank (d) at the middle of the west side.
    br.pave(m, ringOf(STABIAN_SPACES, "c"), C.arenaSand, 0.05, 0.98);
    for (const [a, c, count] of STABIAN_PORTICO_RUNS) br.colRow(m, a, c, count, 3.2, 0.28, "doric", C.limestone, C.marbleShade, 0.02);
    br.pave(m, STABIAN_BOWLING_STRIP, C.limestone, 0.08, 0.92);
    for (const [a, c] of [[STABIAN_BOWLING_STRIP[0]!, STABIAN_BOWLING_STRIP[1]!], [STABIAN_BOWLING_STRIP[3]!, STABIAN_BOWLING_STRIP[2]!]] as const) {
      br.wallRun(m, a, c, 0.2, 0.22, C.travertine, 0.02);
    }
    for (const t of [0.22, 0.31]) {
      // [attested] Two heavy stone balls found on the strip, used in a game like ninepins (Mau ch. XXVII).
      const [x, z]: Point2 = [-45.2 + (-41.4 + 45.2) * t, 44.5 + (55 - 44.5) * t];
      br.lathe(m, x, z, [[0.0, 0.1], [0.13, 0.2], [0.14, 0.27], [0.13, 0.34], [0.0, 0.44]], 10, C.basalt);
    }
    labels.push({ name: "Bowling Course", at: br.pt([-43.2, 50], 1.2) });
    const nat = orientedRect(ringOf(STABIAN_SPACES, "d"));
    drawNatatioPool(br, m, nat.cx, nat.cz, nat.yaw, nat.longM - 1.0, nat.shortM - 1.0, true);
    labels.push({ name: "Natatio", at: br.pt([nat.cx, nat.cz], 1.2) });
    labels.push({ name: "Palaestra", at: br.pt([-38.8, 47.4], 1.2) });
    bathNotes(STABIAN_BATHS).forEach((name, i) => labels.push({ name, at: br.pt([-38.8, 47.4], noteHeightM(i)) }));
    drawHalls(br, m, labels, STABIAN_JOB);
    return [{ faces: m.faces, labels }];
  };
}
