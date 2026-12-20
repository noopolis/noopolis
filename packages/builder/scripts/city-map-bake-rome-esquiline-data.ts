// AD 320 Esquiline Part A (Colosseum valley, Velia, Oppian and Subura, Regiones III and IV) sites, one row per built
// landmark, shared by the bake (city-map-bake-rome-esquiline-monuments.ts) and the registry check (rome-esquiline.test.ts).
// Positions are WGS 84 (Pleiades CC BY 3.0 and OpenStreetMap ODbL 1.0, coordinates only) cross-checked against Public
// Domain Lanciani Forma Urbis Romae Tavole 23, 29 and 30; sizes and honest status labels are in plans-esquiline.json.
import type { BuildingStatus, BuildingUse, RoofShape } from "../src/worlds/engines/street/layout/city-map-format.ts";

export interface EsquilineSite {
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
  /** A round plan of this diameter (m) instead of a rectangle (Meta Sudans, Rotunda of Divus Romulus). */
  round?: number;
  /** A courtyard plan: the wing depth (m). */
  court?: number;
}

/** Part A landmarks baked by the Esquiline district (replacing coarse base boxes and adding missing named places). */
export const ESQUILINE_SITES: readonly EsquilineSite[] = [
  // --- Colosseum Valley and Oppian (Regio III) ---
  { id: "ludus-magnus", name: "Ludus Magnus", lat: 41.88988, lon: 12.49495, w: 94, d: 70, deg: 12, use: "civic", roof: "hipped", heightM: 14, status: "excavated" },
  { id: "ludus-matutinus", name: "Ludus Matutinus", lat: 41.88924, lon: 12.49560, w: 48, d: 34, deg: 12, use: "civic", roof: "hipped", heightM: 12, status: "attested_fur", court: 8 },
  { id: "ludus-dacicus", name: "Ludus Dacicus", lat: 41.89092, lon: 12.49480, w: 50, d: 38, deg: 12, use: "civic", roof: "hipped", heightM: 11, status: "attested_fur", court: 9 },
  { id: "thermae-titi", name: "Thermae Titi", lat: 41.89175, lon: 12.49345, w: 96, d: 70, deg: 22, use: "civic", roof: "dome", heightM: 22, status: "reconstructed" },
  { id: "sette-sale", name: "Sette Sale", lat: 41.89290, lon: 12.49946, w: 58, d: 40, deg: -86, use: "works", roof: "flat", heightM: 12, status: "excavated" },
  { id: "porticus-liviae", name: "Porticus Liviae", lat: 41.89432, lon: 12.49540, w: 96, d: 62, deg: 30, use: "civic", roof: "hipped", heightM: 13, status: "attested_fur", court: 11 },
  { id: "moneta-caesaris", name: "Moneta Caesaris", lat: 41.88914, lon: 12.49818, w: 54, d: 42, deg: -12, use: "civic", roof: "hipped", heightM: 14, status: "reconstructed", court: 9 },
  // --- Velia, Colosseum Plaza and Subura (Regio IV) ---
  { id: "templum-pacis", name: "Templum Pacis", lat: 41.89265, lon: 12.48733, w: 116, d: 96, deg: 32, use: "civic", roof: "hipped", heightM: 15, status: "excavated", court: 14 },
  { id: "meta-sudans", name: "Meta Sudans", lat: 41.89018, lon: 12.49088, w: 24.5, d: 24.5, deg: 0, use: "civic", roof: "flat", heightM: 17, status: "excavated", round: 24.5 },
  { id: "arch-constantine", name: "Arch of Constantine", lat: 41.88977, lon: 12.49064, w: 25.7, d: 7.4, deg: 15, use: "civic", roof: "flat", heightM: 21, status: "excavated" },
  { id: "rotunda-divus-romulus", name: "Rotunda of Divus Romulus", lat: 41.89173, lon: 12.48748, w: 15, d: 15, deg: 0, use: "church", roof: "dome", heightM: 16, status: "excavated", round: 15 },
  { id: "horrea-piperataria", name: "Horrea Piperataria", lat: 41.89135, lon: 12.48795, w: 32, d: 16, deg: 28, use: "works", roof: "hipped", heightM: 11, status: "reconstructed" },
  { id: "insula-suburana", name: "Insula Suburana", lat: 41.89522, lon: 12.49035, w: 26, d: 20, deg: 18, use: "house", roof: "hipped", heightM: 19, status: "reconstructed" },
  { id: "temple-tellus", name: "Temple of Tellus", lat: 41.89320, lon: 12.49265, w: 30, d: 18, deg: 25, use: "church", roof: "gabled", heightM: 17, status: "reconstructed" },
  { id: "fullonica-subura", name: "Fullonica Clivi Suburani", lat: 41.89490, lon: 12.48940, w: 24, d: 18, deg: 18, use: "shop", roof: "hipped", heightM: 13, status: "reconstructed" },
  { id: "pistrinum-argileti", name: "Pistrinum Argileti", lat: 41.89370, lon: 12.48880, w: 26, d: 18, deg: 24, use: "shop", roof: "hipped", heightM: 13, status: "reconstructed" },
];
