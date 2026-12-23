// Runtime transcription of the 25 address records in scripts/pompeii-sources/forum-district-materials.json.
// P-LOD (CC BY), OpenStreetMap contributors (ODbL), Mau, Ling, Adam and Dobbins (facts).
// Each part represents one finish where the survey lists several. No placement comes from this table.
import { ancientPaint, type AncientFinish, type AncientPalette, type BuildingFinishes } from "../../../shared/layout/index.ts";
import { POMPEII_LM as C } from "./skin-pompeii-landmarks.ts";

const pigments: Record<AncientFinish, string> = {
  basalt: C.basalt, sarno: C.limestone, greyTuff: C.tuff, yellowTuff: C.tuff, brownTuff: C.tuff,
  incertum: C.tuff, reticulatum: C.tuff, latericium: C.brick, whiteMarble: C.marble, colouredMarble: C.marbleShade,
  plaster: C.plaster, terracotta: C.terracotta, bronze: C.bronze, timber: C.timber, limestone: C.travertine,
  marbledStucco: C.plaster, cocciopesto: "#ba876f", tesserae: C.mosaicLight, sectile: C.marble,
};
const paint = (finish: AncientFinish) => ancientPaint(finish, pigments[finish]);

// Existing builders identify material families by the source pigment, before any face lighting.
export const pompeiiPalette: AncientPalette = {
  [C.travertine]: "limestone", [C.limestone]: "sarno", [C.tuff]: "greyTuff", [C.tuffDark]: "greyTuff",
  [C.marble]: "whiteMarble", [C.marbleShade]: "whiteMarble", [C.basalt]: "basalt",
  [C.brick]: "latericium", [C.brickDark]: "latericium", [C.terracotta]: "terracotta", [C.terracottaDark]: "terracotta",
  [C.pompeianRed]: "plaster", [C.pompeianRedDark]: "plaster", [C.ochre]: "plaster", [C.plaster]: "plaster",
  [C.timber]: "timber", [C.wood]: "timber", [C.bronze]: "bronze", [C.mosaicLight]: "tesserae", [C.mosaicDark]: "tesserae",
};

const buildings = new Map<string, BuildingFinishes>();
function record(address: string, names: string[], wall: AncientFinish, facing: AncientFinish, floor: AncientFinish,
  overrides: AncientPalette = {}, column: AncientFinish = facing, dado: AncientFinish = "plaster"): void {
  const b: BuildingFinishes = {
    address, palette: { ...pompeiiPalette, ...overrides },
    parts: {
      wall: paint(wall), facing: paint(facing), column: paint(column), floor: paint(floor),
      roof: paint("terracotta"), trim: paint("limestone"), door: paint("timber"), fitting: paint("bronze"),
      dado: dado === "plaster" ? ancientPaint("plaster", C.pompeianRed) : paint(dado),
    },
  };
  for (const key of [address, ...names]) buildings.set(key, b);
}

const rubble = { [C.tuff]: "incertum" } as const;
const stucco = { [C.marble]: "plaster", [C.marbleShade]: "plaster" } as const;
const brickCore = { ...rubble, [C.brick]: "latericium" } as const;
const marbleBase = { [C.ochre]: "colouredMarble", [C.marbleShade]: "colouredMarble" } as const;

record("VII.8.1", ["Forum of Pompeii"], "greyTuff", "limestone", "limestone", stucco, "plaster");
record("VII.8.1a", ["Temple of Jupiter"], "incertum", "greyTuff", "sectile",
  { ...stucco, [C.travertine]: paint("greyTuff"), [C.marbleShade]: "limestone" }, "plaster");
record("VIII.1.1", ["Basilica of Pompeii"], "incertum", "marbledStucco", "cocciopesto",
  { ...rubble, ...stucco, [C.travertine]: "plaster", [C.marbleShade]: "marbledStucco" }, "plaster");
record("VII.7.32", ["Temple of Apollo"], "incertum", "greyTuff", "sectile",
  { ...rubble, [C.travertine]: paint("greyTuff"), [C.marbleShade]: "plaster" }, "plaster");
record("VII.9.1", ["Building of Eumachia"], "reticulatum", "whiteMarble", "whiteMarble",
  { ...rubble, [C.brick]: paint("reticulatum") });
record("VII.9.8", ["Macellum"], "reticulatum", "plaster", "cocciopesto",
  { ...rubble, [C.travertine]: paint("cocciopesto"), [C.brick]: paint("reticulatum") }, "whiteMarble");
record("VII.9.2", ["Temple of the Genius Augusti"], "latericium", "whiteMarble", "whiteMarble", brickCore);
record("VII.9.3", ["Sanctuary of the Public Lares"], "latericium", "whiteMarble", "sectile",
  marbleBase, "whiteMarble", "colouredMarble");
record("VIII.3.32", ["Comitium"], "incertum", "plaster", "limestone", rubble, "greyTuff");
record("VIII.2.6", ["Curia of Pompeii", "Western Municipal Hall", "Eastern Municipal Hall", "VIII.2.8", "VIII.2.10"],
  "latericium", "plaster", "whiteMarble", marbleBase, "whiteMarble", "colouredMarble");
record("VII.7.31", ["Mensa Ponderaria"], "incertum", "sarno", "limestone", { [C.marble]: "sarno" });
record("VII.7.29", ["Forum Holitorium"], "latericium", "latericium", "cocciopesto", brickCore);
record("VII.4.1", ["Temple of Fortuna Augusta"], "reticulatum", "whiteMarble", "whiteMarble",
  { [C.travertine]: "limestone" });
record("VII.5.2", ["Forum Baths"], "incertum", "plaster", "tesserae", { ...rubble, [C.tuffDark]: "yellowTuff" });
record("VIII.1.gate", ["Porta Marina"], "incertum", "greyTuff", "basalt", { [C.tuffDark]: "incertum" });
record("VII.8.arch-ne", ["Forum Honorary Arches", "Arch of Caligula"], "latericium", "whiteMarble", "limestone",
  { ...brickCore, [C.travertine]: paint("whiteMarble"), [C.ochre]: paint("whiteMarble") });
record("VIII.1.3", ["Temple of Venus"], "incertum", "whiteMarble", "limestone", rubble);
record("VIII.7.28", ["Temple of Isis"], "latericium", "plaster", "cocciopesto",
  { [C.tuff]: "greyTuff", [C.tuffDark]: "greyTuff", [C.brick]: "latericium", [C.marble]: "whiteMarble", [C.marbleShade]: "whiteMarble" }, "plaster");
record("VI.8.5", ["VI.8.3", "VI.8.4", "Casa col Cave canem", "House of the Tragic Poet", "House of the Tragic Poet (VI.8.3-5)"],
  "greyTuff", "plaster", "tesserae");
record("VI.12.2", ["House of the Faun"], "greyTuff", "greyTuff", "sectile",
  { [C.plaster]: "marbledStucco", [C.marble]: "limestone" }, "plaster", "marbledStucco");
record("VII.12.18", ["VII.12.19", "VII.12.20", "Lupanar", "Lupanar (VII.12.18-20)"],
  "incertum", "plaster", "cocciopesto", { ...rubble, [C.tuffDark]: "yellowTuff" });
record("VII.1.8", ["Stabian Baths"], "incertum", "plaster", "tesserae", rubble, "greyTuff");
record("VII.1.36", ["Bakery of Modestus"], "incertum", "plaster", "basalt", brickCore);
record("VI.8.20", ["VI.8.21", "Domus et officina fullonica of L. Veranius Hypsaeus"], "incertum", "greyTuff", "cocciopesto", rubble);
record("VI.8.22", ["VI.8.23", "House of the Large Fountain", "House of the Small Fountain", "Casa della fontana piccola"],
  "incertum", "sarno", "cocciopesto", rubble);
record("VI.8.8", ["VI.8.9", "VII.4.4", "VII.11.1"], "incertum", "plaster", "cocciopesto", rubble, "sarno");
record("II.6.1", ["Amphitheatre of Pompeii", "II.6"], "incertum", "greyTuff", "sarno",
  { ...brickCore, [C.tuffDark]: "yellowTuff", [C.limestone]: "sarno" }, "greyTuff", "plaster");
// Large Theatre (VIII.7.20): Tufa-period opus incertum/grey tuff drum & vaults, Augustan marble seating,
// AD 63-79 latericium brick stage repairs (Mau 1899 ch. XXI; Park Guide p.113; Sear 2006 summary).
record("VIII.7.20", ["Large Theatre", "Teatro Grande"], "incertum", "greyTuff", "limestone",
  { ...brickCore, [C.tuffDark]: "yellowTuff", [C.limestone]: "sarno", [C.marble]: "whiteMarble", [C.marbleShade]: "colouredMarble" },
  "whiteMarble", "plaster");
export const pompeiiBuildings: ReadonlyMap<string, BuildingFinishes> = buildings;

// Unnamed properties in the pilot bake. Use a surveyed point inside the footprint, never a mutable map index.
// The similarly named Casa del lupanare is a different building in Regio VI.
export const pompeiiFinishSites = [
  ["VII.12.18", 40.750249, 14.486796],
  ["VI.8.22", 40.75106, 14.48341],
  ["VI.8.8", 40.750728, 14.483927],
] as const;
