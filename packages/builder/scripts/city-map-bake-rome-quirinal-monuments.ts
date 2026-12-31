// AD 320 Quirinal, Viminal, Pincian and eastern Via Lata buildings: the named sites of city-map-bake-rome-quirinal-data.ts,
// the Aurelian Wall from Porta Tiburtina to the Pincian (its gates cut gaps), the Republican wall and agger, the precinct
// wall of the Baths of Diocletian, the wall rooms of the Praetorian camp and the arches of the Aqua Virgo.
import type { CityProjection } from "@noopolis/model";
import type { P } from "./city-map-geometry.ts";
import { strip } from "./city-map-bake-rome-caelian-monuments.ts";
import { siteRings } from "./city-map-bake-rome-esquiline-b-monuments.ts";
import type { RawBuilding } from "./city-map-bake-rome-monuments.ts";
import {
  AQUA_VIRGO_LINE, AURELIAN_WALL_NORTH_LINES, CASTRA_ROOMS_LINES, PERIBOLUS_DOORS, PERIBOLUS_LINES, QUIRINAL_SITES, SERVIAN_WALL_QUIRINAL_LINES,
} from "./city-map-bake-rome-quirinal-data.ts";

/** The Quirinal buildings, appended after everything the Esquiline laid: sites, city walls, camp rooms and aqueduct arcades. */
export function buildQuirinalMonuments(proj: CityProjection): RawBuilding[] {
  const sites = QUIRINAL_SITES.map((s): RawBuilding => {
    const [x, z] = proj.project(s.lat, s.lon);
    return { rings: siteRings(x, z, s), use: s.use, roof: s.roof, heightM: s.heightM, year: 320, name: s.name, status: s.status };
  });
  const pts = (line: readonly (readonly [number, number])[]): P[] => line.map(([lat, lon]) => proj.project(lat, lon));
  const gaps: [P, number][] = QUIRINAL_SITES.filter((s) => s.id.startsWith("porta-")).map((s) => [proj.project(s.lat, s.lon), s.w / 2 + 0.6]);
  // The valley street to the Alta Semita goes through the old wall below the temple of Salus.
  gaps.push([proj.project(41.902577, 12.490417), 4.5]);
  const doors = PERIBOLUS_DOORS.map(([lat, lon]) => [proj.project(lat, lon), 3.5] as const);
  return [
    ...sites,
    ...AURELIAN_WALL_NORTH_LINES.flatMap((line) => strip(pts(line), 3.5, 7.5, "Aurelian Wall Quirinal", "reconstructed", { pieceM: 400, trimM: 2.2, gaps })),
    ...SERVIAN_WALL_QUIRINAL_LINES.flatMap((line) => strip(pts(line), 3.6, 7, "Servian Wall Quirinal", "reconstructed", { pieceM: 90, trimM: 1.2, gaps })),
    ...PERIBOLUS_LINES.flatMap((line) => strip(pts(line), 2.4, 8, "Peribolus Thermarum Diocletiani", "excavated", { pieceM: 90, trimM: 1.4, gaps: doors })),
    ...CASTRA_ROOMS_LINES.flatMap((line) => strip(pts(line), 9, 5, "Cellae Castrorum Praetoriorum", "excavated", { pieceM: 60, trimM: 5 })),
    ...strip(pts(AQUA_VIRGO_LINE), 3.2, 9, "Aqua Virgo", "excavated", { pieceM: 105, trimM: 2 }),
  ];
}
