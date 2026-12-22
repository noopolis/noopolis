// AD 320 Esquiline Part B (Esquiline plateau and Sessorium, Regiones III and V) sites, one row per built landmark,
// shared by the bake (city-map-bake-rome-esquiline-b-monuments.ts) and the registry check (rome-esquiline-b.test.ts).
// Positions are WGS 84: OpenStreetMap outlines (ODbL 1.0, coordinates only) and similarity fits of the Public Domain
// Lanciani Forma Urbis Romae Tavole 23, 24, 30, 31 and 32; sizes and honest status labels are in plans-esquiline-b.json.
import type { BuildingStatus, BuildingUse, RoofShape } from "../src/worlds/engines/street/layout/city-map-format.ts";

export interface EsquilineBSite {
  /** The id of its areas.geo.json landmark row and city.json builder (rome/<id>). */
  id: string;
  /** The mapped building name (also its area's name). */
  name: string;
  lat: number;
  lon: number;
  /** Footprint metres along the rotated width axis and across it. */
  w: number;
  d: number;
  /** Rotation of the width axis in scene space (clockwise on the map, 0 = east). */
  deg: number;
  use: BuildingUse;
  roof: RoofShape;
  heightM: number;
  status: BuildingStatus;
  /** An elliptical plan of w by d metres instead of a rectangle (Amphitheatrum Castrense). */
  oval?: true;
  /** A courtyard plan: the wing depth (m). */
  court?: number;
  /** A plan of its own: metres along the width axis and across it, from the centre. */
  plan?: Plan;
}

type Plan = readonly (readonly [along: number, across: number])[];
const arc = (cu: number, cv: number, r: number, fromDeg: number, toDeg: number, steps: number): [number, number][] =>
  Array.from({ length: steps + 1 }, (_, i): [number, number] => {
    const a = ((fromDeg + ((toDeg - fromDeg) * i) / steps) * Math.PI) / 180;
    return [cu + r * Math.cos(a), cv + r * Math.sin(a)];
  });
const corner = (deg: number): [number, number] => [14 * Math.cos((deg * Math.PI) / 180), 14 * Math.sin((deg * Math.PI) / 180)];
const apse = (deg: number, r: number): [number, number][] =>
  arc(13.3 * Math.cos((deg * Math.PI) / 180), 13.3 * Math.sin((deg * Math.PI) / 180), r, deg - 80, deg + 80, 6);

/** The Horti Liciniani hall (Tav. 24, OSM relation 13471829): a decagon 28 m across its corners, the entrance porch on the
 *  south-east side, projecting apses on five sides and the great exedrae over the two pairs of sides on its long axis. */
const MINERVA_MEDICA_PLAN: Plan = [
  corner(36), ...apse(54, 3.3), corner(72), [4.33, 16.9], [-4.33, 16.9], corner(108), ...apse(126, 3.3), corner(144),
  ...arc(-15.6, 0, 10.2, 100, 260, 10), corner(216), ...apse(234, 3.3), corner(252), ...apse(270, 3.6), corner(288),
  ...apse(306, 3.3), corner(324), ...arc(15.6, 0, 10.2, -80, 80, 10),
];

/** Part B landmarks, appended after everything Part A laid. */
export const ESQUILINE_B_SITES: readonly EsquilineBSite[] = [
  { id: "minerva-medica", name: "Nymphaeum Hortorum Licinianorum", lat: 41.893908, lon: 12.511863, w: 51.6, d: 33.8, deg: -48, use: "civic", roof: "dome", heightM: 32, status: "excavated", plan: MINERVA_MEDICA_PLAN },
  { id: "porta-praenestina", name: "Porta Praenestina", lat: 41.89144, lon: 12.51519, w: 32, d: 7, deg: -69, use: "civic", roof: "flat", heightM: 24, status: "excavated" },
  { id: "porta-tiburtina", name: "Porta Tiburtina", lat: 41.89746, lon: 12.51031, w: 18, d: 9, deg: -49, use: "civic", roof: "flat", heightM: 11, status: "reconstructed" },
  { id: "arch-gallienus", name: "Arch of Gallienus", lat: 41.895778, lon: 12.501358, w: 22, d: 4.7, deg: 88, use: "civic", roof: "flat", heightM: 12, status: "excavated" },
  { id: "macellum-liviae", name: "Macellum Liviae", lat: 41.897035, lon: 12.502123, w: 84.6, d: 23.3, deg: -60.2, use: "shop", roof: "flat", heightM: 7.5, status: "excavated" },
  { id: "nymphaeum-alexandri", name: "Nymphaeum Alexandri", lat: 41.895237, lon: 12.503659, w: 33.8, d: 23.9, deg: 87, use: "civic", roof: "flat", heightM: 18, status: "excavated" },
  { id: "auditorium-maecenatis", name: "Auditorium Maecenatis", lat: 41.89397, lon: 12.50131, w: 24.4, d: 10.6, deg: 30, use: "civic", roof: "gabled", heightM: 9, status: "excavated" },
  { id: "palatium-sessorianum", name: "Palatium Sessorianum", lat: 41.889011, lon: 12.516198, w: 43.6, d: 21.8, deg: 24, use: "civic", roof: "gabled", heightM: 21, status: "excavated" },
  { id: "aula-sessoriana", name: "Aula Sessoriana", lat: 41.888212, lon: 12.515881, w: 68.3, d: 26.6, deg: 24, use: "civic", roof: "gabled", heightM: 22, status: "excavated" },
  { id: "amphitheatrum-castrense", name: "Amphitheatrum Castrense", lat: 41.887736, lon: 12.51513, w: 88, d: 75.8, deg: -89, use: "civic", roof: "flat", heightM: 19.6, status: "excavated", oval: true },
  { id: "thermae-helenianae", name: "Thermae Helenianae", lat: 41.889937, lon: 12.514037, w: 58, d: 43, deg: -75, use: "civic", roof: "flat", heightM: 16, status: "reconstructed" },
  { id: "cisterna-helenae", name: "Cisterna Helenae", lat: 41.89037, lon: 12.514459, w: 33, d: 15.6, deg: 48, use: "civic", roof: "flat", heightM: 7, status: "excavated" },
  { id: "tomb-eurysaces", name: "Tomb of Eurysaces", lat: 41.891425, lon: 12.515314, w: 11.3, d: 9.3, deg: 22, use: "civic", roof: "flat", heightM: 10, status: "excavated" },
  { id: "domus-aufidiae", name: "Domus Aufidiae Corneliae", lat: 41.89019, lon: 12.515821, w: 17.1, d: 14.8, deg: 76, use: "house", roof: "flat", heightM: 8, status: "excavated" },
  { id: "iseum-metellinum", name: "Iseum Metellinum", lat: 41.891188, lon: 12.50025, w: 76.7, d: 53.3, deg: -74.6, use: "church", roof: "flat", heightM: 13, status: "reconstructed" },
  { id: "horti-lamiani", name: "Porticus Hortorum Lamianorum", lat: 41.8927125, lon: 12.505147, w: 100, d: 34, deg: -89.5, use: "civic", roof: "flat", heightM: 11, status: "excavated" },
  { id: "cisterna-lamiana", name: "Cisterna Hortorum Lamianorum", lat: 41.891568, lon: 12.505217, w: 26, d: 12, deg: -89.5, use: "civic", roof: "flat", heightM: 7, status: "excavated" },
  { id: "castra-vigilum-ii", name: "Castra Cohortis II Vigilum", lat: 41.893258, lon: 12.507898, w: 56, d: 52, deg: 27, use: "civic", roof: "flat", heightM: 11, status: "reconstructed" },
  { id: "domus-graziosa", name: "Domus Viae Graziosae", lat: 41.896102, lon: 12.494901, w: 24.4, d: 14.5, deg: -51, use: "house", roof: "flat", heightM: 9, status: "excavated" },
];

type LatLon = readonly [lat: number, lon: number];

/** The Aurelian Wall from the Caelian's last piece east to the Castrense, round the Sessorium on the Aqua Claudia and
 *  north to Porta Tiburtina: OSM ways 998191511, 998191578, 998191644, 998191655, 998191657 and 1082053272
 *  (coordinates only), with the destroyed reach east of the Castrense from Lanciani Tavola 32. */
export const AURELIAN_WALL_EAST_LINES: readonly (readonly LatLon[])[] = [
  [[41.887186, 12.513592], [41.88757, 12.51462]],
  [[41.88765, 12.51562], [41.88757, 12.51628], [41.88778, 12.51709], [41.88832, 12.5178], [41.88914, 12.51892]],
  [[41.88914, 12.51892], [41.88973, 12.5175], [41.89089, 12.51496], [41.89144, 12.51519], [41.89205, 12.5153], [41.89254, 12.51495], [41.89361, 12.51439],
    [41.8939, 12.514], [41.89463, 12.51332], [41.8966, 12.51114], [41.89746, 12.51031], [41.8979, 12.50988]],
];

/** The Republican wall on the plateau edge beside Porta Esquilina (Lanciani Tavola 23): its curtain still stood here. */
export const SERVIAN_WALL_ESQUILINE_LINES: readonly (readonly LatLon[])[] = [
  [[41.89657, 12.50141], [41.895886, 12.50141]],
  [[41.89567, 12.501405], [41.895259, 12.501413], [41.89442, 12.501445]],
];

/** Arcus Caelemontani: the last reach of the Neronian branch, from the Caelian's arcade to the Aqua Claudia (Tav. 31, 32). */
export const ARCUS_CAELEMONTANI_LINE: readonly LatLon[] = [[41.88971, 12.51242], [41.89027, 12.51335], [41.89091, 12.5143], [41.890925, 12.51478]];

/** The arches of the Aqua Iulia from the wall by Porta Tiburtina to the Nymphaeum of Alexander (Tav. 24; OSM way 97834048). */
export const AQUA_IULIA_LINE: readonly LatLon[] = [
  [41.895205, 12.50398], [41.895017, 12.504575], [41.894918, 12.505097], [41.89523, 12.506104], [41.895417, 12.506681], [41.895987, 12.507379], [41.89635, 12.5083], [41.89702, 12.51057],
];
