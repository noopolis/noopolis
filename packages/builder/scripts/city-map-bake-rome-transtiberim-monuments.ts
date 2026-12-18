// Attested AD 320 Transtiberim (Regio XIV) and Insula Tiberina monuments, sanctuaries, workshops, riverfront
// horrea, flagship insulae, Aurelian Wall gates and the Janiculum Aurelian Wall circuit.
// Coordinates and dimensions come directly from packages/builder/scripts/rome-sources/ (Pleiades CC BY 3.0,
// OpenStreetMap ODbL 1.0 coordinates only, Lanciani FUR Tavole 20, 21, 27, 28, 33, 34 PD, SITAR CC BY-SA 4.0).
import type { CityProjection } from "@noopolis/model";
import {
  CITY_UNIT, type BuildingStatus, type BuildingUse, type RoofShape,
} from "../src/worlds/engines/street/layout/city-map-format.ts";
import type { P } from "./city-map-geometry.ts";
import { courtyardRings, rectRing, type RawBuilding } from "./city-map-bake-rome-monuments.ts";

/** Builds a linear Aurelian Wall segment between two WGS84 endpoints, trimming clear of flanking gates. */
function wallSegment(
  proj: CityProjection,
  aLat: number,
  aLon: number,
  bLat: number,
  bLon: number,
  trimStartM: number,
  trimEndM: number,
  name: string,
  status: BuildingStatus,
): RawBuilding {
  const [ax, az] = proj.project(aLat, aLon);
  const [bx, bz] = proj.project(bLat, bLon);
  const dx = bx - ax, dz = bz - az;
  const totalM = Math.hypot(dx, dz) * CITY_UNIT;
  const ux = dx / (totalM / CITY_UNIT), uz = dz / (totalM / CITY_UNIT);
  const lenM = Math.max(12, totalM - trimStartM - trimEndM);
  const shiftM = (trimStartM - trimEndM) * 0.5;
  const cx = (ax + bx) * 0.5 + ux * (shiftM / CITY_UNIT);
  const cz = (az + bz) * 0.5 + uz * (shiftM / CITY_UNIT);
  const deg = (Math.atan2(dz, dx) * 180) / Math.PI;
  return {
    rings: [rectRing(cx, cz, lenM, 3.6, deg)],
    use: "civic",
    roof: "flat",
    heightM: 12.0,
    year: 320,
    name,
    status,
  };
}

/** All Transtiberim and Insula Tiberina AD 320 monumental buildings, workshops, gates and Aurelian Wall segments. */
export function buildTranstiberimMonuments(proj: CityProjection): RawBuilding[] {
  const at = (lat: number, lon: number): P => proj.project(lat, lon);
  const rect = (
    lat: number, lon: number, w: number, d: number, deg: number,
    use: BuildingUse, roof: RoofShape, heightM: number, name: string, status: BuildingStatus,
  ): RawBuilding => {
    const [x, z] = at(lat, lon);
    return { rings: [rectRing(x, z, w, d, deg)], use, roof, heightM, year: 320, name, status };
  };
  const court = (
    lat: number, lon: number, w: number, d: number, wing: number, deg: number,
    use: BuildingUse, roof: RoofShape, heightM: number, name: string, status: BuildingStatus,
  ): RawBuilding => {
    const [x, z] = at(lat, lon);
    return { rings: courtyardRings(x, z, w, d, wing, deg), use, roof, heightM, year: 320, name, status };
  };

  // Transtiberim Aurelian Wall Janiculum wedge vertices (Lanciani Tavole 20, 27, 33, 34).
  const wBankN = [41.89202, 12.47030] as const;
  const wSeptimiana = [41.89224, 12.46761] as const;
  const wCorsini = [41.88985, 12.46605] as const;
  const wAurelia = [41.88844, 12.46151] as const;
  const wSpada = [41.88740, 12.46580] as const;
  const wNemusBend = [41.88535, 12.47305] as const;
  const wPortuensis = [41.88394, 12.47399] as const;
  const wBankS = [41.88360, 12.47485] as const;

  return [
    // --- Insula Tiberina (Tiber Island): travertine ship prow, Aesculapius sanctuary, Veiovis & Faunus ---
    rect(41.89008, 12.47868, 26, 14, 37, "civic", "flat", 12.0, "Tiber Island Ship Prow", "excavated"),
    rect(41.89036, 12.47818, 32, 18, 37, "church", "gabled", 14.0, "Temple of Aesculapius", "reconstructed"),
    rect(41.89086, 12.47704, 20, 14, 37, "church", "gabled", 12.0, "Temple of Veiovis", "guessed"),
    rect(41.89098, 12.47634, 24, 14, 37, "church", "gabled", 12.5, "Temple of Faunus", "reconstructed"),

    // --- Civic, Religious, Bath and Residential Landmarks of Regio XIV ---
    court(41.88877, 12.47445, 28, 24, 7.0, -12, "civic", "hipped", 11.5, "Excubitorium Cohortis VII Vigilum", "excavated"),
    rect(41.88911, 12.47352, 35, 19, -12, "church", "gabled", 14.5, "Domus San Crisogono", "excavated"),
    rect(41.88920, 12.47120, 36, 26, -12, "civic", "dome", 13.0, "Balnea Ampelidis", "guessed"),
    rect(41.88780, 12.47050, 68, 44, -12, "civic", "flat", 4.0, "Naumachia Augusti", "reconstructed"),
    rect(41.88439, 12.46558, 32, 20, 15, "church", "gabled", 10.5, "Sanctuary of the Syrian Gods", "excavated"),

    // --- Industrial Workshops, Watermills, Aqueduct and Riverfront Wine Warehouses ---
    rect(41.88785, 12.47555, 32, 24, -12, "works", "hipped", 9.5, "Coriaria Septimiana", "excavated"),
    rect(41.88860, 12.46380, 36, 24, 12, "works", "gabled", 10.5, "Janiculum Watermills", "excavated"),
    rect(41.88846, 12.46292, 76, 6.5, -10, "civic", "flat", 12.0, "Aqua Traiana", "excavated"),
    court(41.89348, 12.46835, 52, 30, 9.0, 40, "works", "hipped", 12.5, "Cellae Vinariae Novae", "excavated"),

    // --- Flagship Transtiberim Insulae & Riverfront Domus (households anchored with bespoke exteriors) ---
    rect(41.88742, 12.47598, 30, 22, -12, "house", "flat", 18.0, "Insula Santa Cecilia", "excavated"),
    court(41.88815, 12.47420, 34, 26, 7.5, -12, "house", "hipped", 17.5, "Transtiberim Commercial Insulae", "attested_fur"),
    court(41.89455, 12.46692, 38, 24, 6.2, 40, "house", "hipped", 10.2, "Casa della Farnesina", "excavated"),

    // --- Aurelian Wall Transtiberim Gates (AD 275 Aurelianic / AD 312 Maxentian phase) ---
    rect(wSeptimiana[0], wSeptimiana[1], 24, 14, -16, "civic", "flat", 16.0, "Porta Septimiana", "excavated"),
    rect(wAurelia[0], wAurelia[1], 24, 14, 72, "civic", "flat", 16.0, "Porta Aurelia", "reconstructed"),
    rect(wPortuensis[0], wPortuensis[1], 28, 15, 34, "civic", "flat", 16.5, "Porta Portuensis", "reconstructed"),

    // --- Aurelian Wall Transtiberim Janiculum Circuit (continuous 3.6 m brick curtain with 29.6 m towers) ---
    wallSegment(proj, wBankN[0], wBankN[1], wSeptimiana[0], wSeptimiana[1], 0, 14, "Aurelian Wall North Bank", "excavated"),
    wallSegment(proj, wSeptimiana[0], wSeptimiana[1], wCorsini[0], wCorsini[1], 14, 1.1, "Aurelian Wall Corsini Slope", "excavated"),
    wallSegment(proj, wCorsini[0], wCorsini[1], wAurelia[0], wAurelia[1], 1.1, 14, "Aurelian Wall Janiculum North", "excavated"),
    wallSegment(proj, wAurelia[0], wAurelia[1], wSpada[0], wSpada[1], 14, 1.1, "Aurelian Wall Janiculum South", "excavated"),
    wallSegment(proj, wSpada[0], wSpada[1], wNemusBend[0], wNemusBend[1], 1.1, 1.1, "Aurelian Wall Nemus Slope", "excavated"),
    wallSegment(proj, wNemusBend[0], wNemusBend[1], wPortuensis[0], wPortuensis[1], 1.1, 16, "Aurelian Wall Portuensis West", "excavated"),
    wallSegment(proj, wPortuensis[0], wPortuensis[1], wBankS[0], wBankS[1], 16, 0, "Aurelian Wall Portuensis Tiber", "reconstructed"),
  ];
}
