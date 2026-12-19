// Attested AD 320 Aventine, Emporium, Testaccio and Piscina Publica (Regiones XII and XIII) monuments,
// imperial baths, river port, granaries, temples, mithraea, senatorial domus, flagship insula, Servian Wall
// remnants, and the pre-Honorian southern Aurelian Wall circuit and gates (Porta Ostiensis and Porta Ardeatina).
// Coordinates calibrated on Public Domain Lanciani FUR plates (Tavole 34, 35, 40, 41, 42, 44, 45, 46),
// Pleiades CC BY 3.0, and SITAR sitar:forma_urbis CC BY-SA 4.0.
import type { CityProjection } from "@noopolis/model";
import {
  CITY_UNIT, type BuildingStatus, type BuildingUse, type RoofShape,
} from "../src/worlds/engines/street/layout/city-map-format.ts";
import type { P } from "./city-map-geometry.ts";
import { courtyardRings, ellipseRing, rectRing, type RawBuilding } from "./city-map-bake-rome-monuments.ts";

/** Linear wall segment between two WGS84 endpoints, trimmed clear of gates, corners and the Pyramid of Cestius. */
function wallSegment(
  proj: CityProjection,
  aLat: number,
  aLon: number,
  bLat: number,
  bLon: number,
  trimStartM: number,
  trimEndM: number,
  thicknessM: number,
  heightM: number,
  use: BuildingUse,
  name: string,
  status: BuildingStatus,
): RawBuilding {
  const [ax, az] = proj.project(aLat, aLon);
  const [bx, bz] = proj.project(bLat, bLon);
  const dx = bx - ax, dz = bz - az;
  const totalM = Math.hypot(dx, dz) * CITY_UNIT;
  const ux = dx / (totalM / CITY_UNIT), uz = dz / (totalM / CITY_UNIT);
  const lenM = Math.max(10, totalM - trimStartM - trimEndM);
  const shiftM = (trimStartM - trimEndM) * 0.5;
  const cx = (ax + bx) * 0.5 + ux * (shiftM / CITY_UNIT);
  const cz = (az + bz) * 0.5 + uz * (shiftM / CITY_UNIT);
  const deg = (Math.atan2(dz, dx) * 180) / Math.PI;
  return {
    rings: [rectRing(cx, cz, lenM, thicknessM, deg)],
    use,
    roof: "flat",
    heightM,
    year: 320,
    name,
    status,
  };
}

/** All Regiones XII and XIII AD 320 monuments, horrea, temples, baths, domus, gates and fortification walls. */
export function buildAventineMonuments(proj: CityProjection): RawBuilding[] {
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

  // True AD 320 southern Aurelian Wall vertices traced on Lanciani Tavole 44, 45, 46 (black MVRI VRBIS line).
  // Pre-Honorian AD 275-320 curtain height 7.5 m; straight pre-1538 line east of Porta Ardeatina (zero Sangallo bastion).
  // Whether Maxentius raised the curtain before AD 320 is disputed, so the 7.5 m height is a reconstruction.
  const wTiber = [41.87255, 12.47242] as const;
  const wCampoBoario = [41.87342, 12.47517] as const;
  const wTestaccioS = [41.87417, 12.47671] as const;
  const wProtestant = [41.87549, 12.47884] as const;
  const wCestius = [41.87642, 12.48084] as const;
  const wOstiensis = [41.87665, 12.48143] as const;
  const wGiotto = [41.87641, 12.48487] as const;
  const wSerLupi = [41.87659, 12.48629] as const;
  const wSalient = [41.87778, 12.48813] as const;
  const wVignaCav = [41.87593, 12.49049] as const;
  const wArdeatina = [41.87418, 12.49253] as const;
  const wPreSangallo = [41.87380, 12.49492] as const;
  const wPosternE = [41.87329, 12.49729] as const;
  const wEastEdge = [41.87325, 12.49840] as const;

  const [testX, testZ] = at(41.87605, 12.47542);

  return [
    // --- Regio XII (Piscina Publica): Baths of Caracalla, Mithraeum, Buried Vigna Guidi, Lesser Aventine ---
    // Footprint 220 x 138 m holds both the 220 x 114 m central bath block and its projecting 35 m circular domed Caldarium.
    rect(41.87928, 12.49308, 220, 138, 42, "civic", "dome", 38.0, "Baths of Caracalla", "excavated"),
    rect(41.87792, 12.49142, 185, 34, 42, "civic", "flat", 14.0, "Baths of Caracalla Cistern", "excavated"),
    rect(41.87975, 12.49082, 28, 16, 42, "church", "gabled", 8.0, "Mithraeum of the Baths of Caracalla", "excavated"),
    // Domus di Vigna Guidi was demolished and buried under the Caracalla terrace in AD 212; low unoccupied ruin trace only.
    rect(41.87865, 12.49468, 26, 18, 42, "ruin", "flat", 1.4, "Domus di Vigna Guidi", "excavated"),
    court(41.88053, 12.48967, 54, 34, 7.5, 64, "house", "hipped", 11.5, "Domus Cilonis", "reconstructed"),
    rect(41.88108, 12.49048, 30, 20, -26, "church", "gabled", 12.0, "Temple of Bona Dea Subsaxana", "reconstructed"),
    rect(41.87860, 12.48564, 50, 38, -32, "civic", "hipped", 11.5, "Castra Cohortis IV Vigilum", "reconstructed"),
    rect(41.87933, 12.48848, 18, 8, 48, "civic", "flat", 9.0, "Porta Naevia", "reconstructed"),
    wallSegment(proj, 41.88036, 12.48387, 41.88136, 12.48553, 0, 0, 4.5, 6.5, "ruin", "Servian Wall Piazza Albania", "reconstructed"),
    wallSegment(proj, 41.88182, 12.48882, 41.88055, 12.48914, 0, 0, 4.5, 6.0, "ruin", "Servian Wall Santa Balbina", "reconstructed"),

    // --- Regio XIII (Emporium, Testaccio and Tiber Port): Quays, Warehouses, Amphora Mound, Pyramid, Insula ---
    rect(41.88095, 12.47274, 142, 18, -43.8, "works", "flat", 8.5, "Emporium River Port", "excavated"),
    rect(41.88015, 12.47360, 410, 58, -45, "works", "flat", 15.5, "Porticus Aemilia", "excavated"),
    rect(41.87945, 12.47575, 150, 175, -32, "works", "hipped", 13.5, "Horrea Galbana", "attested_fur"),
    rect(41.87785, 12.47295, 92, 68, -38, "works", "hipped", 13.0, "Horrea Lolliana", "attested_fur"),
    // Monte Testaccio amphora-sherd hill: the footprint spans the surveyed DTM mound (reaches ~30 m above the Emporium plain), kept free of housing.
    { rings: [ellipseRing(testX, testZ, 75, 88, 12, 24)], use: "ruin", roof: "flat", heightM: 10.0, year: 320, name: "Monte Testaccio", status: "excavated" },
    rect(wCestius[0], wCestius[1], 29.6, 29.6, 27, "civic", "flat", 36.4, "Pyramid of Gaius Cestius", "excavated"),
    rect(41.88208, 12.47708, 14, 6.5, -22, "civic", "flat", 9.5, "Arco di San Lazzaro", "excavated"),
    rect(41.88115, 12.47655, 32, 22, -22, "house", "flat", 18.0, "Insula Emporii", "reconstructed"),

    // --- Regio XIII (Greater Aventine Summit & Slopes): Federal Temples, Baths, Mithraeum, Aristocratic Domus ---
    rect(41.88368, 12.48078, 56, 36, -38, "church", "gabled", 21.0, "Temple of Diana Aventina", "reconstructed"),
    rect(41.88392, 12.48185, 34, 22, -38, "church", "gabled", 15.5, "Temple of Minerva Aventina", "attested_fur"),
    rect(41.88451, 12.47976, 34, 20, -45, "church", "gabled", 16.0, "Temple of Juno Regina Aventina", "reconstructed"),
    rect(41.88810, 12.48192, 32, 24, -16, "church", "gabled", 17.5, "Temple of Ceres, Liber and Libera", "reconstructed"),
    rect(41.88505, 12.48378, 28, 16, 31, "church", "gabled", 14.5, "Temple of Mercury", "reconstructed"),
    rect(41.88240, 12.48040, 22.6, 12, -38, "church", "gabled", 9.0, "Dolocenum", "excavated"),
    rect(41.88307, 12.48397, 24, 16, 16, "church", "gabled", 8.5, "Mithraeum beneath Santa Prisca", "excavated"),
    rect(41.88304, 12.48127, 68, 36, -38, "civic", "dome", 18.0, "Baths of Decius", "reconstructed"),
    rect(41.88412, 12.48415, 74, 50, 16, "civic", "dome", 19.0, "Baths of Licinius Sura", "attested_fur"),
    court(41.88255, 12.48192, 36, 26, 6.5, -38, "house", "hipped", 11.0, "Privata Traiani", "reconstructed"),
    court(41.88083, 12.48363, 32, 24, 6.5, 20, "house", "hipped", 10.5, "Domus Aventino", "excavated"),
    court(41.88387, 12.48329, 24, 18, 5.5, 16, "house", "hipped", 9.8, "Casa Bellezza", "excavated"),
    rect(41.88547, 12.47938, 22, 9, -38, "civic", "flat", 10.5, "Porta Trigemina", "reconstructed"),

    // --- Southern Aurelian Wall Gates (AD 275-320 pre-Honorian phase: 10.2-10.8 m curtain gatehouse, ~12 m towers) ---
    rect(wOstiensis[0], wOstiensis[1], 26, 14, 18, "civic", "flat", 12.5, "Porta Ostiensis", "reconstructed"),
    rect(wArdeatina[0], wArdeatina[1], 20, 12, 48, "civic", "flat", 11.5, "Porta Ardeatina", "reconstructed"),

    // --- Southern Aurelian Wall Circuit (AD 320 pre-Honorian 7.5 m curtain along Lanciani Tavole 44-46 MVRI VRBIS) ---
    wallSegment(proj, wTiber[0], wTiber[1], wCampoBoario[0], wCampoBoario[1], 0, 2.2, 3.5, 7.5, "civic", "Aurelian Wall Testaccio Tiber", "reconstructed"),
    wallSegment(proj, wCampoBoario[0], wCampoBoario[1], wTestaccioS[0], wTestaccioS[1], 2.2, 2.2, 3.5, 7.5, "civic", "Aurelian Wall Testaccio South", "reconstructed"),
    wallSegment(proj, wTestaccioS[0], wTestaccioS[1], wProtestant[0], wProtestant[1], 2.2, 2.2, 3.5, 7.5, "civic", "Aurelian Wall Testaccio East", "reconstructed"),
    wallSegment(proj, wProtestant[0], wProtestant[1], wCestius[0], wCestius[1], 2.2, 16.5, 3.5, 7.5, "civic", "Aurelian Wall Cestius West", "reconstructed"),
    wallSegment(proj, wCestius[0], wCestius[1], wOstiensis[0], wOstiensis[1], 16.5, 14.5, 3.5, 7.5, "civic", "Aurelian Wall Cestius East", "reconstructed"),
    wallSegment(proj, wOstiensis[0], wOstiensis[1], wGiotto[0], wGiotto[1], 14.5, 2.2, 3.5, 7.5, "civic", "Aurelian Wall Ostiensis East", "reconstructed"),
    wallSegment(proj, wGiotto[0], wGiotto[1], wSerLupi[0], wSerLupi[1], 2.2, 2.2, 3.5, 7.5, "civic", "Aurelian Wall San Saba South", "reconstructed"),
    wallSegment(proj, wSerLupi[0], wSerLupi[1], wSalient[0], wSalient[1], 2.2, 2.2, 3.5, 7.5, "civic", "Aurelian Wall Aventine Salient", "reconstructed"),
    wallSegment(proj, wSalient[0], wSalient[1], wVignaCav[0], wVignaCav[1], 2.2, 2.2, 3.5, 7.5, "civic", "Aurelian Wall Vigna Cavalieri", "reconstructed"),
    wallSegment(proj, wVignaCav[0], wVignaCav[1], wArdeatina[0], wArdeatina[1], 2.2, 12.0, 3.5, 7.5, "civic", "Aurelian Wall Ardeatina West", "reconstructed"),
    wallSegment(proj, wArdeatina[0], wArdeatina[1], wPreSangallo[0], wPreSangallo[1], 12.0, 2.2, 3.5, 7.5, "civic", "Aurelian Wall Ardeatina East", "reconstructed"),
    wallSegment(proj, wPreSangallo[0], wPreSangallo[1], wPosternE[0], wPosternE[1], 2.2, 2.2, 3.5, 7.5, "civic", "Aurelian Wall Postern South", "reconstructed"),
    wallSegment(proj, wPosternE[0], wPosternE[1], wEastEdge[0], wEastEdge[1], 2.2, 0, 3.5, 7.5, "civic", "Aurelian Wall Appia Approach", "reconstructed"),
  ];
}
