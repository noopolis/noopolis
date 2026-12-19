// AD 320 Caelian, Lateran and Porta Capena (Regiones I and II) sites, one table row per named place, shared by the
// bake (city-map-bake-rome-caelian-monuments.ts) and the registry check (rome-caelian.test.ts). Positions are WGS 84
// (Pleiades CC BY 3.0 and OpenStreetMap ODbL 1.0, coordinates only) corrected against Public Domain Lanciani Forma
// Urbis Romae Tavole 36, 37 and 42; sizes and plans are in rome-sources/plans-caelian.json with the label each earns.
import type { BuildingStatus, BuildingUse, RoofShape } from "../src/worlds/engines/street/layout/city-map-format.ts";

export interface CaelianSite {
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
  /** A round plan of this diameter (m) instead of a rectangle (Baptistery, Macellum tholos). */
  round?: number;
  /** A courtyard plan: the wing depth (m). */
  court?: number;
}

/** Wall bearings (deg) the gates sit on, read from the OSM wall line (aurelian-wall-caelian-line.json). */
export const CAELIAN_SITES: readonly CaelianSite[] = [
  // --- Regio II (Caelimontium) ---
  { id: "claudium", name: "Claudium", lat: 41.88785, lon: 12.49337, w: 180, d: 190, deg: -8, use: "church", roof: "flat", heightM: 24, status: "reconstructed" },
  { id: "macellum-magnum", name: "Macellum Magnum", lat: 41.88467, lon: 12.49672, w: 90, d: 90, deg: -10, use: "civic", roof: "flat", heightM: 15, status: "reconstructed" },
  { id: "case-romane-celio", name: "Case Romane del Celio", lat: 41.88641, lon: 12.49188, w: 55, d: 42, deg: 8, use: "house", roof: "hipped", heightM: 15.5, status: "reconstructed" },
  { id: "castra-peregrina", name: "Castra Peregrina", lat: 41.88605, lon: 12.49574, w: 120, d: 88, deg: 8, use: "civic", roof: "hipped", heightM: 11, status: "reconstructed" },
  { id: "statio-vigilum-v", name: "Statio Cohortis V Vigilum", lat: 41.88383, lon: 12.49529, w: 44, d: 32, deg: 0, use: "civic", roof: "hipped", heightM: 9, status: "reconstructed" },
  { id: "basilica-hilariana", name: "Basilica Hilariana", lat: 41.88582, lon: 12.49662, w: 32, d: 22, deg: 6, use: "civic", roof: "hipped", heightM: 9.5, status: "reconstructed" },
  { id: "arcus-dolabellae", name: "Arcus Dolabellae et Silani", lat: 41.88561, lon: 12.49518, w: 8.4, d: 6, deg: 98, use: "civic", roof: "flat", heightM: 11, status: "excavated" },
  { id: "caput-africae", name: "Caput Africae", lat: 41.88815, lon: 12.4956, w: 58, d: 44, deg: 6, use: "civic", roof: "hipped", heightM: 10, status: "guessed", court: 6.5 },
  { id: "lateran-basilica", name: "Basilica Constantiniana", lat: 41.886, lon: 12.5058, w: 98, d: 55, deg: -12, use: "church", roof: "gabled", heightM: 31, status: "reconstructed" },
  { id: "lateran-baptistery", name: "Lateran Baptistery", lat: 41.88615, lon: 12.50429, w: 22, d: 22, deg: 0, use: "church", roof: "dome", heightM: 14, status: "reconstructed", round: 22 },
  { id: "lateran-works", name: "Lateran Works", lat: 41.8861, lon: 12.50682, w: 46, d: 40, deg: -12, use: "works", roof: "flat", heightM: 9, status: "reconstructed" },
  { id: "castra-nova-ruin", name: "Castra Nova Equitum Singularium", lat: 41.88548, lon: 12.50626, w: 88, d: 62, deg: -12, use: "ruin", roof: "flat", heightM: 1.2, status: "guessed" },
  { id: "domus-faustae", name: "Domus Faustae", lat: 41.88665, lon: 12.50575, w: 60, d: 44, deg: -12, use: "house", roof: "hipped", heightM: 12, status: "reconstructed", court: 7 },
  { id: "amba-aradam-barracks", name: "Hadrianic Barracks at Amba Aradam", lat: 41.88273, lon: 12.503, w: 100, d: 18, deg: -18.5, use: "ruin", roof: "flat", heightM: 3, status: "excavated" },
  { id: "domus-symmachorum", name: "Domus Symmachorum", lat: 41.8853, lon: 12.4982, w: 70, d: 54, deg: 8, use: "house", roof: "hipped", heightM: 11.5, status: "reconstructed", court: 7.5 },
  // --- Regio I (Porta Capena) ---
  { id: "porta-capena", name: "Porta Capena", lat: 41.88394, lon: 12.4905, w: 13, d: 10, deg: 118, use: "civic", roof: "flat", heightM: 13, status: "reconstructed" },
  { id: "temple-honos-virtus", name: "Temple of Honos and Virtus", lat: 41.8832, lon: 12.4922, w: 28, d: 18, deg: 28, use: "church", roof: "gabled", heightM: 17, status: "reconstructed" },
  { id: "thermae-severianae", name: "Thermae Severianae", lat: 41.8815, lon: 12.4978, w: 90, d: 70, deg: 52, use: "civic", roof: "dome", heightM: 22, status: "guessed" },
  { id: "arch-drusus", name: "Arch of Drusus", lat: 41.87378, lon: 12.50144, w: 11, d: 6.5, deg: -32, use: "civic", roof: "flat", heightM: 12, status: "excavated" },
  { id: "sepulcrum-scipionum", name: "Sepulcrum Scipionum", lat: 41.87596, lon: 12.50055, w: 14, d: 12, deg: 58, use: "ruin", roof: "flat", heightM: 7.5, status: "excavated" },
  { id: "columbarium-hylas", name: "Columbarium of Pomponius Hylas", lat: 41.87639, lon: 12.50214, w: 10, d: 8, deg: 58, use: "ruin", roof: "gabled", heightM: 4, status: "excavated" },
  // --- Aurelian Wall gates of this reach (pre-Honorian: 10 to 12.5 m gatehouses) ---
  { id: "porta-appia", name: "Porta Appia", lat: 41.87348, lon: 12.50153, w: 34, d: 16, deg: 4, use: "civic", roof: "flat", heightM: 12.5, status: "reconstructed" },
  { id: "porta-latina", name: "Porta Latina", lat: 41.87652, lon: 12.50249, w: 24, d: 12, deg: 80, use: "civic", roof: "flat", heightM: 11.5, status: "reconstructed" },
  { id: "porta-metronia", name: "Porta Metronia", lat: 41.88232, lon: 12.49864, w: 14, d: 9, deg: 90, use: "civic", roof: "flat", heightM: 9, status: "reconstructed" },
  { id: "porta-asinaria", name: "Porta Asinaria", lat: 41.88568, lon: 12.50869, w: 26, d: 14, deg: 17, use: "civic", roof: "flat", heightM: 12.5, status: "reconstructed" },
];

/** The Arcus Neroniani (Aqua Claudia, Caelimontani branch) from the Arcus Dolabellae east to the district edge:
 *  Lanciani Tav. 36 and 37 piers, OSM ruin nodes at Piazza Celimontana and Piazza San Giovanni (coordinates only). */
export const ARCUS_NERONIANI_LINE: readonly (readonly [number, number])[] = [
  [41.88645, 12.49392], [41.88603, 12.49458], [41.88535, 12.49585], [41.88555, 12.497], [41.88611, 12.49797], [41.88628, 12.49915],
  [41.88728, 12.50298], [41.88775, 12.50724], [41.88855, 12.5103], [41.8897, 12.5124],
];

/** Aqua Antoniniana (Caracalla's branch of the Aqua Marcia) over the Aurelian Wall, the Arch of Drusus and on to the
 *  Baths of Caracalla cistern (OSM ruin at 41.87442, 12.50646; Lanciani Tav. 42). */
export const ARCUS_ANTONINIANI_LINE: readonly (readonly [number, number])[] = [
  [41.8745, 12.5072], [41.8742, 12.505], [41.874, 12.5035], [41.87385, 12.5016], [41.8749, 12.4985], [41.8762, 12.4958], [41.8776, 12.4932],
];
