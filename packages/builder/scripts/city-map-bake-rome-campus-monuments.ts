// Attested AD 320 Campus Martius (Regio IX Circus Flaminius + western Regio VII Via Lata) monuments, temples,
// baths, theatres, stadium, porticoes, columns, arches, horrea, workshops and flagship insulae.
// Coordinates and dimensions come directly from packages/builder/scripts/rome-sources/ (Pleiades CC BY 3.0,
// Lanciani FUR PD, OSM coordinates ODbL 1.0, Notitia PD, published archaeological surveys). Zero SITAR geometry.
import type { CityProjection } from "@noopolis/model";
import type { BuildingUse, RoofShape } from "../src/worlds/engines/street/layout/city-map-format.ts";
import type { P } from "./city-map-geometry.ts";
import {
  circusRing, courtyardRings, ellipseRing, rectRing, theatreRing, type RawBuilding,
} from "./city-map-bake-rome-monuments.ts";

/** All Campus Martius AD 320 buildings (monuments, temples, baths, venues, horrea, workshops, flagship insulae). */
export function buildCampusMartiusMonuments(proj: CityProjection): RawBuilding[] {
  const at = (lat: number, lon: number): P => proj.project(lat, lon);
  const rect = (
    lat: number, lon: number, w: number, d: number, deg: number,
    use: BuildingUse, roof: RoofShape, heightM: number, name: string,
  ): RawBuilding => {
    const [x, z] = at(lat, lon);
    return { rings: [rectRing(x, z, w, d, deg)], use, roof, heightM, year: 320, name };
  };
  const court = (
    lat: number, lon: number, w: number, d: number, wing: number, deg: number,
    use: BuildingUse, roof: RoofShape, heightM: number, name: string,
  ): RawBuilding => {
    const [x, z] = at(lat, lon);
    return { rings: courtyardRings(x, z, w, d, wing, deg), use, roof, heightM, year: 320, name };
  };
  const round = (
    lat: number, lon: number, r: number, use: BuildingUse, roof: RoofShape, heightM: number, name: string, sides = 24,
  ): RawBuilding => {
    const [x, z] = at(lat, lon);
    return { rings: [ellipseRing(x, z, r, r, 0, sides)], use, roof, heightM, year: 320, name };
  };

  const [stadX, stadZ] = at(41.89889, 12.47310);
  const [odeumX, odeumZ] = at(41.89675, 12.47370);
  const [pompX, pompZ] = at(41.89517, 12.47375);
  const [balbX, balbZ] = at(41.89410, 12.47852);

  return [
    // --- Central Campus Martius: Pantheon, Basilica of Neptune, Baths of Agrippa & Nero, Saepta, Iseum ---
    // Pantheon rotunda (56 m outer drum) + north octastyle pronaos aligned N-S (Pleiades 128044615; Lanciani Tav. 15).
    rect(41.89861, 12.47683, 56, 72, 0, "church", "dome", 43.3, "Pantheon"),
    rect(41.89820, 12.47679, 45, 19, 0, "civic", "gabled", 24, "Basilica Neptuni"),
    rect(41.89693, 12.47700, 112, 86, 0, "civic", "dome", 26, "Thermae Agrippae"),
    // Stagnum Agrippae landscaped ornamental pool & Euripus canal west of Baths of Agrippa (Lanciani Tav. 15).
    rect(41.89750, 12.47480, 134, 62, 0, "civic", "flat", 3, "Stagnum Agrippae"),
    // Baths of Nero / Severus Alexander (Thermae Alexandrinae) spanning between Stadium of Domitian and Pantheon (Lanciani Tav. 15).
    rect(41.89896, 12.47498, 176, 114, 0, "civic", "dome", 28, "Thermae Alexandrinae"),
    // Saepta Julia (Porticus Argonautarum west, Porticus Meleagri east) flanking Pantheon and Iseum.
    court(41.89840, 12.47758, 52, 224, 10, 0, "civic", "hipped", 14, "Saepta Julia"),
    round(41.89805, 12.47802, 9.5, "church", "dome", 16, "Temple of Minerva Chalcidica", 18),
    // Iseum & Serapeum Campense (tripartite Egyptian sanctuary) + inner Ramses II obelisk monument in courtyard.
    court(41.89798, 12.47856, 56, 206, 11, 0, "church", "hipped", 15, "Iseum Campense"),
    rect(41.89815, 12.47856, 10, 10, 0, "civic", "flat", 10, "Obelisks of the Iseum"),

    // --- Spectacle Core: Stadium & Odeum of Domitian, Theatre & Porticus of Pompey, Theatre & Crypta of Balbus ---
    // Stadium of Domitian (Piazza Navona): 275 x 106.5 m U-shape, sphendone north (-90 deg bearing CW from East).
    { rings: [circusRing(stadX, stadZ, 272, 105, -90)], use: "civic", roof: "flat", heightM: 30, year: 320, name: "Stadium of Domitian" },
    { rings: [theatreRing(odeumX, odeumZ, 48, 90, 18)], use: "civic", roof: "dome", heightM: 24, year: 320, name: "Odeum of Domitian" },
    // Theatre of Pompey (150 m diam cavea west, Temple of Venus Victrix at apex, scaena east facing Porticus Pompei).
    { rings: [theatreRing(pompX, pompZ, 74, -90, 20)], use: "civic", roof: "flat", heightM: 45, year: 320, name: "Theatre of Pompey" },
    court(41.89518, 12.47536, 162, 128, 14, 0, "civic", "hipped", 14, "Porticus Pompei"),
    rect(41.89535, 12.47644, 16, 20, 0, "civic", "gabled", 14, "Curia Pompei"),
    rect(41.89618, 12.47503, 94, 36, 0, "civic", "flat", 15, "Diribitorium"),
    rect(41.89677, 12.47554, 62, 44, 0, "civic", "hipped", 13, "Porticus of Bonus Eventus"),

    // --- Sacred Area of Largo di Torre Argentina (Temples A, B, C, D) ---
    rect(41.89565, 12.47679, 25.5, 15.5, 0, "church", "gabled", 14, "Largo Argentina Temple A"),
    round(41.89537, 12.47686, 9.6, "church", "dome", 16, "Largo Argentina Temple B", 20),
    rect(41.89515, 12.47677, 30.5, 16.5, 0, "church", "gabled", 15, "Largo Argentina Temple C"),
    rect(41.89495, 12.47670, 36, 21.5, 0, "church", "gabled", 17, "Largo Argentina Temple D"),

    // --- Porticus Minucia Frumentaria, Temple of the Nymphs, Theatre & Crypta of Balbus, Divorum ---
    court(41.89522, 12.47886, 108, 86, 12, 0, "civic", "hipped", 13, "Porticus Minucia Frumentaria"),
    rect(41.89522, 12.47886, 32, 20, 0, "church", "gabled", 15, "Temple of the Nymphs"),
    { rings: [theatreRing(balbX, balbZ, 42, -90, 16)], use: "civic", roof: "flat", heightM: 25, year: 320, name: "Theatre of Balbus" },
    court(41.89410, 12.47940, 74, 64, 10, 0, "civic", "hipped", 13, "Crypta Balbi"),
    court(41.89606, 12.48032, 62, 174, 11, 8, "church", "hipped", 15, "Divorum"),

    // --- Circus Flaminius Monuments: Apollo Sosianus, Bellona, Twin Temples in Porticus Octaviae, Philippi, Holitorium ---
    rect(41.89278, 12.47964, 20, 34, -24, "church", "gabled", 19, "Temple of Apollo Sosianus"),
    rect(41.89268, 12.47998, 20, 33, -24, "church", "gabled", 18, "Temple of Bellona"),
    rect(41.89270, 12.47876, 22, 34, -24, "church", "gabled", 17, "Temple of Jupiter Stator"),
    rect(41.89282, 12.47840, 18, 32, -24, "church", "gabled", 16, "Temple of Juno Regina"),
    court(41.89322, 12.47730, 82, 68, 11, -24, "church", "hipped", 14, "Porticus Philippi"),
    // Forum Holitorium: three parallel Republican temples (Janus, Juno Sospita, Spes) on one podium complex.
    rect(41.89140, 12.48018, 38, 24, -20, "church", "gabled", 15, "Forum Holitorium Temples"),

    // --- Northern Campus Martius: Hadrianeum, Matidia, Columns, Horologium, Ara Pacis, Mausolea ---
    rect(41.89976, 12.47942, 86, 72, 8, "church", "gabled", 24, "Hadrianeum"),
    rect(41.89972, 12.47825, 62, 50, 8, "church", "gabled", 19, "Temple of Diva Matidia"),
    rect(41.90085, 12.47999, 26, 26, 8, "civic", "flat", 42, "Column of Marcus Aurelius"),
    court(41.90065, 12.47867, 34, 34, 5, 8, "civic", "flat", 21, "Column of Antoninus Pius"),
    rect(41.90200, 12.47905, 72, 58, 10, "civic", "hipped", 12, "Porticus Europae"),
    rect(41.90323, 12.47812, 16, 16, 10, "civic", "flat", 30, "Horologium Augusti"),
    rect(41.90284, 12.47909, 16, 15, 10, "church", "flat", 7, "Ara Pacis Augustae"),
    round(41.90600, 12.47641, 43.5, "civic", "dome", 44, "Mausoleum of Augustus", 28),
    court(41.90560, 12.47740, 34, 34, 5, 10, "civic", "flat", 7, "Ustrinum Domus Augustae"),
    // Extra-mural visual anchor across Pons Aelius (Castel Sant'Angelo).
    rect(41.90320, 12.46636, 86, 86, 0, "civic", "dome", 48, "Mausoleum of Hadrian"),

    // --- Western Campus Martius, Tiber Bend, Via Lata Arches, Athenaeum, Tombs ---
    court(41.89704, 12.47194, 62, 50, 11, -18, "civic", "hipped", 12, "Stabula Quattuor Factionum"),
    rect(41.89652, 12.47160, 10, 8, -18, "civic", "flat", 8, "Tomb of Aulus Hirtius"),
    rect(41.89950, 12.46680, 18, 16, -24, "church", "flat", 6, "Tarentum Altar"),
    // Ruined travertine piers of Pons Neronianus standing in the Tiber channel (collapsed by AD 320).
    rect(41.90090, 12.46380, 56, 10, -28, "ruin", "flat", 7, "Pons Neronianus Piers"),
    // Triumphal arches spanning Via Lata (Arcus Novus of Diocletian AD 293, Arch of Claudius carrying Aqua Virgo).
    rect(41.89811, 12.48131, 15, 7, 14, "civic", "flat", 16, "Arcus Novus of Diocletian"),
    rect(41.90015, 12.48075, 15, 7, 14, "civic", "flat", 16, "Arch of Claudius"),
    rect(41.89586, 12.48324, 46, 30, 18, "civic", "gabled", 18, "Athenaeum of Hadrian"),
    rect(41.89523, 12.48320, 8, 6, 18, "civic", "gabled", 9, "Tomb of Bibulus"),

    // --- Attested Campus Martius Workshops, Horrea and Flagship Multi-Storey Insulae ---
    rect(41.90118, 12.47110, 72, 44, -18, "works", "hipped", 10, "Tor di Nona Marble Yards"),
    rect(41.89098, 12.47936, 22, 16, -20, "shop", "hipped", 12, "Fullonica Teatro di Marcello"),
    rect(41.89293, 12.47346, 45, 34, -22, "works", "hipped", 17, "Horrea San Paolo alla Regola"),
    rect(41.89815, 12.48092, 40, 26, 14, "works", "hipped", 15, "Horrea Santa Maria in Via Lata"),
    // Multi-storey brick insulae (use: "house" so they resolve to roman-insula & flagship interior plans).
    rect(41.89412, 12.48225, 22, 16, 18, "house", "flat", 19.5, "Insula dell'Ara Coeli"),
    rect(41.89440, 12.48195, 22, 16, 18, "house", "gabled", 18.5, "Insula Via Giulio Romano"),
    court(41.89750, 12.48010, 32, 26, 8, 14, "house", "hipped", 18.0, "Via Lata Courtyard Insula"),
    rect(41.90043, 12.48410, 28, 22, 14, "house", "hipped", 16.5, "Vicus Caprarius Insula"),
  ];
}
