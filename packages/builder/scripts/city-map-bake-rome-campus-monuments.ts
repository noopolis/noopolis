// Attested AD 320 Campus Martius (Regio IX Circus Flaminius + western Regio VII Via Lata) monuments, temples,
// baths, theatres, stadium, porticoes, columns, arches, horrea, workshops and flagship insulae.
// Coordinates and dimensions come directly from packages/builder/scripts/rome-sources/ (Pleiades CC BY 3.0,
// Lanciani FUR PD, OSM coordinates ODbL 1.0, Notitia PD, SITAR CC BY-SA 4.0 cross-checks, published surveys).
import type { CityProjection } from "@noopolis/model";
import type { BuildingStatus, BuildingUse, RoofShape } from "../src/worlds/engines/street/layout/city-map-format.ts";
import type { P } from "./city-map-geometry.ts";
import {
  circusRing, courtyardRings, ellipseRing, pantheonRing, rectRing, theatreRingAtCentroid, type RawBuilding,
} from "./city-map-bake-rome-monuments.ts";

/** All Campus Martius AD 320 buildings (monuments, temples, baths, venues, horrea, workshops, flagship insulae). */
export function buildCampusMartiusMonuments(proj: CityProjection): RawBuilding[] {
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
  const round = (
    lat: number, lon: number, r: number, use: BuildingUse, roof: RoofShape, heightM: number, name: string,
    status: BuildingStatus, sides = 24,
  ): RawBuilding => {
    const [x, z] = at(lat, lon);
    return { rings: [ellipseRing(x, z, r, r, 0, sides)], use, roof, heightM, year: 320, name, status };
  };

  const [panthX, panthZ] = at(41.89861, 12.47683);
  const [stadX, stadZ] = at(41.89889, 12.47310);
  const [odeumX, odeumZ] = at(41.89675, 12.47370);
  const [pompX, pompZ] = at(41.89525, 12.47380);
  const [balbX, balbZ] = at(41.89438, 12.47860);

  return [
    // --- Central Campus Martius: Pantheon rotunda + pronaos, Forecourt colonnade, Basilica Neptuni, Baths, Saepta, Iseum ---
    // Pantheon composite rotunda (55.2 m outer drum) + projecting 34 m north pronaos (Pleiades 128044615; Lanciani Tav. 15).
    { rings: [pantheonRing(panthX, panthZ)], use: "church", roof: "dome", heightM: 43.3, year: 320, name: "Pantheon", status: "excavated" },
    // Pantheon Forecourt flanking marble colonnades and north triumphal arch (110 x 60 m; Lanciani Tav. 15).
    court(41.89955, 12.47683, 60, 110, 6.5, 0, "civic", "hipped", 11, "Pantheon Forecourt Colonnade", "excavated"),
    rect(41.89820, 12.47679, 45, 19, 0, "civic", "gabled", 24, "Basilica Neptuni", "excavated"),
    rect(41.89693, 12.47672, 100, 86, 0, "civic", "dome", 26, "Thermae Agrippae", "attested_fur"),
    // Stagnum Agrippae landscaped ornamental pool & Euripus canal west of Baths of Agrippa (Lanciani Tav. 15).
    rect(41.89750, 12.47480, 134, 62, 0, "civic", "flat", 3, "Stagnum Agrippae", "reconstructed"),
    // Baths of Nero / Severus Alexander (Thermae Alexandrinae) between Stadium of Domitian and Pantheon (Lanciani Tav. 15).
    rect(41.89896, 12.47492, 176, 114, 0, "civic", "dome", 28, "Thermae Alexandrinae", "excavated"),
    // Saepta Julia at full 310 x 120 m (Porticus Argonautarum west, Porticus Meleagri east; Severan FUR / Gatti).
    court(41.89818, 12.47808, 120, 310, 12, 0, "civic", "hipped", 14, "Saepta Julia", "attested_fur"),
    round(41.89655, 12.47898, 9.2, "church", "dome", 16, "Temple of Minerva Chalcidica", "attested_fur", 18),
    // Iseum & Serapeum Campense at full 220 x 70 m (tripartite Egyptian sanctuary) + inner Ramses II obelisks.
    court(41.89795, 12.47930, 70, 220, 11, 0, "church", "hipped", 15, "Iseum Campense", "attested_fur"),
    rect(41.89815, 12.47930, 10, 10, 0, "civic", "flat", 10, "Obelisks of the Iseum", "excavated"),

    // --- Spectacle Core: Stadium & Odeum of Domitian, Theatre & Porticus of Pompey, Theatre & Crypta of Balbus ---
    // Stadium of Domitian (Piazza Navona): 275 x 106.5 m U-shape, sphendone north (-90 deg bearing CW from East).
    { rings: [circusRing(stadX, stadZ, 272, 105, -90)], use: "civic", roof: "flat", heightM: 30, year: 320, name: "Stadium of Domitian", status: "excavated" },
    // Odeum of Domitian: curved cavea facing NNW (Palazzo Massimo curve along Corso Vittorio; bearing -20 deg).
    { rings: [theatreRingAtCentroid(odeumX, odeumZ, 48, -20, 18)], use: "civic", roof: "dome", heightM: 24, year: 320, name: "Odeum of Domitian", status: "excavated" },
    // Theatre of Pompey: centroid on Pleiades/OSM point, curved cavea west, scaena east facing Porticus Pompei.
    { rings: [theatreRingAtCentroid(pompX, pompZ, 72, -90, 20)], use: "civic", roof: "flat", heightM: 45, year: 320, name: "Theatre of Pompey", status: "excavated" },
    court(41.89522, 12.47533, 148, 128, 14, 0, "civic", "hipped", 14, "Porticus Pompei", "attested_fur"),
    rect(41.89535, 12.47644, 16, 20, 0, "civic", "gabled", 14, "Curia Pompei", "excavated"),
    rect(41.89618, 12.47503, 120, 43, 0, "civic", "flat", 15, "Diribitorium", "reconstructed"),
    rect(41.89677, 12.47554, 62, 44, 0, "civic", "hipped", 13, "Porticus of Bonus Eventus", "excavated"),

    // --- Sacred Area of Largo di Torre Argentina (Temples A, B, C, D) ---
    rect(41.89565, 12.47679, 25.5, 15.5, 0, "church", "gabled", 14, "Largo Argentina Temple A", "excavated"),
    round(41.89537, 12.47686, 9.6, "church", "dome", 16, "Largo Argentina Temple B", "excavated", 20),
    rect(41.89515, 12.47677, 30.5, 16.5, 0, "church", "gabled", 15, "Largo Argentina Temple C", "excavated"),
    rect(41.89495, 12.47670, 36, 21.5, 0, "church", "gabled", 17, "Largo Argentina Temple D", "excavated"),

    // --- Porticus Minucia Frumentaria, Temple of the Nymphs, Theatre & Crypta of Balbus, Divorum ---
    court(41.89542, 12.47896, 142, 108, 12, 0, "civic", "hipped", 13, "Porticus Minucia Frumentaria", "excavated"),
    rect(41.89542, 12.47896, 32, 20, 0, "church", "gabled", 15, "Temple of the Nymphs", "excavated"),
    { rings: [theatreRingAtCentroid(balbX, balbZ, 40, -90, 16)], use: "civic", roof: "flat", heightM: 25, year: 320, name: "Theatre of Balbus", status: "excavated" },
    court(41.89438, 12.47944, 84, 68, 10, 0, "civic", "hipped", 13, "Crypta Balbi", "excavated"),
    court(41.89606, 12.48038, 62, 174, 11, 8, "church", "hipped", 15, "Divorum", "attested_fur"),

    // --- Circus Flaminius Monuments: Apollo Sosianus, Bellona, Twin Temples in Porticus Octaviae, Philippi, Holitorium ---
    rect(41.89250, 12.47955, 20, 34, -24, "church", "gabled", 19, "Temple of Apollo Sosianus", "excavated"),
    rect(41.89244, 12.47992, 20, 33, -24, "church", "gabled", 18, "Temple of Bellona", "excavated"),
    rect(41.89270, 12.47876, 22, 34, -24, "church", "gabled", 17, "Temple of Jupiter Stator", "attested_fur"),
    rect(41.89282, 12.47840, 18, 32, -24, "church", "gabled", 16, "Temple of Juno Regina", "excavated"),
    court(41.89322, 12.47730, 82, 68, 11, -24, "church", "hipped", 14, "Porticus Philippi", "attested_fur"),
    // Forum Holitorium: three parallel Republican temples (Janus, Juno Sospita, Spes) on one podium complex.
    rect(41.89140, 12.48018, 38, 24, -20, "church", "gabled", 15, "Forum Holitorium Temples", "excavated"),

    // --- Northern Campus Martius: Hadrianeum, Matidia, Columns, Horologium, Ara Pacis, Mausolea ---
    rect(41.89976, 12.47942, 86, 72, 8, "church", "gabled", 24, "Hadrianeum", "excavated"),
    rect(41.89982, 12.47825, 62, 48, 8, "church", "gabled", 19, "Temple of Diva Matidia", "excavated"),
    rect(41.90085, 12.47999, 26, 26, 8, "civic", "flat", 42, "Column of Marcus Aurelius", "excavated"),
    court(41.90065, 12.47867, 34, 34, 5, 8, "civic", "flat", 21, "Column of Antoninus Pius", "excavated"),
    rect(41.90200, 12.47905, 72, 58, 10, "civic", "hipped", 12, "Porticus Europae", "guessed"),
    rect(41.90323, 12.47812, 16, 16, 10, "civic", "flat", 30, "Horologium Augusti", "excavated"),
    rect(41.90284, 12.47909, 16, 15, 10, "church", "flat", 7, "Ara Pacis Augustae", "excavated"),
    round(41.90600, 12.47641, 43.5, "civic", "dome", 44, "Mausoleum of Augustus", "excavated", 28),
    court(41.90560, 12.47740, 34, 34, 5, 10, "civic", "flat", 7, "Ustrinum Domus Augustae", "excavated"),
    // Extra-mural visual anchor across Pons Aelius (Castel Sant'Angelo).
    rect(41.90320, 12.46636, 86, 86, 0, "civic", "dome", 48, "Mausoleum of Hadrian", "excavated"),

    // --- Western Campus Martius, Tiber Bend, Via Lata Arches, Athenaeum, Tombs ---
    court(41.89704, 12.47194, 62, 50, 11, -18, "civic", "hipped", 12, "Stabula Quattuor Factionum", "reconstructed"),
    rect(41.89652, 12.47160, 10, 8, -18, "civic", "flat", 8, "Tomb of Aulus Hirtius", "excavated"),
    rect(41.89950, 12.46680, 18, 16, -24, "church", "flat", 6, "Tarentum Altar", "excavated"),
    // Ruined travertine piers of Pons Neronianus standing in the Tiber channel (collapsed by AD 320).
    rect(41.90090, 12.46380, 56, 10, -28, "ruin", "flat", 7, "Pons Neronianus Piers", "excavated"),
    // Triumphal arches spanning Via Lata (Arcus Novus of Diocletian AD 293, Arch of Claudius carrying Aqua Virgo).
    rect(41.89811, 12.48131, 15, 7, 14, "civic", "flat", 16, "Arcus Novus of Diocletian", "excavated"),
    rect(41.90015, 12.48075, 15, 7, 14, "civic", "flat", 16, "Arch of Claudius", "excavated"),
    rect(41.89586, 12.48324, 46, 30, 18, "civic", "gabled", 18, "Athenaeum of Hadrian", "excavated"),
    rect(41.89523, 12.48320, 8, 6, 18, "civic", "gabled", 9, "Tomb of Bibulus", "excavated"),

    // --- Attested Campus Martius Workshops, Horrea and Flagship Multi-Storey Insulae ---
    // Tor di Nona Marble Yards directly on the Tiber left bank quay (reconstructed yard plan, Lanciani Tav. 14).
    rect(41.90211, 12.47133, 72, 38, -18, "works", "hipped", 10, "Tor di Nona Marble Yards", "reconstructed"),
    rect(41.89098, 12.47936, 22, 16, -20, "shop", "hipped", 12, "Fullonica Teatro di Marcello", "reconstructed"),
    rect(41.89293, 12.47346, 45, 34, -22, "works", "hipped", 17, "Horrea San Paolo alla Regola", "excavated"),
    rect(41.89815, 12.48092, 40, 26, 14, "works", "hipped", 15, "Horrea Santa Maria in Via Lata", "excavated"),
    // Multi-storey brick insulae (use: "house" so they resolve to roman-insula & flagship interior plans).
    rect(41.89412, 12.48225, 22, 16, 18, "house", "flat", 19.5, "Insula dell'Ara Coeli", "excavated"),
    rect(41.89440, 12.48195, 22, 16, 18, "house", "gabled", 18.5, "Insula Via Giulio Romano", "excavated"),
    court(41.89750, 12.48025, 32, 26, 8, 14, "house", "hipped", 18.0, "Via Lata Courtyard Insula", "reconstructed"),
    rect(41.90043, 12.48410, 28, 22, 14, "house", "hipped", 16.5, "Vicus Caprarius Insula", "excavated"),
  ];
}
