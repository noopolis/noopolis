// AD 320 Esquiline Part B (Esquiline plateau and Sessorium) buildings: the named sites of
// city-map-bake-rome-esquiline-b-data.ts, the Aurelian Wall round the Sessorium (pre-Honorian 7.5 m curtain, its gates
// cut gaps), the Republican wall beside Porta Esquilina and the arcades of the Aqua Iulia and the Arcus Caelemontani.
import type { CityProjection } from "@noopolis/model";
import { CITY_UNIT } from "../src/worlds/engines/street/layout/city-map-format.ts";
import type { P } from "./city-map-geometry.ts";
import { strip } from "./city-map-bake-rome-caelian-monuments.ts";
import { courtyardRings, rectRing, type RawBuilding } from "./city-map-bake-rome-monuments.ts";
import {
  AQUA_IULIA_LINE, ARCUS_CAELEMONTANI_LINE, AURELIAN_WALL_EAST_LINES, ESQUILINE_B_SITES, SERVIAN_WALL_ESQUILINE_LINES,
  type EsquilineBSite,
} from "./city-map-bake-rome-esquiline-b-data.ts";

/** The rings of a site: its own plan, an oval, a courtyard or a rectangle. */
export function siteRings(x: number, z: number, s: EsquilineBSite): P[][] {
  if (s.plan) {
    const a = (s.deg * Math.PI) / 180, c = Math.cos(a), n = Math.sin(a);
    return [s.plan.map(([u, v]): P => [x + (u * c - v * n) / CITY_UNIT, z + (u * n + v * c) / CITY_UNIT])];
  }
  if (s.oval) {
    // Thirty-six sides, a half step round, so that the longest sides lie along the long axis.
    const a = (s.deg * Math.PI) / 180, c = Math.cos(a), n = Math.sin(a);
    return [Array.from({ length: 36 }, (_, i): P => {
      const t = ((i + 0.5) * Math.PI) / 18, u = (s.w / 2) * Math.cos(t), v = (s.d / 2) * Math.sin(t);
      return [x + (u * c - v * n) / CITY_UNIT, z + (u * n + v * c) / CITY_UNIT];
    })];
  }
  return s.court ? courtyardRings(x, z, s.w, s.d, s.court, s.deg) : [rectRing(x, z, s.w, s.d, s.deg)];
}

/** The Esquiline Part B buildings, appended after Part A's: sites, city walls and aqueduct arcades. */
export function buildEsquilineBMonuments(proj: CityProjection): RawBuilding[] {
  const sites = ESQUILINE_B_SITES.map((s): RawBuilding => {
    const [x, z] = proj.project(s.lat, s.lon);
    return { rings: siteRings(x, z, s), use: s.use, roof: s.roof, heightM: s.heightM, year: 320, name: s.name, status: s.status };
  });
  const pts = (line: readonly (readonly [number, number])[]): P[] => line.map(([lat, lon]) => proj.project(lat, lon));
  const gaps = ESQUILINE_B_SITES.filter((s) => s.id.startsWith("porta-")).map((s) => [proj.project(s.lat, s.lon), s.w / 2 + 0.6] as const);
  return [
    ...sites,
    ...AURELIAN_WALL_EAST_LINES.flatMap((line) => strip(pts(line), 3.5, 7.5, "Aurelian Wall Esquiline", "reconstructed", { pieceM: 400, trimM: 2.2, gaps })),
    ...SERVIAN_WALL_ESQUILINE_LINES.flatMap((line) => strip(pts(line), 3.6, 7, "Servian Wall Esquiline", "reconstructed", { pieceM: 90, trimM: 1.2 })),
    ...strip(pts(AQUA_IULIA_LINE), 3.2, 12, "Aqua Iulia", "excavated", { pieceM: 105, trimM: 2 }),
    ...strip(pts(ARCUS_CAELEMONTANI_LINE), 6, 15, "Arcus Caelemontani", "excavated", { pieceM: 105, trimM: 2 }),
  ];
}
