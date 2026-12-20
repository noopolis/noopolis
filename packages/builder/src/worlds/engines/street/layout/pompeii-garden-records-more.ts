// Attested garden features and Jashemski planting records for documented Pompeii houses beyond the Golden Cupids.
// Every record carries the 11 archaeology standard fields; restricted sources (PiP, Jashemski, Venner) are read for
// facts and measurements only, never traced or copied.
import type { AttestedFeature, AttestedPlant, GardenRecord, Provenance } from "./ancient-garden-types.ts";

const NONE = "not recorded in the sources read";
const att = (source: string, note?: string): Provenance => ({ basis: "attested", source, ...(note && { note }) });
const recon = (source: string, note: string): Provenance => ({ basis: "reconstructed", source, note });
const rec = (
  context: string,
  r: Partial<GardenRecord> & Pick<GardenRecord, "object" | "location" | "source" | "uncertainty">,
): GardenRecord => ({
  context, date: "AD 79 state", scale: NONE, material: "marble", pose: NONE, surviving: NONE, repairs: NONE, ...r,
});
const feat = (o: Omit<AttestedFeature, "provenance"> & { prov: Provenance }): AttestedFeature => {
  const { prov, ...rest } = o;
  return { ...rest, provenance: prov };
};

// --- House of the Vettii (VI.15.1, P-LOD r6-i15-p1, peristyle l) ---
const VETTII_CTX = "Great peristyle l, House of the Vettii (VI.15.1), Pompeii";
export const VETTII_FEATURES: readonly AttestedFeature[] = [
  feat({ id: "vettii-gutter", kind: "gutter", anchor: { centre: true },
    prov: att("PiP VI.15.1; Mau 1899 ch. 40: stone rainwater gutter with lead water pipes (fistulae) around the peristyle"),
    record: rec(VETTII_CTX, { object: "Peristyle gutter with lead water pipes", location: "Along all four colonnade edges of peristyle l",
      material: "stone channel with lead pipes", scale: "Drawn .16 m inside the colonnade line", pose: "Continuous perimeter channel",
      surviving: "Preserved in situ", repairs: "Redesigned in the final decades before AD 79", source: "PiP VI.15.1; Mau 1899 ch. 40",
      uncertainty: "Exact pipe routing under beds is reconstructed" }) }),
  feat({ id: "vettii-basin-main", kind: "pool", anchor: { centre: true }, size: [6.4, 2.2],
    prov: recon("P-LOD space r6-i15-p1-space-l (CC BY); Mau 1899 ch. 40; PiP VI.15.1", "8 perimeter marble basins attested; simplified here as a central fountain basin (size and placement reconstructed)"),
    record: rec(VETTII_CTX, { object: "Marble fountain basins of the peristyle water display", location: "8 marble basins attested in perimeter channel; simplified as central basin",
      scale: "Combined basin drawn 6.4 by 2.2 m; 8 perimeter basins attested in sources", pose: "Fed by lead pipes and statuette jets",
      surviving: "Marble basins preserved in situ", repairs: "Post-62 CE Fourth Style redesign", source: "P-LOD r6-i15-p1-space-l; Mau 1899 ch. 40; PiP VI.15.1",
      uncertainty: "Simplified to one central basin; individual perimeter basin coordinates are reconstructed" }) }),
  ...([
    ["vettii-putto-nw", "N", .25, "boy", "Bronze/marble fountain statuette (putto/cupid with water jet)", "North colonnade edge, west bay", true],
    ["vettii-putto-ne", "N", .75, "boy", "Bronze/marble fountain statuette (putto/cupid with water jet)", "North colonnade edge, east bay", true],
    ["vettii-satyr-sw", "S", .25, "boy", "Marble fountain statuette (satyr/Bacchus figure)", "South colonnade edge, west bay", true],
    ["vettii-satyr-se", "S", .75, "boy", "Marble fountain statuette (satyr/Bacchus figure)", "South colonnade edge, east bay", true],
    ["vettii-table-w", "W", .5, "table", "Marble garden table (mensa)", "West side of peristyle garden", false],
    ["vettii-table-e", "E", .5, "table", "Marble garden table (mensa)", "East side of peristyle garden", false],
  ] as const).map(([id, side, t, shape, object, location, isAtt]) => feat({
    id, kind: shape === "table" ? "table" : "statuette", shape, anchor: { side, t, inset: .75 },
    prov: isAtt
      ? att("P-LOD r6-i15-p1-space-l (CC BY); Mau 1899 ch. 40; PiP VI.15.1", "12 fountain statuettes (2 bronze, 10 marble) attested between columns; exact bay reconstructed")
      : recon("Secondary garden descriptions (not verified in open primary sources read)", "garden table placement reconstructed"),
    record: rec(VETTII_CTX, { object, location, material: shape === "table" ? "marble" : "marble and bronze",
      scale: shape === "table" ? "Table about 1.1 by 0.6 m" : "Statuette on low base, about 1.1 m", pose: shape === "table" ? "Rectangular slab on supports" : "Standing fountain figure",
      surviving: isAtt ? "Originals conserved / casts on site" : NONE, source: "P-LOD r6-i15-p1-space-l; Mau 1899 ch. 40; PiP VI.15.1",
      uncertainty: isAtt ? "Representative subset of 12 attested statuettes; exact bay reconstructed" : "Not verified in open primary sources read; reconstructed" }),
  })),
];

// --- House of the Faun (VI.12.2, P-LOD r6-i12-p2, peristyles 36 and 39) ---
const FAUN36_CTX = "First peristyle 36, House of the Faun (VI.12.2), Pompeii";
const FAUN39_CTX = "Great Doric peristyle garden 39 (inside portico 40), House of the Faun (VI.12.2), Pompeii";
export const FAUN_36_FEATURES: readonly AttestedFeature[] = [
  feat({ id: "faun36-gutter", kind: "gutter", anchor: { centre: true },
    prov: att("PiP VI.12.2; Jashemski 1993 Vol. II: tufa/stone rainwater gutter around the first peristyle"),
    record: rec(FAUN36_CTX, { object: "Perimeter rainwater gutter", location: "Inside the 28-column colonnade of peristyle 36",
      material: "Nuceria tufa and stone channel", scale: "Drawn .16 m inside colonnade", pose: "Continuous perimeter channel",
      surviving: "Preserved in situ", repairs: "Peristyle undergoing repairs in AD 79 (PiP VI.12.2)", source: "PiP VI.12.2; Jashemski 1993 Vol. II",
      uncertainty: "Exact gutter width reconstructed; sources differ on Ionic vs Doric order" }) }),
  feat({ id: "faun36-fountain", kind: "pool", anchor: { centre: true }, size: [3.2, 2.2],
    prov: att("Jashemski 1993 Vol. II; PiP VI.12.2", "central marble fountain basin attested; exact rim size reconstructed"),
    record: rec(FAUN36_CTX, { object: "Central marble fountain basin", location: "Centre of First Peristyle 36, aligned before the Alexander Exedra 37",
      scale: "Drawn 3.2 by 2.2 m to fit the court", pose: "Central shallow fountain basin with jet base",
      surviving: "Marble basin base preserved in situ", repairs: "Repairs active in AD 79", source: "Jashemski 1993 Vol. II; PiP VI.12.2",
      uncertainty: "Exact basin dimensions and jet profile are reconstructed" }) }),
];
export const FAUN_39_FEATURES: readonly AttestedFeature[] = [
  feat({ id: "faun39-gutter", kind: "gutter", anchor: { centre: true },
    prov: att("P-LOD r6-i12-p2 (CC BY); Hoffmann and Faber 2009: perimeter gutter around Great Doric peristyle garden 39"),
    record: rec(FAUN39_CTX, { object: "Perimeter drainage gutter", location: "Around the open garden 39 inside Great Doric peristyle 40",
      material: "tufa stone channel", scale: "Drawn .16 m inside stylobate", pose: "Continuous perimeter channel",
      surviving: "Stylobate and channel preserved in situ", source: "P-LOD r6-i12-p2; Hoffmann and Faber 2009",
      uncertainty: "Planting pattern inside the 24.5 by 27.5 m garden is reconstructed by analogy; no central pool attested" }) }),
];

// --- House of the Ceii (I.6.15, P-LOD r1-i6-p15, viridarium h) ---
const CEII_CTX = "Walled viridarium h, House of the Ceii (I.6.15), Pompeii";
export const CEII_FEATURES: readonly AttestedFeature[] = [
  feat({ id: "ceii-gutter", kind: "gutter", anchor: { centre: true },
    prov: recon("Jashemski 1993 Vol. II; PiP I.6.15", "rainwater gutter along east and south edges draining to cistern; four-sided ring simplified"),
    record: rec(CEII_CTX, { object: "Rainwater drainage gutter to cistern", location: "East and south edges of viridarium h",
      material: "plastered masonry channel", scale: "Drawn .16 m along court edge", pose: "Draining into household cistern",
      surviving: "Preserved in situ alongside the paradeisos and Nilotic wall frescoes", source: "Jashemski 1993 Vol. II; PiP I.6.15",
      uncertainty: "North and west gutter segments simplified; wall frescoes not separately modelled" }) }),
  feat({ id: "ceii-dove", kind: "statuette", shape: "dog-bird", anchor: { side: "N", t: .5, inset: .7 },
    prov: { basis: "hypothesis", source: "Jashemski 1993 Vol. II; PiP I.6.15", note: "marble dove (0.29 m) found in adjacent kitchen, proposed as garden fixture; garden spot is a hypothesis" },
    record: rec(CEII_CTX, { object: "Small marble dove statuette (0.29 m)", location: "Found in adjacent kitchen; placed on north side of viridarium h as hypothesis",
      scale: "0.29 m recorded; drawn on low plinth", pose: "Perched bird", surviving: "Recorded in excavation archive",
      source: "Jashemski 1993 Vol. II; PiP I.6.15", uncertainty: "Original display spot in viridarium h is a hypothesis" }) }),
];

// --- House of Julius Polybius (IX.13.1-3, P-LOD r9-i13-p1, peristyle cc) ---
// Open source quoting Jashemski's memoir (PiP IX.13.3 p. 18, digs 1964 and 1966, photos 1972-73):
// one large root cavity in the NW corner (fig, Ficus carica), five more large root cavities, a row of small
// cavities on the east and south edges, stake holes and four-holed terracotta planting pots. Only fig is identified.
const POLY_SRC = "Jashemski digs 1964 and 1966 (photos 1972-73), memoir quoted in PiP IX.13.3 p. 18";
const POLY_CTX = "Peristyle garden cc, House of Julius Polybius (IX.13.1-3), Pompeii";
export const POLYBIUS_FEATURES: readonly AttestedFeature[] = [
  feat({ id: "polybius-gutter", kind: "gutter", anchor: { centre: true },
    prov: att(POLY_SRC, "peristyle drainage gutter framing the excavated garden"),
    record: rec(POLY_CTX, { object: "Peristyle drainage gutter", location: "Around peristyle cc", date: "AD 79 state; dug 1964 and 1966",
      material: "masonry channel", scale: "Drawn .16 m inside colonnade", pose: "Continuous perimeter channel",
      surviving: "Excavated 1964 and 1966, photographed 1972-73", source: POLY_SRC,
      uncertainty: "Exact gutter profile reconstructed" }) }),
];
export const POLYBIUS_PLANTS: readonly AttestedPlant[] = [
  {
    id: "polybius-fig-nw", species: "fig", anchor: { corner: "NW", inset: 1.5 }, staked: true,
    provenance: att(POLY_SRC, "large root cavity in NW corner identified as fig (Ficus carica); stake holes attested"),
    record: rec(POLY_CTX, { object: "Fig tree (Ficus carica) root cavity with stake holes", location: "North-west corner of peristyle cc",
      date: "AD 79 state; dug 1964 and 1966", material: "root cavity cast", scale: "Large tree cavity", pose: "Staked fruit tree",
      surviving: "Root cavity cast and stake holes recorded 1964/1966", source: POLY_SRC,
      uncertainty: "Exact corner inset and canopy height reconstructed; NW position and fig species attested" }),
  },
  ...([
    ["polybius-cavity-1", { side: "N", t: .62, inset: 2.2 }, true],
    ["polybius-cavity-2", { centre: true, dx: -1.4, dz: -.6 }, false],
    ["polybius-cavity-3", { centre: true, dx: 1.5, dz: 1.0 }, true],
    ["polybius-cavity-4", { side: "W", t: .38, inset: 2.0 }, false],
    ["polybius-cavity-5", { side: "S", t: .58, inset: 2.2 }, false],
  ] as const).map(([id, anchor, staked]) => ({
    id, species: "pomegranate" as const, anchor, staked,
    provenance: att(POLY_SRC, "large root cavity position attested (five additional large cavities); species not identified (reconstructed canopy)"),
    record: rec(POLY_CTX, { object: "Large tree root cavity (unidentified species)", location: "Open court of peristyle cc",
      date: "AD 79 state; dug 1964 and 1966", material: "root cavity cast", scale: "Large tree cavity", pose: staked ? "Staked tree" : "Free-standing tree",
      surviving: "Five large cavities recorded beside the NW fig", source: POLY_SRC,
      uncertainty: "Cavity count attested; species unidentified (drawn as reconstructed fruit-tree canopy) and exact coordinates inferred" }),
  })),
  ...([
    ["polybius-edge-e1", { side: "E", t: .25, inset: 1.0 }],
    ["polybius-edge-e2", { side: "E", t: .5, inset: 1.0 }],
    ["polybius-edge-e3", { side: "E", t: .75, inset: 1.0 }],
    ["polybius-edge-s1", { side: "S", t: .25, inset: 1.0 }],
    ["polybius-edge-s2", { side: "S", t: .5, inset: 1.0 }],
    ["polybius-edge-s3", { side: "S", t: .75, inset: 1.0 }],
  ] as const).map(([id, anchor]) => ({
    id, species: "myrtle" as const, anchor,
    provenance: att(POLY_SRC, "row of small root cavities on east and south edges with stake holes and four-holed terracotta pots; species reconstructed"),
    record: rec(POLY_CTX, { object: "Small root cavity and four-holed terracotta planting pot", location: "East and south edges of peristyle cc",
      date: "AD 79 state; dug 1964 and 1966", material: "root cavity and terracotta pot with four holes", scale: "Small shrub cavity",
      pose: "Planted along perimeter edge", surviving: "Row of small cavities and four-holed pots recorded", source: POLY_SRC,
      uncertainty: "East/south edge row attested; species unidentified (reconstructed as low shrub)" }),
  })),
];

// --- Garden of the Fugitives (I.21.2, P-LOD r1-i21-p2, space 12) ---
export const FUGITIVES_PLANTING: Provenance = {
  basis: "attested",
  source: "Jashemski 1979 (root-cavity casts of Maiuri 1961-62 excavation); Venner JRA (post-62 CE reuse)",
  note: "post-earthquake commercial vineyard (62-79 CE) with aligned rows of staked grapevines (Vitis vinifera) and fruit trees",
};
export const FUGITIVES_PERGOLA: Provenance = {
  basis: "attested",
  source: "Jashemski 1979; PiP I.21.2",
  note: "outdoor summer triclinium dining area shaded by pergola at the vineyard edge; paved pad dimensions reconstructed",
};

// --- House of Octavius Quartio / Loreius Tiburtinus (II.2.2, P-LOD r2-i2-p2, spaces i and l) ---
export const QUARTIO_PLANTING: Provenance = {
  basis: "attested",
  source: "Jashemski 1979, 1993 Vol. II (root-cavity casts of II.2.2)",
  note: "orchard and ornamental plantings (fruit trees, cypress, laurel, box, myrtle, acanthus, oleander) flanking the euripus canals",
};
const QUARTIO_CTX = "Lower garden l, House of Octavius Quartio (II.2.2), Pompeii";
export const QUARTIO_UPPER_FEATURES: readonly AttestedFeature[] = [
  feat({ id: "quartio-upper-euripus", kind: "pool", anchor: { centre: true }, size: [8.4, 1.0],
    prov: att("Jashemski 1993 Vol. II; PiP II.2.2", "upper terrace euripus canal attested; drawn to fit room i"),
    record: rec("Upper terrace garden i, House of Octavius Quartio (II.2.2), Pompeii", {
      object: "Upper terrace euripus water canal", location: "Transverse upper terrace i behind the house",
      material: "plastered masonry and marble rim", scale: "Drawn 8.4 by 1.0 m inside room i", pose: "Long transverse canal feeding the lower euripus",
      surviving: "Preserved in situ", repairs: "Post-62 CE conversion into urban villa landscape", source: "Jashemski 1993 Vol. II; PiP II.2.2",
      uncertainty: "Exact masonry width simplified to fit P-LOD room i opening" }) }),
];
export const QUARTIO_LOWER_FEATURES: readonly AttestedFeature[] = [
  feat({ id: "quartio-lower-euripus", kind: "pool", anchor: { centre: true }, size: [26, 2.0],
    prov: att("Jashemski 1979, 1993 Vol. II; PiP II.2.2", "longitudinal euripus canal bisecting lower garden l; length fitted to court"),
    record: rec(QUARTIO_CTX, { object: "Lower longitudinal euripus canal", location: "Central north-south axis of lower garden l",
      material: "plastered masonry and marble", scale: "Drawn 26 by 2.0 m along court axis", pose: "Long decorative fish canal flanked by pergolas",
      surviving: "Preserved in situ", repairs: "Built in post-62 CE remodelling", source: "Jashemski 1979, 1993 Vol. II; PiP II.2.2",
      uncertainty: "Fountain cascade details simplified; pergola walkways represented by canal walk" }) }),
  feat({ id: "quartio-statue-w", kind: "statuette", shape: "boy", anchor: { side: "W", t: .35, inset: 1.0 },
    prov: att("PiP II.2.2; Jashemski 1993 Vol. II", "Egyptianizing and mythological garden statuettes attested along the euripus; spot reconstructed"),
    record: rec(QUARTIO_CTX, { object: "Garden statuette beside the euripus", location: "Along the lower garden canal",
      scale: "Drawn 1.2 m on plinth", pose: "Standing figure", surviving: "Excavated marble statuettes",
      source: "PiP II.2.2; Jashemski 1993 Vol. II", uncertainty: "Exact findspot reconstructed" }) }),
  feat({ id: "quartio-statue-e", kind: "herm", shape: "double-herm", anchor: { side: "E", t: .65, inset: 1.0 },
    prov: att("PiP II.2.2; Jashemski 1993 Vol. II", "garden sculpture along the euripus; spot reconstructed"),
    record: rec(QUARTIO_CTX, { object: "Marble garden herm beside the euripus", location: "Along the lower garden canal",
      scale: "Drawn 1.6 m", pose: "Upright shaft", surviving: "Excavated garden sculptures",
      source: "PiP II.2.2; Jashemski 1993 Vol. II", uncertainty: "Exact findspot reconstructed" }) }),
];

// --- Praedia of Julia Felix (II.4.3, P-LOD r2-i4-p3, peristyle park 9) ---
export const JULIA_FELIX_PLANTING: Provenance = {
  basis: "attested",
  source: "Jashemski 1979, 1993 Vol. II (II.4.3)",
  note: "post-62 CE leisure and orchard garden (pomegranate, fig and ornamental plantings) around the central euripus",
};
const JF_CTX = "Great peristyle garden 9, Praedia of Julia Felix (II.4.3), Pompeii";
export const JULIA_FELIX_FEATURES: readonly AttestedFeature[] = [
  feat({ id: "jf-euripus", kind: "pool", anchor: { centre: true }, size: [24, 3.2],
    prov: att("PiP II.4.3; Jashemski 1993 Vol. II", "central ornamental euripus canal attested; fitted to P-LOD peristyle 9"),
    record: rec(JF_CTX, { object: "Central euripus fishpond canal", location: "Central axis of great peristyle garden 9",
      material: "marble-lined masonry", scale: "Drawn 24 by 3.2 m to fit peristyle 9 opening", pose: "Long axial water canal",
      surviving: "Preserved in situ", repairs: "Post-62 CE commercial bath and rental conversion (painted rental notice)", source: "PiP II.4.3; Jashemski 1993 Vol. II",
      uncertainty: "Bridges and small niches simplified" }) }),
  feat({ id: "jf-statue-1", kind: "statuette", shape: "boy", anchor: { poolEnd: -1 },
    prov: att("PiP II.4.3; MANN: marble and terracotta statuettes from the euripus garden", "existence attested; spot past canal end reconstructed"),
    record: rec(JF_CTX, { object: "Marble/terracotta garden statuette", location: "Great euripus garden 9",
      material: "marble and terracotta", scale: "Drawn 1.2 m on plinth", pose: "Standing figure", surviving: "Naples Archaeological Museum",
      source: "PiP II.4.3; Jashemski 1993 Vol. II", uncertainty: "Exact placement along the canal is reconstructed" }) }),
  feat({ id: "jf-statue-2", kind: "statuette", shape: "dog-bird", anchor: { poolEnd: 1 },
    prov: att("PiP II.4.3; MANN: marble and terracotta statuettes from the euripus garden", "existence attested; spot past canal end reconstructed"),
    record: rec(JF_CTX, { object: "Garden sculpture near the euripus", location: "Great euripus garden 9",
      material: "marble", scale: "Drawn 0.8 m on plinth", pose: "Sculpture group", surviving: "Naples Archaeological Museum",
      source: "PiP II.4.3; Jashemski 1993 Vol. II", uncertainty: "Exact placement along the canal is reconstructed" }) }),
];

// --- House of Marcus Lucretius (IX.3.5, P-LOD r9-i3-p5, viridarium 29) ---
const LUCRETIUS_CTX = "Raised viridarium 29, House of Marcus Lucretius (IX.3.5), Pompeii";
export const LUCRETIUS_FEATURES: readonly AttestedFeature[] = [
  feat({ id: "lucretius-fountain", kind: "pool", anchor: { centre: true }, size: [1.6, 1.2],
    prov: att("Jashemski 1993 Vol. II; PiP IX.3.5", "aedicula fountain and basin in the raised garden; size fitted to court 29"),
    record: rec(LUCRETIUS_CTX, { object: "Fountain basin of the raised theatrical viridarium", location: "Viridarium 29 on visual axis from atrium and tablinum",
      material: "marble and mosaic", scale: "Drawn 1.6 by 1.2 m", pose: "Central fountain pool below rear aedicula niche",
      surviving: "Preserved in situ", source: "Jashemski 1993 Vol. II; PiP IX.3.5",
      uncertainty: "Raised 1 m earth terrace height is not altered (house plan floor stays fixed); basin size fitted" }) }),
  feat({ id: "lucretius-silenus", kind: "statuette", shape: "boy", anchor: { side: "N", t: .35, inset: .5 },
    prov: att("Jashemski 1993 Vol. II; PiP IX.3.5", "dense Bacchic statuary programme (16 marble figures including Silenus, satyrs, animals); representative spots reconstructed"),
    record: rec(LUCRETIUS_CTX, { object: "Bacchic garden statuette (Silenus/satyr)", location: "Raised viridarium 29",
      scale: "Small marble statuette on plinth", pose: "Standing figure", surviving: "Naples Archaeological Museum",
      source: "Jashemski 1993 Vol. II; PiP IX.3.5", uncertainty: "Representative subset of 16 attested pieces; exact spot reconstructed" }) }),
  feat({ id: "lucretius-animal", kind: "statuette", shape: "dog-boar", anchor: { side: "S", t: .65, inset: .5 },
    prov: att("Jashemski 1993 Vol. II; PiP IX.3.5", "animal statuettes attested in viridarium 29; spot reconstructed"),
    record: rec(LUCRETIUS_CTX, { object: "Marble animal garden statuette", location: "Raised viridarium 29",
      scale: "Small marble group on plinth", pose: "Animal group", surviving: "Naples Archaeological Museum",
      source: "Jashemski 1993 Vol. II; PiP IX.3.5", uncertainty: "Exact spot reconstructed" }) }),
  feat({ id: "lucretius-oscillum", kind: "oscillum", shape: "disc", anchor: { side: "W", t: .5 },
    prov: att("Jashemski 1993 Vol. II; PiP IX.3.5", "hanging marble oscilla attested; gap reconstructed"),
    record: rec(LUCRETIUS_CTX, { object: "Hanging marble oscillum", location: "Portico edge of viridarium 29",
      scale: "Disc about 0.3 m", pose: "Hung between supports", surviving: "Recorded in excavation",
      source: "Jashemski 1993 Vol. II; PiP IX.3.5", uncertainty: "Exact hanging spot reconstructed" }) }),
];

// --- House of the Menander (I.10.4, P-LOD r1-i10-p4, peristyle c) & Fountain Houses (VI.8.22, VI.8.23) ---
export const MENANDER_FEATURES: readonly AttestedFeature[] = [
  feat({ id: "menander-gutter", kind: "gutter", anchor: { centre: true },
    prov: att("P-LOD r1-i10-p4 (CC BY); Ling 1997: peristyle drainage gutter around garden c"),
    record: rec("Peristyle c, House of the Menander (I.10.4), Pompeii", {
      object: "Peristyle rainwater gutter", location: "Around peristyle c", material: "stone channel",
      scale: "Drawn .16 m inside colonnade", pose: "Continuous perimeter channel", surviving: "Preserved in situ",
      source: "P-LOD r1-i10-p4; Ling 1997", uncertainty: "Planting reconstructed by analogy" }) }),
];

export const FOUNTAIN_HOUSE_FEATURES = (id: string, ctx: string, size: [number, number]): readonly AttestedFeature[] => [
  feat({ id: id + "-nymphaeum", kind: "pool", anchor: { centre: true }, size,
    prov: att("P-LOD (CC BY); Mau 1899 ch. 40: mosaic nymphaeum fountain basin"),
    record: rec(ctx, { object: "Mosaic nymphaeum fountain basin", location: ctx, material: "marble basin with glass-paste mosaic niche",
      scale: `Drawn ${size[0]} by ${size[1]} m to fit court`, pose: "Fountain basin facing reception axis",
      surviving: "Preserved in situ", source: "P-LOD; Mau 1899 ch. 40", uncertainty: "Exact basin projection simplified to court footprint" }) }),
];
