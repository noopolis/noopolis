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
    rings: [rectRing(cx, cz, lenM, 3.5, deg)],
    use: "civic",
    roof: "flat",
    heightM: 7.5,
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

  // True AD 320 Aurelian Wall Janiculum circuit traced on Lanciani Tavole 20, 27, 33, 34 (black MVRI VRBIS line)
  // down to ancient Porta Portuensis (~510 m SSW of 1644 Porta Portese, Pleiades 591390532 / Richmond 1930).
  const wBankN = [41.89202, 12.47030] as const;
  const wSeptimiana = [41.89224, 12.46761] as const;
  const wCorsini = [41.88985, 12.46605] as const;
  const wAurelia = [41.88844, 12.46151] as const;
  const wSpada = [41.88648, 12.46568] as const;
  const wNemusTurn = [41.88433, 12.46901] as const;
  const wSouthTurn = [41.88090, 12.46905] as const;
  const wPortuensis = [41.88055, 12.46980] as const;
  const wBankS = [41.88040, 12.47036] as const;

  return [
    // --- Insula Tiberina (Tiber Island): travertine ship prow, Aesculapius sanctuary, Veiovis & Faunus ---
    rect(41.89008, 12.47868, 26, 14, 37, "civic", "flat", 12.0, "Tiber Island Ship Prow", "excavated"),
    rect(41.89036, 12.47818, 32, 18, 37, "church", "gabled", 14.0, "Temple of Aesculapius", "reconstructed"),
    rect(41.89080, 12.47735, 20, 14, 37, "church", "gabled", 12.0, "Temple of Veiovis", "guessed"),
    rect(41.89103, 12.47625, 20, 12, 37, "church", "gabled", 12.5, "Temple of Faunus", "reconstructed"),

    // --- Civic, Religious, Bath and Residential Landmarks of Regio XIV ---
    rect(41.88877, 12.47445, 28, 24, -12, "civic", "hipped", 11.5, "Excubitorium Cohortis VII Vigilum", "excavated"),
    rect(41.88911, 12.47352, 35, 19, -12, "church", "gabled", 14.5, "Domus San Crisogono", "excavated"),
    rect(41.88920, 12.47120, 36, 26, -12, "civic", "dome", 13.0, "Balnea Ampelidis", "guessed"),
    // Naumachia Augusti in AD 320: dry silted depression with weathered opus reticulatum embankment ruins (no water).
    rect(41.88690, 12.47060, 68, 44, -12, "ruin", "flat", 2.2, "Naumachia Augusti", "guessed"),
    // Lucus Furrinae in AD 320: Antonine/Severan Phase 2 sacred grove shrine (pre-AD 350-363 Phase 3 rebuild).
    rect(41.88439, 12.46558, 32, 20, 15, "church", "gabled", 8.5, "Sanctuary of the Syrian Gods", "reconstructed"),

    // --- Industrial Workshops, Watermills, Aqueduct and Riverfront Wine Warehouses ---
    // Coriaria Septimiana at Lanciani Tav. 28 label (comparative typology; 2013-2016 site lies ~500 m SW).
    rect(41.88820, 12.47680, 28, 22, -12, "works", "hipped", 9.0, "Coriaria Septimiana", "reconstructed"),
    // Janiculum Watermills & Aqua Traiana south of Via Aurelia on Lanciani Tav. 27 MOLINAE / AAR site.
    rect(41.88778, 12.46345, 34, 20, -16, "works", "gabled", 10.0, "Janiculum Watermills", "reconstructed"),
    rect(41.88808, 12.46275, 54, 6.0, 16, "civic", "flat", 11.5, "Aqua Traiana", "excavated"),
    rect(41.89348, 12.46835, 52, 30, 40, "works", "hipped", 12.5, "Cellae Vinariae Novae", "reconstructed"),

    // --- Flagship Transtiberim Insulae & Buried 1st-c. Casa della Farnesina Ruin Trace ---
    rect(41.88742, 12.47598, 30, 22, -12, "house", "flat", 18.0, "Insula Santa Cecilia", "reconstructed"),
    court(41.88815, 12.47420, 34, 26, 7.5, -12, "house", "hipped", 17.5, "Transtiberim Commercial Insulae", "attested_fur"),
    // Augustan Casa della Farnesina was flooded and buried/overbuilt in the 1st c. AD; shown only as low ruin footing.
    rect(41.89440, 12.46665, 34, 20, 40, "ruin", "flat", 2.0, "Casa della Farnesina", "excavated"),

    // --- Aurelian Wall Transtiberim Gates (AD 275 Aurelianic / AD 320 pre-Honorian phase, ~12 m towers) ---
    rect(wSeptimiana[0], wSeptimiana[1], 24, 13, -16, "civic", "flat", 12.0, "Porta Septimiana", "excavated"),
    rect(wAurelia[0], wAurelia[1], 24, 13, 72, "civic", "flat", 12.0, "Porta Aurelia", "reconstructed"),
    rect(wPortuensis[0], wPortuensis[1], 26, 14, 42, "civic", "flat", 12.5, "Porta Portuensis", "reconstructed"),

    // --- Aurelian Wall Transtiberim Janiculum Circuit (AD 320 7.5 m Aurelianic curtain on Lanciani MVRI VRBIS) ---
    wallSegment(proj, wBankN[0], wBankN[1], wSeptimiana[0], wSeptimiana[1], 0, 13, "Aurelian Wall North Bank", "reconstructed"),
    wallSegment(proj, wSeptimiana[0], wSeptimiana[1], wCorsini[0], wCorsini[1], 13, 1.1, "Aurelian Wall Corsini Slope", "excavated"),
    wallSegment(proj, wCorsini[0], wCorsini[1], wAurelia[0], wAurelia[1], 1.1, 13, "Aurelian Wall Janiculum North", "excavated"),
    wallSegment(proj, wAurelia[0], wAurelia[1], wSpada[0], wSpada[1], 13, 1.1, "Aurelian Wall Janiculum South", "reconstructed"),
    wallSegment(proj, wSpada[0], wSpada[1], wNemusTurn[0], wNemusTurn[1], 1.1, 1.1, "Aurelian Wall Nemus Slope", "reconstructed"),
    wallSegment(proj, wNemusTurn[0], wNemusTurn[1], wSouthTurn[0], wSouthTurn[1], 1.1, 1.1, "Aurelian Wall South Straight", "reconstructed"),
    wallSegment(proj, wSouthTurn[0], wSouthTurn[1], wPortuensis[0], wPortuensis[1], 1.1, 14, "Aurelian Wall Portuensis West", "reconstructed"),
    wallSegment(proj, wPortuensis[0], wPortuensis[1], wBankS[0], wBankS[1], 14, 0, "Aurelian Wall Portuensis Tiber", "reconstructed"),
  ];
}
