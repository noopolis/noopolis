// Attested garden features of the House of the Golden Cupids (VI.16.7, P-LOD r6-i16-p7, peristyle F), one record
// each in the archaeology record format. Sources read for facts only (restricted, never traced or copied):
//  - PiP: Pompeii in Pictures, VI.16.7 parts 3 to 15 (J. and B. Dunn), captions that cite Jashemski 1979, 1993 vol. 2
//    pp. 158-164, Notizie degli Scavi 1907 pp. 554-593 and Boyce 1937.
//  - H14: L. A. Hughes, "Sculpting theatrical performance at Pompeii's Casa degli Amorini Dorati", Logeion 4 (2014).
//  - PG: Archaeological Park of Pompeii, A Guide to the Pompeii Excavations (2016), p. 67 (c. 2015, not open).
// Planting itself is not recorded in these sources: every species and bed is reconstruction by analogy.
import type { AttestedFeature, GardenRecord, Provenance } from "./ancient-garden-types.ts";

const NONE = "not recorded in the sources read";
const DATE = "AD 79 state; most garden pieces Claudian or Neronian (H14 p. 236); excavated 1903-1905";
const attested = (source: string, note?: string): Provenance => ({ basis: "attested", source, ...(note && { note }) });
const recon = (source: string, note: string): Provenance => ({ basis: "reconstructed", source, note });

function record(r: Partial<GardenRecord> & Pick<GardenRecord, "object" | "location" | "source" | "uncertainty">): GardenRecord {
  return {
    context: "Peristyle garden F, House of the Golden Cupids (VI.16.7), Pompeii", date: DATE, scale: NONE, material: "marble",
    pose: NONE, surviving: NONE, repairs: "Many pieces were damaged before 79 and awaited restoration (H14 p. 236)", ...r,
  };
}

const rich = (o: Omit<AttestedFeature, "provenance"> & { prov: Provenance }): AttestedFeature => {
  const { prov, ...rest } = o;
  return { ...rest, provenance: prov };
};

export const GOLDEN_CUPIDS_FEATURES: readonly AttestedFeature[] = [
  rich({ id: "pool", kind: "pool", anchor: { centre: true }, size: [5.2, 2],
    prov: { basis: "attested", source: "PiP part 4 and quickie captions; Jashemski photos 1968", note: "position attested (centre of the garden), size reconstructed" },
    record: record({ object: "Rectangular marble pool", location: "Centre of the peristyle garden (PiP: 'In the centre is a marble pool')",
      scale: "Not measured in the sources read; drawn 5.2 by 2.0 m to fit the court", pose: "Long axis along the court, centred",
      surviving: "Visible in Jashemski photographs 1968 and in 2015-2016 photographs", source: "PiP part 4 (photos 1968, 2015, 2016) and the Golden Cupids quickie page",
      uncertainty: "Size, depth and rim profile are reconstructed; lead pipe feed not located" }) }),
  rich({ id: "gutter", kind: "gutter", anchor: { centre: true },
    prov: attested("PiP parts 3 and 9 captions: gutter with lead pipe near the north and east edges, Jashemski photo 1978 J78f0215"),
    record: record({ object: "Gutter with lead pipe", location: "Around the edge of the peristyle, north and east edges recorded", material: "stone channel with lead pipe",
      scale: "Width not recorded; drawn .16 m inside the colonnade line", pose: "Continuous along the colonnade line (north and east edges attested)",
      surviving: "Present in 1978 and 2016 photographs", source: "PiP parts 3 and 9", uncertainty: "South and west continuation inferred from 'around the edge'" }) }),
  rich({ id: "boy-statuette", kind: "statuette", shape: "boy", anchor: { corner: "NE", inset: .8 },
    prov: attested("PiP part 15: Jashemski photo 1968 J68f0084", "marble statuette of a young boy on a pedestal in the north-east corner of the garden"),
    record: record({ object: "Statuette of a young boy on a pedestal", location: "North-east corner of the garden area", scale: "Statuette height not recorded; drawn 1.2 m with pedestal",
      pose: "Standing on a pedestal", source: "PiP part 15", uncertainty: "Pedestal height and the figure's pose are reconstructed" }) }),
  rich({ id: "dog-boar", kind: "statuette", shape: "dog-boar", anchor: { side: "S", t: .35, inset: .9 },
    prov: attested("PiP part 6: marble statuette of a dog biting a boar, SAP 20370", "south side of the garden; spot along the side inferred"),
    record: record({ object: "Statuette group of a dog biting a boar (SAP 20370)", location: "South side of the peristyle garden",
      scale: "Not recorded; drawn .8 m wide on a plinth", pose: "Dog biting boar", surviving: "Shown in the 'A Day in Pompeii' exhibition, Melbourne 2009",
      source: "PiP part 6", uncertainty: "Position along the south side is inferred; plinth is reconstructed" }) }),
  rich({ id: "dog-bird", kind: "statuette", shape: "dog-bird", anchor: { side: "S", t: .65, inset: .9 },
    prov: attested("PiP part 6: marble statuette of a dog or cat killing a bird, SAP 20372", "south side of the garden; spot along the side inferred"),
    record: record({ object: "Statuette of a dog or cat killing a bird (SAP 20372)", location: "South side of the peristyle garden",
      scale: "Not recorded; drawn .5 m wide on a plinth", pose: "Animal over a bird", surviving: "Shown in the 'A Day in Pompeii' exhibition, Melbourne 2009",
      source: "PiP part 6", uncertainty: "Position along the south side is inferred; whether dog or cat is open" }) }),
  rich({ id: "satyr-relief-post", kind: "relief-post", anchor: { corner: "SE", inset: .8 },
    prov: attested("PiP part 6: marble post with relief of a young satyr and Silenus sacrificing, found 1904; masks of Pan and a maenad on the back", "from the south-east corner of the garden"),
    record: record({ object: "Marble post with relief of a satyr and Silenus at an altar; masks on the reverse", location: "South-east corner of the peristyle garden",
      scale: "Not recorded; drawn .56 by 1.1 m", pose: "Free-standing flat post, relief on the front, masks on the back", repairs: NONE,
      source: "PiP part 6", uncertainty: "Facing direction and base are reconstructed" }) }),
  rich({ id: "sundial", kind: "sundial", anchor: { side: "N", t: .55, inset: 1 },
    prov: attested("PiP part 13: sundial found 1904, photographed in the garden near the north portico (Warsher 498); Powers 2023 p. 129", "spot along the north side inferred"),
    record: record({ object: "Marble and bronze sundial with a bronze gnomon", location: "In the garden near the north portico", material: "marble with bronze gnomon",
      scale: "Not recorded; drawn on a .8 m column", pose: "Concave dial with hour lines, vine tendrils in relief on the sides, front corners lost",
      surviving: "Lost front corners (feline paws proposed)", source: "PiP part 13 quoting Powers 2023", uncertainty: "Column support and exact spot are reconstructed" }) }),
  rich({ id: "bust-poppaeus", kind: "bust", anchor: { side: "S", t: 3.5 / 6, inset: .55 },
    prov: attested("PiP part 6: portrait bust with an iron pin in its base, found in the third gap of the south portico from the south-west corner (NSc 1907 p. 593 fig. 41)", "drawn on a pilaster just inside the colonnade line"),
    record: record({ object: "Portrait bust of a young man (late Tiberian style) on a pilaster", location: "Third gap of the south portico, counted from the south-west corner",
      scale: "Not recorded; drawn 1.4 m with pilaster", pose: "Iron pin in the base shows it stood on a pilaster", surviving: "Now in the Antiquarium",
      source: "PiP part 6 citing NSc 1907 p. 593 and PPM V p. 746", uncertainty: "Pilaster offset from the colonnade line is reconstructed" }) }),
  rich({ id: "herm-a", kind: "herm", shape: "double-herm", anchor: { poolEnd: -1 },
    prov: recon("H14 p. 236: double-headed Dionysiac herms among the garden pieces", "existence attested, position not recorded"),
    record: record({ object: "Double-headed Dionysiac herm", location: "Garden, exact spot not recorded; drawn past one end of the pool",
      pose: "Four-sided shaft, two heads", source: "H14 pp. 236, 241", uncertainty: "Position, count and heads are reconstructed" }) }),
  rich({ id: "herm-b", kind: "herm", shape: "menander-herm", anchor: { poolEnd: 1 },
    prov: recon("H14 p. 239: portrait herm of Menander", "existence attested, position not recorded"),
    record: record({ object: "Portrait herm of Menander", location: "Garden, exact spot not recorded; drawn past one end of the pool",
      pose: "Four-sided shaft, one portrait head", source: "H14 p. 239", uncertainty: "Position is reconstructed" }) }),
];

const OSCILLA: readonly [string, "N" | "S" | "E" | "W", number, string, "mask" | "oscillum"][] = [
  ["mask-maenad", "N", 5.5 / 6, "marble mask of a maenad", "mask"],
  ["mask-satyr", "W", 4.5 / 5, "marble mask of a youthful satyr", "mask"],
  ["oscillum-centaur", "S", .5 / 6, "oscillum with a centaur", "oscillum"],
  ["oscillum-a", "S", 2.5 / 6, "oscillum", "oscillum"],
  ["oscillum-b", "S", 4.5 / 6, "oscillum", "oscillum"],
  ["oscillum-c", "N", 1.5 / 6, "oscillum", "oscillum"],
  ["oscillum-d", "N", 3.5 / 6, "oscillum", "oscillum"],
  ["oscillum-e", "E", 1.5 / 5, "oscillum", "oscillum"],
  ["oscillum-f", "W", 2.5 / 5, "oscillum", "oscillum"],
];
export const GOLDEN_CUPIDS_OSCILLA: readonly AttestedFeature[] = OSCILLA.map(([id, side, t, what, kind], i) => ({
  id, kind, shape: kind === "mask" ? "mask" : "disc", anchor: { side, t },
  provenance: i < 2
    ? attested("PiP part 6: Jashemski photos 1977 J77f0562, J77f0564", "mask hung between the columns in the north-west corner of the peristyle")
    : recon("H14 p. 239 and PiP part 9: oscilla with maenads, centaurs and masks hung between the columns", "existence attested, hanging gap reconstructed"),
  record: record({ object: what, location: i < 2 ? "Between columns, north-west corner of the peristyle" : "Between columns of the portico, gap not recorded",
    material: "marble, double-faced", scale: "Disc about .3 m", pose: "Hung between columns, free to turn",
    surviving: "Pieces in the Antiquarium (centaur oscillum photographed 2021)", source: "H14 p. 239; PiP parts 6 and 9",
    uncertainty: i < 2 ? "Exact gap along the side inferred" : "Gap, count and motif of each disc are reconstructed" }),
}));

export const GOLDEN_CUPIDS_PINAKES: readonly AttestedFeature[] = [
  ["pinax-masks", .08, attested("PiP part 6: marble relief with three tragic masks and a satyr found embedded in the west corner of the south wall"), "Relief with three tragic masks and a satyr", "Set into the south wall, west corner"],
  ["pinax-venus", .5, attested("PiP part 6: site of a marble relief of Venus and Cupid on the south wall of the south portico", "spot along the wall inferred"), "Relief of Venus and Cupid (site)", "Set into the south wall of the south portico"],
  ["pinax-c", .72, recon("H14 p. 236: figural marble panels (pinakes) in the south wall of the peristyle", "count and spots reconstructed"), "Figural marble panel", "South wall of the peristyle"],
].map(([id, t, prov, what, where]) => ({
  id: id as string, kind: "pinax" as const, anchor: { side: "S" as const, t: t as number }, provenance: prov as Provenance,
  record: record({ object: what as string, location: where as string, scale: "Panel about .6 m square", material: "marble relief panel",
    pose: "Set into the plaster of the wall", source: "H14 p. 236; PiP part 6", uncertainty: "Spot along the wall and panel size are reconstructed" }),
}));

export const STAIR_FORECOURT: Provenance = {
  basis: "hypothesis", source: "H14 pp. 235, 241-242: elevated west end of the garden with a central stair between Corinthian pillars, read as a stage of about 6 by 15 m",
  note: "the stage reading is Hughes's interpretation; a paved, unplanted 3 m forecourt before the stair is drawn, ground treatment reconstructed",
};
