// Caelian, Lateran and Porta Capena (Regiones I and II) AD 320 streets, squares and gardens: Lanciani Forma Urbis
// Romae Tavole 36, 37 and 42 (Public Domain) read together with OSM street lines (ODbL, coordinates only). Only
// anciently attested names are given (Clivus Scauri, Vicus Drusianus, Via Caelimontana, Via Appia, Via Latina,
// Via Tusculana); connecting lanes stay unnamed. Every row carries `caelian` so the hide switch leaves it out.
import type { CityProjection } from "@noopolis/model";
import type { CoverKind, WayKind } from "../src/worlds/engines/street/layout/city-map-format.ts";
import type { P } from "./city-map-geometry.ts";
import { rectRing } from "./city-map-bake-rome-monuments.ts";

interface RawCover { kind: CoverKind; name?: string; rings: P[][]; caelian?: true }
interface RawWay { kind: WayKind; flags?: number; name?: string; widthM?: number; fabric?: "insula" | "domus"; caelian?: true; points: P[] }

/** Caelian gardens, wooded horti and the Lateran square. */
export function buildCaelianCovers(proj: CityProjection): RawCover[] {
  const sq = (lat: number, lon: number, w: number, d: number, deg: number, kind: CoverKind, name?: string): RawCover => {
    const [x, z] = proj.project(lat, lon);
    return { kind, ...(name && { name }), rings: [rectRing(x, z, w, d, deg)], caelian: true };
  };
  return [
    // Lateran forecourt north of the basilica (Lanciani Tav. 37 "Campus Lateranensis"): open paved ground.
    sq(41.8875, 12.5047, 70, 44, -12, "square", "Campus Lateranensis"),
    // Wooded horti of the eastern Caelian (Domus Valeriorum and Lateran gardens, Tav. 36).
    sq(41.8872, 12.5003, 120, 70, 8, "trees"),
    sq(41.8843, 12.5028, 100, 60, -18, "trees"),
    // Horti Asiniani and the Via Appia gardens inside the Aurelian Wall (Tav. 42).
    sq(41.8784, 12.5005, 130, 80, 58, "garden", "Horti Asiniani"),
    sq(41.8805, 12.5018, 90, 70, 40, "trees"),
    // The Marrana valley meadow behind Porta Metronia.
    sq(41.8828, 12.5042, 120, 55, -20, "grass"),
    // Gardens of the Case Romane and the Clivus Scauri slope.
    sq(41.8860, 12.4925, 60, 30, 8, "garden"),
  ];
}

/** Regiones I and II street graph joined to the base city's Clivus Scauri, Via Appia and Lateran nodes. */
export function buildCaelianWays(
  proj: CityProjection,
  anchors: { scauri: P; lateranE: P; aventineAppiaS: P },
): RawWay[] {
  const p = (lat: number, lon: number): P => proj.project(lat, lon);
  const way = (kind: WayKind, name: string | undefined, widthM: number, points: P[], extra: Partial<RawWay> = {}): RawWay =>
    ({ kind, ...(name && { name }), widthM, points, caelian: true, ...extra });
  const domus = { fabric: "domus" } as const;
  const insula = { fabric: "insula" } as const;
  return [
    // Clivus Scauri east of the Case Romane, under the Arcus Dolabellae to the Via della Navicella line.
    way("street", "Clivus Scauri", 6, [anchors.scauri, p(41.8862, 12.4923), p(41.88595, 12.4938), p(41.88561, 12.49518), p(41.88535, 12.49585)], domus),
    // Vicus Drusianus: Porta Metronia up the Navicella slope, round the south and west of the Macellum, to the Arcus Dolabellae.
    way("street", "Vicus Drusianus", 7, [p(41.88232, 12.49864), p(41.88262, 12.49771), p(41.88375, 12.49745), p(41.88395, 12.4958), p(41.88535, 12.49585)], domus),
    // Via Caelimontana: the ridge road east from the base Lateran node past San Clemente to the Lateran and Porta Asinaria.
    way("main", "Via Caelimontana", 8.5, [
      anchors.lateranE, p(41.88821, 12.5004), p(41.88725, 12.50344), p(41.88722, 12.50421), p(41.88738, 12.50636),
      p(41.88690, 12.5075), p(41.8860, 12.5083), p(41.88568, 12.50869),
    ], domus),
    // Ridge road from the Arcus Dolabellae east past the Domus Symmachorum and the Macellum to the Lateran.
    way("street", undefined, 7, [p(41.88535, 12.49585), p(41.88555, 12.49700), p(41.88611, 12.49797), p(41.88628, 12.49915), p(41.88728, 12.50298)], domus),
    // Via dei Laterani: Via della Navicella to the Lateran south front (Tav. 37).
    way("street", undefined, 6.5, [p(41.8848, 12.5), p(41.88489, 12.50302), p(41.8850, 12.5050), p(41.88515, 12.5060)], domus),
    // Cross lane from the Via dei Laterani up to the Via Caelimontana west of the Campus Lateranensis.
    way("street", undefined, 6, [p(41.88489, 12.50302), p(41.88725, 12.50344)], domus),
    // Via Tusculana: out of Porta Asinaria to the district edge (Tav. 37).
    way("main", "Via Tusculana", 8, [p(41.88568, 12.50869), p(41.8850, 12.5105), p(41.8840, 12.5125), p(41.8834, 12.5134)]),
    // Via Appia: its true line from the Aventine's last node past the Scipios and the Arch of Drusus to Porta Appia.
    way("main", "Via Appia", 10, [
      anchors.aventineAppiaS, p(41.8756, 12.4990), p(41.87626, 12.49933), p(41.8747, 12.5005), p(41.87378, 12.50145), p(41.87348, 12.50153), p(41.8723, 12.5019),
    ], domus),
    // Via Latina: from the Appia near the Scipios to Porta Latina and out (Tav. 42).
    way("main", "Via Latina", 8, [p(41.87626, 12.49933), p(41.8764, 12.5012), p(41.87652, 12.50249), p(41.8762, 12.5040), p(41.8753, 12.5056), p(41.8738, 12.5085)]),
    // Wall road just inside the Aurelian Wall from Porta Metronia to the Lateran (Tav. 36, 37 "Via delle Mura"), 4 to 6 m clear of the wall.
    way("street", undefined, 6, [p(41.88232, 12.49864), p(41.88269, 12.49925), p(41.88338, 12.50116), p(41.88336, 12.50307), p(41.88418, 12.50446), p(41.88466, 12.50602), p(41.88515, 12.50599)]),
    // Lanes of the eastern Caelian.
    way("street", undefined, 6.5, [p(41.88628, 12.49915), p(41.8856, 12.5003), p(41.8848, 12.5)], insula),
    way("street", undefined, 6.5, [p(41.8884, 12.4975), p(41.88875, 12.4990)], domus),
    // Appia and Latina cross-lane through the Horti Asiniani.
    way("street", undefined, 6, [p(41.8756, 12.4990), p(41.8780, 12.5010)]),
  ];
}
