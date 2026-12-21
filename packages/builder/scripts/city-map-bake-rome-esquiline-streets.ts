// AD 320 Esquiline Part A (Colosseum valley, Velia, Oppian and Subura) streets and open squares from Lanciani
// Forma Urbis Romae Tavole 23, 29 and 30 (Public Domain). Every row is tagged `esquiline: true` so ROME_HIDE_ESQUILINE=1
// leaves them out and the earlier districts stay byte-identical to 3cde772c0.
import type { CityProjection } from "@noopolis/model";
import type { CoverKind, WayKind } from "../src/worlds/engines/street/layout/city-map-format.ts";
import type { P } from "./city-map-geometry.ts";
import { rectRing } from "./city-map-bake-rome-monuments.ts";

interface EsquilineCover { kind: CoverKind; name?: string; rings: P[][]; esquiline: true }
interface EsquilineWay { kind: WayKind; name?: string; widthM?: number; fabric?: "insula" | "domus"; points: P[]; esquiline: true }

export interface EsquilineAnchors {
  colSouth: P;
  colEast: P;
  colSE: P;
  suburaHub: P;
  suburaE: P;
  oppianW: P;
  labicanaE: P;
  metaSudans: P;
}

/** Open squares and gardens added for Esquiline Part A (Porticus Liviae garden court). */
export function buildEsquilineCovers(proj: CityProjection): EsquilineCover[] {
  const sq = (lat: number, lon: number, w: number, d: number, deg: number, kind: CoverKind, name?: string): EsquilineCover => {
    const [x, z] = proj.project(lat, lon);
    return { kind, ...(name && { name }), rings: [rectRing(x, z, w, d, deg)], esquiline: true };
  };
  return [
    sq(41.89432, 12.49540, 72, 38, 30, "garden", "Hortus Porticus Liviae"),
  ];
}

/** Lanciani Tavole 23, 29 and 30 streets of the Colosseum valley, Oppian terrace and Subura. */
export function buildEsquilineWays(proj: CityProjection, a: EsquilineAnchors): EsquilineWay[] {
  const p = (lat: number, lon: number): P => proj.project(lat, lon);
  const way = (kind: WayKind, name: string | undefined, widthM: number, points: P[], fabric?: "insula" | "domus"): EsquilineWay =>
    ({ kind, ...(name && { name }), widthM, points, ...(fabric && { fabric }), esquiline: true });

  const metaSudansW = p(41.89019, 12.49056);
  const archConstN = p(41.88998, 12.49061);
  const archConstS = p(41.88940, 12.49072);
  const vicusCapitisS = p(41.88875, 12.49465);
  const vicusCapitisN = p(41.88935, 12.49435);
  const viaLabicanaW = p(41.89042, 12.49565);
  const viaLabicanaM = p(41.88995, 12.49700);
  const oppianNorth = p(41.89480, 12.49740);
  const oppianEast = p(41.89365, 12.49795);
  const setteSaleW = p(41.89265, 12.49795);
  const suburaLaneW = p(41.89555, 12.48920);
  const suburaLaneE = p(41.89555, 12.49100);
  const carinaeLane = p(41.89355, 12.49030);

  return [
    // Triumphal approach skirting the Meta Sudans basin south through the Arch of Constantine toward Via Triumphalis.
    way("main", undefined, 9.5, [a.metaSudans, metaSudansW, archConstN, archConstS, a.colSouth]),
    // Vicus Capitis Africae along the west flank of Ludus Matutinus (Lanciani Tavola 30).
    way("street", "Vicus Capitis Africae", 6.5, [a.colSE, vicusCapitisN, vicusCapitisS], "domus"),
    // Via Labicana running east between Ludus Magnus and Moneta (Lanciani Tavola 30).
    way("main", "Via Labicana", 8.5, [a.colEast, viaLabicanaW, viaLabicanaM, a.labicanaE], "insula"),
    // Oppian slope lane from Clivus Suburanus around Porticus Liviae and Sette Sale (Lanciani Tavola 23 & 30).
    way("street", undefined, 6.5, [a.suburaE, oppianNorth, oppianEast, setteSaleW], "domus"),
    // Dense Subura cross-lane behind Insula Suburana and Carinae lane beside Temple of Tellus (Lanciani Tavola 23 & 29).
    way("street", undefined, 6, [suburaLaneW, suburaLaneE, a.suburaHub], "insula"),
    way("street", undefined, 6, [a.oppianW, carinaeLane], "insula"),
  ];
}
