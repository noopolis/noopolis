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
  [S.gialloAntico]: "colouredMarble",
  [S.porphyry]: "colouredMarble",
  [S.pavonazzetto]: "colouredMarble",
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
  "Aurelian Wall Janiculum South", "Aurelian Wall Nemus Slope", "Aurelian Wall Portuensis West",
  "Aurelian Wall Portuensis Tiber",
], "latericium", "latericium", "limestone", "limestone", "latericium");

/** Per-building material lookup for AD 320 Campus Martius and Transtiberim monuments, workshops and flagship insulae. */
export const romeBuildings: ReadonlyMap<string, RomeBuildingFinishes> = buildings;
