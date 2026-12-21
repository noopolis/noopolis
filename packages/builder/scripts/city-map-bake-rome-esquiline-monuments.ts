// AD 320 Esquiline Part A (Colosseum valley, Velia, Oppian and Subura) buildings: the named sites of
// city-map-bake-rome-esquiline-data.ts. Base monuments replaced by true-scale Esquiline builds keep their slots
// as one-point hollowed rings so no earlier building index moves.
import type { CityProjection } from "@noopolis/model";
import { courtyardRings, ellipseRing, rectRing, type RawBuilding } from "./city-map-bake-rome-monuments.ts";
import { ESQUILINE_SITES, type EsquilineSite } from "./city-map-bake-rome-esquiline-data.ts";

function siteBuilding(proj: CityProjection, s: EsquilineSite): RawBuilding {
  const [x, z] = proj.project(s.lat, s.lon);
  const rings = s.round ? [ellipseRing(x, z, s.round / 2, s.round / 2, 0, 28)]
    : s.court ? courtyardRings(x, z, s.w, s.d, s.court, s.deg) : [rectRing(x, z, s.w, s.d, s.deg)];
  return { rings, use: s.use, roof: s.roof, heightM: s.heightM, year: 320, name: s.name, status: s.status };
}

/** The Esquiline Part A named buildings appended after Caelian. */
export function buildEsquilineMonuments(proj: CityProjection): RawBuilding[] {
  return ESQUILINE_SITES.map((s) => siteBuilding(proj, s));
}

/** Base monuments replaced by true-scale Esquiline Part A builds (their base slots stay as hollowed one-point rings). */
export const ESQUILINE_SUPERSEDED_MONUMENTS: ReadonlySet<string> = new Set([
  "Ludus Magnus",
  "Thermae Titi",
  "Templum Pacis",
  "Fullonica Clivi Suburani",
  "Pistrinum Argileti",
]);
