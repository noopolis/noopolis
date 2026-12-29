// Runtime transcription of the 20 Campus Martius material records in packages/builder/scripts/rome-sources/materials-campus-martius.json.
// Sources: Lancaster (2005), Wilson Jones (2000), Claridge (2010), Packer (1968), Coarelli (2007), LTUR (facts).
// Registered under rome.buildings (without global defaults) so non-Campus Martius Rome and Amsterdam stay unchanged.
import { ancientPaint, type AncientFinish, type AncientPaint, type AncientPalette } from "../../../shared/layout/index.ts";
import { ROME_BRICK_LOOK as B, ROME_MARBLE_LOOK as L, ROME_STONES as S, ROME_TUFF_LOOK as T } from "./skin-rome-landmarks.ts";

type RomePart = "wall" | "facing" | "column" | "floor" | "roof" | "dado" | "trim" | "door" | "fitting";
interface RomeBuildingFinishes {
  palette: AncientPalette;
  parts: Readonly<Partial<Record<RomePart, AncientPaint>>>;
}

const pigments: Record<AncientFinish, string> = {
  basalt: "#4a4640",
  sarno: L.stone,
  greyTuff: T.wall,
  yellowTuff: "#a89268",
  brownTuff: "#a89268",
  incertum: T.stone,
  reticulatum: "#a88464",
  latericium: B.brick,
  whiteMarble: L.marble,
  colouredMarble: S.gialloAntico,
  plaster: S.stucco,
  terracotta: L.roof,
  bronze: S.bronze,
  timber: L.timber,
  limestone: L.stone,
  marbledStucco: S.stucco,
  cocciopesto: "#bc7f66",
  tesserae: "#e6dfd0",
  sectile: L.marble,
};
const paint = (finish: AncientFinish) => ancientPaint(finish, pigments[finish]);

export const romeCampusPalette: AncientPalette = {
  [L.marble]: "whiteMarble",
  [L.wall]: "whiteMarble",
  [L.stone]: "limestone",
  [L.trim]: "limestone",
  [B.brick]: "latericium",
  [B.wall]: "latericium",
  [T.wall]: "greyTuff",
  [T.stone]: "greyTuff",
  [S.stucco]: "plaster",
  [S.stuccoShade]: "plaster",
  [S.gialloAntico]: "whiteMarble",
  [S.porphyry]: "whiteMarble",
  [S.pavonazzetto]: "whiteMarble",
  [S.greyGranite]: "limestone",
  [S.pinkGranite]: "limestone",
  [S.bronze]: "bronze",
  [S.giltBronze]: "bronze",
  [L.roof]: "terracotta",
  [L.roofRib]: "terracotta",
  [L.timber]: "timber",
  [L.shutter]: "timber",
};

const buildings = new Map<string, RomeBuildingFinishes>();
function record(
  names: readonly string[],
  wall: AncientFinish,
  facing: AncientFinish,
  floor: AncientFinish,
  column: AncientFinish = facing,
  dado: AncientFinish = "plaster",
  roof: AncientFinish = "terracotta",
): void {
  const entry: RomeBuildingFinishes = {
    palette: romeCampusPalette,
    parts: {
      wall: paint(wall),
      facing: paint(facing),
      column: paint(column),
      floor: paint(floor),
      roof: paint(roof),
      trim: paint("limestone"),
      door: paint(roof === "bronze" ? "bronze" : "timber"),
      fitting: paint("bronze"),
      dado: dado === "plaster" ? ancientPaint("plaster", S.pompeianRed) : paint(dado),
    },
  };
  for (const name of names) buildings.set(name, entry);
}

// 20 Campus Martius material profiles (materials-campus-martius.json).
record(["Pantheon"], "latericium", "whiteMarble", "sectile", "limestone", "colouredMarble", "bronze");
record(["Basilica Neptuni"], "latericium", "whiteMarble", "sectile", "colouredMarble", "colouredMarble");
record(["Thermae Agrippae", "Stagnum Agrippae"], "latericium", "plaster", "sectile", "colouredMarble", "whiteMarble");
record(["Thermae Alexandrinae"], "latericium", "plaster", "sectile", "limestone", "colouredMarble");
record(["Saepta Julia", "Diribitorium"], "limestone", "whiteMarble", "whiteMarble", "whiteMarble", "whiteMarble");
record(["Iseum Campense", "Obelisks of the Iseum", "Temple of Minerva Chalcidica"], "latericium", "whiteMarble", "sectile", "limestone", "colouredMarble");
record(["Stadium of Domitian"], "latericium", "limestone", "limestone", "whiteMarble", "limestone");
record(["Odeum of Domitian"], "latericium", "limestone", "sectile", "colouredMarble", "whiteMarble");
record(["Theatre of Pompey", "Curia Pompei"], "limestone", "limestone", "sectile", "colouredMarble", "whiteMarble");
record(["Porticus Pompei", "Porticus of Bonus Eventus", "Porticus Europae"], "latericium", "plaster", "whiteMarble", "limestone", "plaster");
record(["Largo Argentina Temple A", "Largo Argentina Temple B", "Largo Argentina Temple C", "Largo Argentina Temple D"], "greyTuff", "plaster", "limestone", "plaster", "greyTuff");
record(["Porticus Minucia Frumentaria", "Temple of the Nymphs", "Theatre of Balbus", "Crypta Balbi"], "latericium", "limestone", "limestone", "whiteMarble", "limestone");
record(["Divorum", "Porticus Octaviae", "Temple of Jupiter Stator", "Temple of Juno Regina", "Porticus Philippi"], "latericium", "whiteMarble", "whiteMarble", "whiteMarble", "whiteMarble");
record(["Temple of Apollo Sosianus", "Temple of Bellona", "Forum Holitorium Temples"], "limestone", "whiteMarble", "sectile", "whiteMarble", "colouredMarble");
record(["Hadrianeum", "Temple of Diva Matidia"], "latericium", "whiteMarble", "whiteMarble", "whiteMarble", "colouredMarble");
record(["Column of Marcus Aurelius", "Column of Antoninus Pius", "Horologium Augusti", "Ara Pacis Augustae"], "whiteMarble", "whiteMarble", "whiteMarble", "whiteMarble", "whiteMarble");
record(["Mausoleum of Augustus", "Ustrinum Domus Augustae", "Tarentum Altar", "Tomb of Bibulus", "Tomb of Aulus Hirtius"], "reticulatum", "limestone", "limestone", "limestone", "limestone");
record(["Mausoleum of Hadrian", "Arcus Novus of Diocletian", "Arch of Claudius", "Athenaeum of Hadrian"], "latericium", "whiteMarble", "whiteMarble", "whiteMarble", "whiteMarble");
record(["Fullonica Teatro di Marcello", "Tor di Nona Marble Yards", "Stabula Quattuor Factionum", "Horrea San Paolo alla Regola", "Horrea Santa Maria in Via Lata"], "latericium", "latericium", "cocciopesto", "limestone", "cocciopesto");
record(["Insula dell'Ara Coeli", "Insula Via Giulio Romano", "Via Lata Courtyard Insula", "Vicus Caprarius Insula"], "latericium", "latericium", "cocciopesto", "limestone", "plaster");

// 16 Transtiberim (Regio XIV) and Insula Tiberina material profiles (materials-transtiberim.json).
record(["Tiber Island Ship Prow"], "limestone", "limestone", "limestone", "limestone", "limestone");
record(["Temple of Aesculapius", "Temple of Veiovis"], "limestone", "whiteMarble", "sectile", "whiteMarble", "colouredMarble");
record(["Temple of Faunus"], "greyTuff", "limestone", "limestone", "limestone", "plaster");
record(["Excubitorium Cohortis VII Vigilum"], "latericium", "latericium", "tesserae", "latericium", "plaster");
record(["Coriaria Septimiana"], "latericium", "latericium", "cocciopesto", "limestone", "cocciopesto");
record(["Janiculum Watermills"], "latericium", "latericium", "basalt", "limestone", "cocciopesto");
record(["Aqua Traiana"], "latericium", "latericium", "cocciopesto", "limestone", "limestone");
record(["Sanctuary of the Syrian Gods"], "latericium", "plaster", "sectile", "whiteMarble", "colouredMarble");
record(["Insula Santa Cecilia", "Transtiberim Commercial Insulae"], "latericium", "latericium", "cocciopesto", "limestone", "plaster");
record(["Domus San Crisogono"], "latericium", "plaster", "sectile", "limestone", "colouredMarble");
record(["Casa della Farnesina"], "reticulatum", "plaster", "tesserae", "whiteMarble", "plaster");
record(["Cellae Vinariae Novae"], "latericium", "latericium", "cocciopesto", "limestone", "cocciopesto");
record(["Naumachia Augusti"], "reticulatum", "reticulatum", "limestone", "limestone", "reticulatum");
record(["Balnea Ampelidis"], "latericium", "plaster", "tesserae", "whiteMarble", "colouredMarble");
record(["Porta Septimiana", "Porta Aurelia", "Porta Portuensis"], "latericium", "limestone", "basalt", "limestone", "limestone");
record([
  "Aurelian Wall North Bank", "Aurelian Wall Corsini Slope", "Aurelian Wall Janiculum North",
  "Aurelian Wall Janiculum South", "Aurelian Wall Nemus Slope", "Aurelian Wall South Straight",
  "Aurelian Wall Portuensis West", "Aurelian Wall Portuensis Tiber",
], "latericium", "latericium", "limestone", "limestone", "latericium");

// 23 Aventine, Emporium, Testaccio and Piscina Publica material profiles (materials-aventine.json).
record(["Baths of Caracalla"], "latericium", "whiteMarble", "sectile", "limestone", "colouredMarble");
record(["Baths of Caracalla Cistern"], "latericium", "latericium", "cocciopesto", "limestone", "cocciopesto");
record(["Baths of Decius", "Baths of Licinius Sura"], "latericium", "plaster", "sectile", "colouredMarble", "whiteMarble");
record(["Emporium River Port"], "latericium", "limestone", "limestone", "limestone", "limestone");
record(["Porticus Aemilia"], "incertum", "incertum", "cocciopesto", "incertum", "cocciopesto");
record(["Horrea Galbana", "Horrea Lolliana"], "latericium", "latericium", "cocciopesto", "limestone", "latericium");
record(["Monte Testaccio"], "terracotta", "terracotta", "cocciopesto", "terracotta", "terracotta");
record(["Pyramid of Gaius Cestius"], "latericium", "whiteMarble", "whiteMarble", "whiteMarble", "plaster", "whiteMarble");
record(["Temple of Diana Aventina", "Temple of Minerva Aventina", "Temple of Juno Regina Aventina"], "limestone", "whiteMarble", "sectile", "whiteMarble", "colouredMarble");
record(["Temple of Ceres, Liber and Libera", "Temple of Mercury"], "limestone", "whiteMarble", "sectile", "whiteMarble", "colouredMarble");
record(["Temple of Bona Dea Subsaxana"], "greyTuff", "limestone", "limestone", "limestone", "plaster");
record(["Dolocenum"], "latericium", "plaster", "sectile", "whiteMarble", "plaster");
record(["Mithraeum beneath Santa Prisca", "Mithraeum of the Baths of Caracalla"], "latericium", "plaster", "tesserae", "latericium", "plaster");
record(["Castra Cohortis IV Vigilum"], "latericium", "latericium", "tesserae", "limestone", "plaster");
record(["Domus Cilonis"], "latericium", "plaster", "sectile", "colouredMarble", "colouredMarble");
record(["Privata Traiani", "Domus Aventino", "Casa Bellezza"], "latericium", "plaster", "tesserae", "whiteMarble", "plaster");
record(["Domus di Vigna Guidi"], "reticulatum", "reticulatum", "tesserae", "reticulatum", "reticulatum");
record(["Insula Emporii"], "latericium", "latericium", "cocciopesto", "limestone", "plaster");
record(["Arco di San Lazzaro", "Porta Trigemina", "Porta Naevia"], "greyTuff", "limestone", "basalt", "limestone", "limestone");
record(["Servian Wall Piazza Albania", "Servian Wall Santa Balbina"], "yellowTuff", "yellowTuff", "yellowTuff", "yellowTuff", "greyTuff");
record(["Porta Ostiensis", "Porta Ardeatina"], "latericium", "limestone", "basalt", "limestone", "limestone");
record([
  "Aurelian Wall Testaccio Tiber", "Aurelian Wall Testaccio South", "Aurelian Wall Testaccio East",
  "Aurelian Wall Cestius West", "Aurelian Wall Cestius East", "Aurelian Wall Ostiensis East",
  "Aurelian Wall San Saba South", "Aurelian Wall Aventine Salient", "Aurelian Wall Vigna Cavalieri",
  "Aurelian Wall Ardeatina West", "Aurelian Wall Ardeatina East", "Aurelian Wall Postern South",
  "Aurelian Wall Appia Approach",
], "latericium", "latericium", "limestone", "limestone", "latericium");

// 24 Caelian, Lateran and Porta Capena material profiles (materials-caelian.json).
record(["Claudium"], "latericium", "limestone", "cocciopesto", "whiteMarble", "plaster");
record(["Macellum Magnum"], "latericium", "plaster", "limestone", "whiteMarble", "plaster");
record(["Case Romane del Celio"], "latericium", "plaster", "tesserae", "limestone", "plaster");
record(["Castra Peregrina", "Statio Cohortis V Vigilum"], "latericium", "latericium", "cocciopesto", "limestone", "plaster");
record(["Basilica Hilariana"], "latericium", "plaster", "tesserae", "greyTuff", "plaster");
record(["Arcus Dolabellae et Silani", "Arch of Drusus"], "limestone", "limestone", "basalt", "limestone", "limestone");
record(["Caput Africae"], "latericium", "plaster", "cocciopesto", "limestone", "plaster");
record(["Basilica Constantiniana"], "latericium", "latericium", "sectile", "colouredMarble", "colouredMarble");
record(["Lateran Baptistery"], "latericium", "plaster", "sectile", "colouredMarble", "plaster");
record(["Lateran Works"], "latericium", "latericium", "cocciopesto", "limestone", "plaster");
record(["Castra Nova Equitum Singularium", "Hadrianic Barracks at Amba Aradam"], "latericium", "latericium", "cocciopesto", "limestone", "plaster");
record(["Domus Faustae", "Domus Symmachorum"], "latericium", "plaster", "sectile", "whiteMarble", "colouredMarble");
record(["Porta Capena"], "greyTuff", "greyTuff", "basalt", "greyTuff", "greyTuff");
record(["Temple of Honos and Virtus"], "limestone", "whiteMarble", "sectile", "whiteMarble", "colouredMarble");
record(["Thermae Severianae"], "latericium", "plaster", "tesserae", "whiteMarble", "colouredMarble");
record(["Sepulcrum Scipionum"], "greyTuff", "plaster", "limestone", "greyTuff", "plaster");
record(["Columbarium of Pomponius Hylas"], "latericium", "plaster", "tesserae", "latericium", "plaster");
record(["Porta Appia", "Porta Latina", "Porta Metronia", "Porta Asinaria"], "latericium", "limestone", "basalt", "limestone", "limestone");
record(["Aurelian Wall Caelian"], "latericium", "latericium", "limestone", "limestone", "latericium");
record(["Arcus Antoniniani"], "latericium", "latericium", "cocciopesto", "limestone", "limestone");

// 18 Esquiline Part A material profiles (materials-esquiline.json).
record(["Amphitheatrum Flavium"], "limestone", "limestone", "limestone", "whiteMarble", "plaster");
record(["Ludus Magnus", "Ludus Matutinus", "Ludus Dacicus"], "latericium", "latericium", "limestone", "limestone", "plaster");
record(["Thermae Traiani", "Thermae Titi"], "latericium", "plaster", "sectile", "colouredMarble", "colouredMarble");
record(["Sette Sale"], "latericium", "latericium", "cocciopesto", "limestone", "cocciopesto");
record(["Porticus Liviae", "Templum Pacis", "Temple of Tellus"], "latericium", "whiteMarble", "sectile", "whiteMarble", "colouredMarble");
record(["Moneta Caesaris"], "greyTuff", "latericium", "basalt", "limestone", "plaster");
record(["Basilica Maxentii", "Temple of Venus and Roma"], "latericium", "plaster", "sectile", "colouredMarble", "colouredMarble");
record(["Colossus Solis", "Meta Sudans", "Arch of Constantine"], "whiteMarble", "whiteMarble", "limestone", "colouredMarble", "whiteMarble");
record(["Rotunda of Divus Romulus"], "latericium", "plaster", "sectile", "colouredMarble", "plaster");
record(["Horrea Piperataria", "Insula Suburana", "Fullonica Clivi Suburani", "Pistrinum Argileti"], "latericium", "latericium", "cocciopesto", "limestone", "plaster");

// Esquiline Part B material profiles (materials-esquiline-b.json).
record(["Nymphaeum Hortorum Licinianorum"], "latericium", "plaster", "sectile", "colouredMarble", "colouredMarble");
record(["Porta Tiburtina", "Porta Praenestina"], "limestone", "limestone", "basalt", "limestone", "limestone");
record(["Arch of Gallienus"], "limestone", "limestone", "basalt", "limestone", "limestone");
record(["Macellum Liviae"], "greyTuff", "plaster", "tesserae", "limestone", "plaster");
record(["Nymphaeum Alexandri"], "latericium", "whiteMarble", "cocciopesto", "colouredMarble", "whiteMarble");
record(["Auditorium Maecenatis"], "greyTuff", "plaster", "tesserae", "whiteMarble", "plaster");
record(["Palatium Sessorianum", "Aula Sessoriana"], "latericium", "plaster", "sectile", "limestone", "colouredMarble");
record(["Amphitheatrum Castrense"], "latericium", "latericium", "limestone", "limestone", "latericium");
record(["Thermae Helenianae"], "latericium", "plaster", "tesserae", "limestone", "plaster");
record(["Cisterna Helenae", "Cisterna Hortorum Lamianorum"], "latericium", "cocciopesto", "cocciopesto", "limestone", "cocciopesto");
record(["Tomb of Eurysaces"], "limestone", "limestone", "limestone", "limestone", "limestone");
record(["Domus Aufidiae Corneliae", "Domus Viae Graziosae"], "latericium", "plaster", "tesserae", "limestone", "plaster");
record(["Iseum Metellinum"], "latericium", "plaster", "tesserae", "colouredMarble", "plaster");
record(["Porticus Hortorum Lamianorum"], "latericium", "plaster", "sectile", "colouredMarble", "colouredMarble");
record(["Castra Cohortis II Vigilum"], "latericium", "latericium", "limestone", "limestone", "plaster");
record(["Aurelian Wall Esquiline"], "latericium", "latericium", "limestone", "limestone", "latericium");
record(["Servian Wall Esquiline"], "greyTuff", "greyTuff", "limestone", "greyTuff", "greyTuff");
record(["Aqua Iulia", "Arcus Caelemontani"], "latericium", "latericium", "cocciopesto", "limestone", "limestone");

// Quirinal, Viminal, Pincian and Via Lata material profiles (materials-quirinal.json).
record(["Thermae Diocletiani", "Thermae Constantinianae"], "latericium", "plaster", "sectile", "colouredMarble", "colouredMarble");
record(["Exedra Thermarum Diocletiani", "Rotunda Thermarum Occidentalis", "Rotunda Thermarum Orientalis", "Peribolus Thermarum Diocletiani"], "latericium", "latericium", "tesserae", "limestone", "plaster");
record(["Bibliotheca Graeca Thermarum", "Bibliotheca Latina Thermarum"], "latericium", "plaster", "sectile", "limestone", "colouredMarble");
record(["Cisterna Thermarum Diocletiani", "Piscinae Aquarum Marciae Tepulae Iuliae"], "latericium", "latericium", "cocciopesto", "limestone", "cocciopesto");
record(["Thermae Novati", "Balneum Naeratii Cerealis"], "latericium", "latericium", "tesserae", "whiteMarble", "plaster");
record(["Templum Serapidis", "Aedes Quirini", "Aedes Salutis", "Aedes Florae", "Aedes Fortunae Primigeniae", "Templum Gentis Flaviae", "Aedes Veneris Erycinae"], "limestone", "whiteMarble", "sectile", "whiteMarble", "colouredMarble");
record(["Capitolium Vetus", "Aedes Semonis Sanci"], "greyTuff", "limestone", "limestone", "limestone", "plaster");
record(["Porticus Serapidis", "Porticus Quirini", "Porticus Gentis Flaviae", "Porticus Miliariensis"], "latericium", "plaster", "tesserae", "whiteMarble", "plaster");
record(["Scalae Serapidis"], "latericium", "latericium", "limestone", "limestone", "latericium");
record(["Ara Incendii Neroniani"], "limestone", "limestone", "limestone", "whiteMarble", "limestone");
record(["Templum Solis Aureliani", "Porticus Vipsania"], "latericium", "plaster", "sectile", "colouredMarble", "colouredMarble");
record(["Castra Urbana", "Statio Cohortis I Vigilum", "Castra Praetoria", "Centuriae Praetoriae", "Horrea Castrorum Praetoriorum", "Cellae Castrorum Praetoriorum"], "latericium", "latericium", "limestone", "limestone", "plaster");
record(["Forum Suarium"], "latericium", "plaster", "basalt", "limestone", "plaster");
record(["Domus Fori Traiani", "Domus Betitii Perpetui", "Domus Lucinae", "Domus Fulvii Maximi", "Domus Nummiorum", "Domus Valerii Vegeti"], "latericium", "plaster", "tesserae", "limestone", "plaster");
record(["Mithraeum Horti Barberini"], "latericium", "latericium", "cocciopesto", "limestone", "plaster");
record(["Nymphaeum Hortorum Sallustianorum", "Aedificium Octagonum Hortorum Acilianorum"], "latericium", "plaster", "sectile", "colouredMarble", "colouredMarble");
record(["Obeliscus Hortorum Sallustianorum"], "limestone", "limestone", "limestone", "limestone", "limestone");
record(["Hemicyclium Hortorum Lucullanorum"], "latericium", "plaster", "limestone", "whiteMarble", "plaster");
record(["Porta Collina", "Porta Viminalis", "Servian Wall Quirinal"], "greyTuff", "greyTuff", "limestone", "greyTuff", "greyTuff");
record(["Porta Pinciana", "Porta Salaria", "Porta Nomentana"], "latericium", "limestone", "basalt", "limestone", "limestone");
record(["Aurelian Wall Quirinal"], "latericium", "latericium", "limestone", "limestone", "latericium");
record(["Arcus Gordiani"], "whiteMarble", "whiteMarble", "limestone", "colouredMarble", "whiteMarble");
record(["Aqua Virgo"], "limestone", "limestone", "cocciopesto", "limestone", "limestone");

/** Per-building material lookup for AD 320 Rome monuments, workshops and insulae. */
export const romeBuildings: ReadonlyMap<string, RomeBuildingFinishes> = buildings;
