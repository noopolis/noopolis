// Per-parcel sources for the Pompeii work registry. Every parcel names its own record.
// "P-LOD" is the Pompeii Linked Open Data property record (CC BY 4.0, p-lod.org): it gives the parcel outline,
// the rooms and the recorded titles. "Mau" is August Mau, Pompeii: Its Life and Art (Macmillan 1899, public
// domain, Gutenberg 42715). A parcel is `reconstructed` when P-LOD records no trade for it, or when the record
// and Mau disagree with the trade shown. Reconstructed parcels carry "(Reconstructed)" in the visible label.
export interface WorkSource {
  readonly source: string;
  /** True when the trade or its fittings are an educated guess, not an excavated record. */
  readonly reconstructed?: boolean;
}

const MAU_FULL = "Mau 1899 ch. XLVIII (Fullers and Tanners, pp. 393-399): treading vats in niches behind a low wall (Fig. 225), press with two upright screws (Fig. 227, a painting)";
const NO_TRADE = "P-LOD records no trade title for this parcel; the trade and its fittings are reconstructed from the parcel type";
const dyeRecon = "dye furnaces after the general Roman type; no Mau chapter covers dyers, only election notices naming offectores (ch. XLVII)";

const fullery = (id: string, title: string): WorkSource => ({
  source: `P-LOD property ${id} "${title}" gives the trade and rooms; vats, press and drying space follow ${MAU_FULL}`,
});

export const WORK_SOURCES: Readonly<Record<string, WorkSource>> = {
  // Fullonicae
  "r1-i6-p7": fullery("r1-i6-p7", "Fullery of Stephanus"),
  "r6-i8-p21": fullery("r6-i8-p21", "Domus et officina fullonica of L. Veranius Hypsaeus"),
  "r7-i2-p11": fullery("r7-i2-p11", "Fullonica piccola"),
  "r7-i2-p41": fullery("r7-i2-p41", "Fullonica of Macerio"),
  "r1-i3-p15": fullery("r1-i3-p15", "Fullonica of Sestius Venustus"),
  "r1-i4-p26": fullery("r1-i4-p26", "Fullonica of Dionysius"),
  "r1-i4-p7": fullery("r1-i4-p7", "Fullonica of Passaratus and Maenianus"),
  "r6-i15-p3": fullery("r6-i15-p3", "Fullonica of Mustius"),
  "r6-i16-p3": fullery("r6-i16-p3", "Fullonica of Manius Salarius Crocus"),
  // Tannery
  "r1-i5-p2": { source: 'P-LOD property r1-i5-p2 "Officina coriariorum of M. Vesonius Primus"; 15 sunken vats from Mau 1899 ch. XLVIII (tannery, p. 393 ff.)' },
  // Dyers
  "r9-i3-p16": { source: `P-LOD property r9-i3-p16 "Officina tinctoria of C. Tettius Faustus" names the trade; ${dyeRecon}`, reconstructed: true },
  "r8-i4-p1": { source: `P-LOD property r8-i4-p1 "Boutique du teinturier" names the trade; ${dyeRecon}`, reconstructed: true },
  "r5-i1-p4": { source: `${NO_TRADE} (P-LOD property r5-i1-p4); ${dyeRecon}`, reconstructed: true },
  "r5-i1-p5": { source: `${NO_TRADE} (P-LOD property r5-i1-p5); ${dyeRecon}`, reconstructed: true },
  "r9-i7-p1": { source: `P-LOD property r9-i7-p1 is titled House of Venus and the four Gods, no felt trade; ${dyeRecon}`, reconstructed: true },
  "r9-i7-p2": { source: `${NO_TRADE} (P-LOD property r9-i7-p2); ${dyeRecon}`, reconstructed: true },
  "r9-i7-p7": { source: `${NO_TRADE} (P-LOD property r9-i7-p7); ${dyeRecon}`, reconstructed: true },
  "r7-i14-p15": { source: `${NO_TRADE} (P-LOD property r7-i14-p15); ${dyeRecon}`, reconstructed: true },
  // Smiths
  "r6-i3-p10": { source: 'P-LOD property r6-i3-p10 "Bottega del ferraio"; forge, anvil and trough are the general Roman smithy type' },
  "r1-i6-p3": { source: 'P-LOD property r1-i6-p3 "Taberna et officina of Verus, faber aerarius et gromaticus"; forge and bench are the general Roman smithy type' },
  "r6-i13-p6": { source: 'P-LOD property r6-i13-p6 "Casa del focolare di ferro" (the iron hearth gives the name); bench and anvil are reconstructed', reconstructed: true },
  "r1-i6-p6": { source: 'P-LOD property r1-i6-p6 is titled "Cenaculum of Ingenuus", which is not a smithy; the smith fittings are reconstructed', reconstructed: true },
  // Gem cutters, mould makers and silversmiths
  "r7-i4-p62": { source: 'P-LOD property r7-i4-p62 "Casa delle forme" (moulds, "Officina di un stuccatore"); the gem-cutting bench is reconstructed', reconstructed: true },
  "r6-i7-p20": { source: 'P-LOD property r6-i7-p20 "Casa dei vasi d\'argento" (silver vessels found in the house); the engraving bench is reconstructed', reconstructed: true },
  "r7-i14-p5": { source: 'P-LOD property r7-i14-p5 "Casa del banchiere"; no craft is recorded, the engraving bench is reconstructed', reconstructed: true },
  // Lamp makers and potters
  "r1-i20-p5": { source: `${NO_TRADE} (P-LOD property r1-i20-p5); kiln and lamp racks are reconstructed`, reconstructed: true },
  "r9-i2-p11": { source: 'P-LOD property r9-i2-p11 "Taberna I Attiorum"; the lamp trade is inferred from the owner name, kiln is reconstructed', reconstructed: true },
  "r9-i2-p12": { source: 'P-LOD property r9-i2-p12 "Taberna II Attiorum"; the lamp trade is inferred from the owner name, kiln is reconstructed', reconstructed: true },
  "r1-i8-p13": { source: 'P-LOD property r1-i8-p13 "Officina of A. Granius Romanus"; the pottery trade is not recorded, kiln is reconstructed', reconstructed: true },
  // Oil
  "r7-i4-p24": { source: 'P-LOD property r7-i4-p24 "Officina olearia of Sextus Numisius Iucundus"; crusher and press follow the Mau 1899 Fig. 166 olive press (wall painting) and Fig. 186 olive crusher (Boscoreale)' },
  "r9-i1-p3": { source: 'P-LOD property r9-i1-p3 "Bottega del mercante di olio" records an oil merchant, not a press; the press is reconstructed', reconstructed: true },
  // Sculptor, painters, stationers
  "r8-i7-p24": { source: 'P-LOD property r8-i7-p24 "Officina da marmoraro" and "Officina staturaria"; marble blocks and trestle are reconstructed from the trade' },
  "r1-i7-p16": { source: 'P-LOD property r1-i7-p16 "Officina scriptoria of Astylus, Iarinus, Papilio, Tychicus"; pigment jars and trestle are reconstructed' },
  "r1-i2-p24": { source: 'P-LOD property r1-i2-p24 "Officina libraria of Acilius Cedrus and others"; tables and capsae are reconstructed' },
  // Soap: Mau ch. XLVIII p. 393 says soap was only beginning to be used, fuller's earth was the usual cleaner
  "r6-i1-p14": { source: 'P-LOD property r6-i1-p14 "Bottega di sapone" / "Horrea salis"; Mau ch. XLVIII says soap was only beginning to be used in AD 79, so the boiling vats are reconstructed', reconstructed: true },
  "r7-i9-p44": { source: 'P-LOD property r7-i9-p44 "Bottega del venditor di sapone"; Mau ch. XLVIII says soap was only beginning to be used in AD 79, so the boiling vats are reconstructed', reconstructed: true },
  // Baths in house plots
  "r7-i16-pa": { source: "P-LOD property r7-i16-pa (Suburban Baths, Public Buildings): outline from P-LOD; the room suite is reconstructed from the standard apodyterium, tepidarium, caldarium sequence; no published room plan was used", reconstructed: true },
  "r8-i2-p21": { source: "P-LOD property r8-i2-p21 and its room records (Sarno Baths)" },
  "r8-i5-p36": { source: "P-LOD property r8-i5-p36 and its room records (Republican Baths)" },
  "r2-i4-p3": { source: "P-LOD property r2-i4-p3 and its room records (Balneum Venerium of the Praedia of Julia Felix)" },
  "r1-i10-p4": { source: "P-LOD property r1-i10-p4 and its room records (House of the Menander bath suite)" },
  "r1-i6-p2": { source: "P-LOD property r1-i6-p2 and its room records (House of the Cryptoporticus bath wing)" },
  "r5-i2-pi": { source: "P-LOD property r5-i2-pi and its room records (House of the Silver Wedding bath suite)" },
  "r6-i11-p10": { source: "P-LOD property r6-i11-p10 and its room records (House of the Labyrinth bath suite)" },
};

/** Source for an unlisted workshop that the map labels `works`: nothing but the parcel outline is recorded. */
export const GENERIC_WORK_SOURCE: WorkSource = {
  source: "Map parcel use only: the outline is surveyed, the trade and every fitting are reconstructed from the generic Roman workshop type",
  reconstructed: true,
};
