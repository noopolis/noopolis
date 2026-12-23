// AD 320 Caelian, Lateran and Porta Capena (Regiones I and II) buildings: the named sites of
// city-map-bake-rome-caelian-data.ts, the Aurelian Wall curtain from the Aventine's last segment to the district edge
// (OSM line, coordinates only; pre-Honorian 7.5 m curtain, 3.5 m thick; the Maxentian raising is disputed so the
// height is a reconstruction), and the Neronian and Antonine aqueduct arcades. Gates cut gaps in the curtain.
import { readFileSync } from "node:fs";
import type { CityProjection } from "@noopolis/model";
import { CITY_UNIT } from "../src/worlds/engines/street/layout/city-map-format.ts";
import type { P } from "./city-map-geometry.ts";
import { courtyardRings, ellipseRing, rectRing, type RawBuilding } from "./city-map-bake-rome-monuments.ts";
import { ARCUS_ANTONINIANI_LINE, ARCUS_NERONIANI_LINE, CAELIAN_SITES, type CaelianSite } from "./city-map-bake-rome-caelian-data.ts";

type LatLon = readonly [number, number];
const WALL_LINE = (JSON.parse(readFileSync(new URL("./rome-sources/aurelian-wall-caelian-line.json", import.meta.url), "utf8")) as { points: LatLon[] }).points;
const WALL_THICKNESS_M = 3.5, WALL_HEIGHT_M = 7.5, JOINT_TRIM_M = 2.2;

function siteBuilding(proj: CityProjection, s: CaelianSite): RawBuilding {
  const [x, z] = proj.project(s.lat, s.lon);
  const rings = s.round ? [ellipseRing(x, z, s.round / 2, s.round / 2, 0, 28)]
    : s.court ? courtyardRings(x, z, s.w, s.d, s.court, s.deg) : [rectRing(x, z, s.w, s.d, s.deg)];
  return { rings, use: s.use, roof: s.roof, heightM: s.heightM, year: 320, name: s.name, status: s.status };
}

/** Cuts a polyline into rectangles: `pieceM` long at most, leaving a gap `gaps` (scene points, half width m) clear. */
export function strip(
  line: readonly P[], thicknessM: number, heightM: number, name: string, status: RawBuilding["status"],
  opts: { pieceM: number; trimM: number; gaps?: readonly (readonly [P, number])[] },
): RawBuilding[] {
  const out: RawBuilding[] = [];
  for (let i = 0; i + 1 < line.length; i++) {
    const a = line[i]!, b = line[i + 1]!, dx = b[0] - a[0], dz = b[1] - a[1], lenM = Math.hypot(dx, dz) * CITY_UNIT;
    if (lenM < 8) continue;
    const ux = dx / (lenM / CITY_UNIT), uz = dz / (lenM / CITY_UNIT), deg = (Math.atan2(dz, dx) * 180) / Math.PI;
    // Spans of the segment (in metres along it) a gate leaves open.
    const cuts: [number, number][] = [];
    for (const [g, halfM] of opts.gaps ?? []) {
      const t = ((g[0] - a[0]) * ux + (g[1] - a[1]) * uz) * CITY_UNIT;
      const off = Math.abs((g[0] - a[0]) * -uz + (g[1] - a[1]) * ux) * CITY_UNIT;
      if (off < 9 && t > -halfM && t < lenM + halfM) cuts.push([t - halfM, t + halfM]);
    }
    cuts.sort((p, q) => p[0] - q[0]);
    const spans: [number, number][] = [];
    let from = i === 0 ? 0 : opts.trimM;
    const end = i + 2 === line.length ? lenM : lenM - opts.trimM;
    for (const [c0, c1] of cuts) { if (c0 - from >= 8) spans.push([from, c0]); from = Math.max(from, c1); }
    if (end - from >= 8) spans.push([from, end]);
    for (const [s0, s1] of spans) {
      for (let p0 = s0; p0 < s1 - 1e-6; p0 += opts.pieceM) {
        const p1 = Math.min(s1, p0 + opts.pieceM);
        if (p1 - p0 < 6) continue;
        const mid = (p0 + p1) / 2 / CITY_UNIT;
        out.push({ rings: [rectRing(a[0] + ux * mid, a[1] + uz * mid, p1 - p0, thicknessM, deg)], use: "civic", roof: "flat",
          heightM, year: 320, name, ...(status && { status }) });
      }
    }
  }
  return out;
}

/** The wall pieces a gate at `at` leaves open and the half width of the opening. */
export const caelianGateGaps = (proj: CityProjection): (readonly [P, number])[] =>
  CAELIAN_SITES.filter((s) => s.id.startsWith("porta-") && s.id !== "porta-capena").map((s) => [proj.project(s.lat, s.lon), s.w / 2 + 0.6] as const);

/** The Caelian, Lateran and Porta Capena buildings: sites, curtain wall and aqueduct arcades. */
export function buildCaelianMonuments(proj: CityProjection): RawBuilding[] {
  const pts = (line: readonly LatLon[]): P[] => line.map(([lat, lon]) => proj.project(lat, lon));
  return [
    ...CAELIAN_SITES.map((s) => siteBuilding(proj, s)),
    ...strip(pts(WALL_LINE), WALL_THICKNESS_M, WALL_HEIGHT_M, "Aurelian Wall Caelian", "reconstructed",
      { pieceM: 400, trimM: JOINT_TRIM_M, gaps: caelianGateGaps(proj) }),
    ...strip(pts(ARCUS_NERONIANI_LINE), 7.5, 16.5, "Arcus Neroniani", "attested_fur", { pieceM: 90, trimM: 2 }),
    ...strip(pts(ARCUS_ANTONINIANI_LINE), 6, 13, "Arcus Antoniniani", "attested_fur", { pieceM: 90, trimM: 2 }),
  ];
}

/** Base buildings of the pre-Aventine city that the Caelian replaces, by their mapped name (their slots stay). */
export const CAELIAN_SUPERSEDED_MONUMENTS: ReadonlySet<string> = new Set(["Templum Divi Claudii", "Arcus Neroniani"]);
