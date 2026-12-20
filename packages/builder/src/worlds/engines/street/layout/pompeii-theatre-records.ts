// One record per feature of the Large Theatre (VIII.7.20) as the model now draws it. Each record keeps object, context,
// date, location, scale, material, surviving parts, later repairs, source and uncertainty as separate fields, and says
// whether the drawing is attested, reconstructed or a hypothesis. Sources are listed in docs/cities/pompeii/theatre.md.
// MAU = August Mau, Pompeii: Its Life and Art, 2nd ed. 1902 (1899 text), ch. XXI, public domain. GUIDE = Board of Cultural
// Heritage of Pompeii, A Guide to the Pompeii Excavations (2015), p.113, not openly licensed: facts only, nothing traced.
export type Status = "attested" | "reconstructed" | "hypothesis" | "inferred" | "not-modelled";

export interface TheatreRecord {
  readonly id: string;
  readonly object: string;
  readonly context: string;
  readonly date: string;
  readonly location: string;
  readonly scale: string;
  readonly material: string;
  readonly surviving: string;
  readonly repairs: string;
  readonly source: string;
  readonly uncertainty: string;
  readonly status: Status;
  /** What the viewer shows next to the object. */
  readonly label: string;
}

const MAU = "Mau 1899 ch. XXI";
const GUIDE = "park guide p.113 (facts only)";

export const THEATRE_RECORDS: readonly TheatreRecord[] = [
  {
    id: "velarium-sockets", object: "Basalt blocks with round mast holes", context: "Inside face of the outer wall of the summa cavea, near the top",
    date: "Augustan works, adopted with the velarium (Artorius Primus, GUIDE)", location: "Rim of the cavea, inside",
    scale: "Count not recorded; 33 drawn at even spacing", material: "Basalt, with wedge-shaped cornice pieces cut for the masts",
    surviving: "Blocks with holes seen in Mau fig. 65; cornice incisions surely ancient", repairs: "Upper wall rebuilt in modern times; the ancient date of the basalt blocks is doubted",
    source: `${MAU} p.144; ${GUIDE}`, uncertainty: "Existence attested. Number and spacing reconstructed. Ancient date of the blocks doubted by Mau.",
    status: "attested", label: "Mast sockets (attested; count and spacing reconstructed)",
  },
  {
    id: "velarium-awning", object: "Velarium, linen awning on masts", context: "Stretched from the rim masts over cavea and orchestra to the roof of the stage; used on warm days",
    date: "Augustan works, before AD 79", location: "Over the cavea and orchestra", scale: "About 60 m across, drawn from socket to stage line",
    material: "Linen sails, wooden masts, ropes", surviving: "Nothing but the sockets", repairs: "None recorded",
    source: `${MAU} p.144; ${GUIDE}`, uncertainty: "Panel layout, mast height, rope runs and the furled bundles are reconstructed. The stage roof left no trace (Mau p.146).",
    status: "reconstructed", label: "Velarium (reconstructed): deployed on warm days in the hours of a performance, furled otherwise",
  },
  {
    id: "crypta", object: "Crypta, the vaulted corridor under the summa cavea", context: "Runs along the top of the media cavea; four doors from outside, six doors into the media cavea",
    date: "Holconii, about 3 to 2 BC, on an older corridor (MAU inscription)", location: "Between media and summa cavea", scale: "About 3.4 m wide and 3.8 m to the crown (reconstructed)",
    material: "Tufa blocks and opus reticulatum with plaster", surviving: "Corridor, doors and the outer arches that carry it", repairs: "Rebuilt in the Augustan period by M. Holconius Rufus and M. Holconius Celer",
    source: `${MAU} pp.143-144, 148-149; ${GUIDE}`, uncertainty: "Count of doors attested. Width, height and the places of the four outer doors along the drum are reconstructed.",
    status: "attested", label: "Crypta (attested): covered corridor, 4 outer doors and 6 vomitoria; sizes reconstructed",
  },
  {
    id: "outer-stairs", object: "Stairs up the outside of the drum", context: "Reach the four crypta doors: a steep passage from Stabian Street, alleys and the Triangular Forum",
    date: "Not recorded", location: "Along the outside of the drum", scale: "24 steps each, reconstructed", material: "Tufa",
    surviving: "Stairways named by Mau, not their form", repairs: "None recorded", source: `${MAU} p.144`,
    uncertainty: "That four doors exist is attested. The flights hugging the drum are a reconstruction fitted inside the baked footprint.",
    status: "reconstructed", label: "Outside stairs (reconstructed)",
  },
  {
    id: "vomitoria", object: "Six doors from the crypta into the media cavea, with stairs", context: "Stairs divide the media cavea into five wedges (cunei) with a small block at each end",
    date: "Original plan, Tufa period", location: "Inner wall of the crypta", scale: "About 1.3 m wide", material: "Tufa",
    surviving: "Door and stair pattern", repairs: "Marble seats added in the Augustan period",
    source: `${MAU} pp.143-144; ${GUIDE}`, uncertainty: "Count attested. Door width reconstructed.", status: "attested", label: "Vomitoria (attested, 6 doors)",
  },
  {
    id: "parodoi", object: "Parodoi, two vaulted passages into the orchestra", context: "Under the tribunalia; a satyr head on the keystone of the west outer arch; the architect's inscription near the east door",
    date: "Outer doorways belong to the original structure; tribunalia Augustan", location: "Either end of the stage run", scale: "About 3.4 m wide, 3.5 m to the crown (reconstructed)",
    material: "Tufa vaults", surviving: "Passages, the satyr keystone, the inscription M. Artorius M. l. Primus, architectus", repairs: "Tribunalia built or rebuilt by the Holconii",
    source: `${MAU} pp.142, 145, 150, 152; ${GUIDE}`, uncertainty: "Existence, satyr keystone and inscription attested. Length, width and height reconstructed. Mau notes the passages may once have led to seats, not the orchestra.",
    status: "attested", label: "Parodos (attested): vaulted entry to the orchestra; satyr keystone west, architect's plaque east",
  },
  {
    id: "tribunalia", object: "Tribunalia over the parodoi", context: "Seats of the magistrate who gave the play and, by inference, the priestesses",
    date: "Augustan, probably", location: "Either side of the orchestra", scale: "About 4.6 m by 3.4 m", material: "Marble over tufa vaults",
    surviving: "The vaulted supports and platforms", repairs: "None recorded", source: `${MAU} pp.144-145, 148-149`,
    uncertainty: "Who sat where is inferred from Rome (Vestals) and not stated for Pompeii.", status: "attested", label: "Tribunalia (attested); occupants inferred",
  },
  {
    id: "cavea-zones", object: "Ima, media and summa cavea", context: "Ima: four broad ledges for decurions. Media: twenty marble rows. Summa: at most four rows on the vault of the crypta",
    date: "Tufa benches Tufa period; marble seats Augustan", location: "Cavea on the hillside", scale: "About 5000 places (Mau p.143); row depth and rise reconstructed",
    material: "Marble over tufa", surviving: "Only a small part of the marble seats", repairs: "Marble seats, numbered places and the velarium added in the Augustan works (GUIDE)",
    source: `${MAU} pp.143-144, 149; ${GUIDE}`, uncertainty: "Zone names and row counts attested. Radii and heights reconstructed.", status: "attested", label: "Cavea: ima, media, summa (counts attested; sizes reconstructed)",
  },
  {
    id: "stage", object: "Pulpitum and scaenae frons", context: "Stage 120 by 24 Oscan feet, three doors in the rear wall, wooden floor, the room behind used as dressing room",
    date: "Stage a later addition (Mau p.152); present rear wall Augustan", location: "South-east side of the plan", scale: "About 33 m by 6.6 m, floor a little over 3 feet above the orchestra",
    material: "Brick and marble, wooden floor", surviving: "Walls, doors, niches", repairs: "Rear wall rebuilt in Augustan times",
    source: `${MAU} pp.145-147, 152`, uncertainty: "Stage roof: no trace (Mau p.146); none is drawn.", status: "attested", label: "Stage and scaenae frons (attested); stage roof not drawn",
  },
  {
    id: "audience", object: "Seated spectators", context: "Rank decided the zone: decurions on the ima ledges and in the orchestra, magistrate and priestesses on the tribunalia",
    date: "AD 79, inferred", location: "On the rows", scale: "A sample: one figure per 1.5 m of row, about 480 at the peak", material: "Figures of the standing figure model",
    surviving: "None", repairs: "None", source: `${MAU} pp.143-145 for the ranks; filling inferred`,
    uncertainty: "How full a show was is unknown. Zone filling (ima 95 percent, media 60, summa 50) is invented.", status: "inferred", label: "Audience (inferred): a sample of about 480 figures for about 5000 places, ranks by zone",
  },
  {
    id: "schedule", object: "Event hours", context: "Daytime scenic games; the simulated day has no calendar and is shown as a festival day",
    date: "AD 79, inferred", location: "Whole venue", scale: "Doors 08:30, performance 09:30 to 12:30, dispersal to 13:15", material: "Not applicable",
    surviving: "None", repairs: "None", source: "No source read states a show hour at Pompeii",
    uncertainty: "Every time is inferred. Only the use of a velarium on warm days is attested (GUIDE).", status: "inferred", label: "Venue times: inferred (no source states them)",
  },
  {
    id: "summa-passage", object: "Outside passage of the summa gallery", context: "A vaulted passage along the top of the summa cavea with 3 to 4 stairways, reaching the summa seats from outside",
    date: "Not recorded", location: "Outside the summa cavea", scale: "Door count uncertain; the passage does not run the full length", material: "Tufa vault",
    surviving: "Mau describes it as vaulted; no more", repairs: "None recorded", source: `${MAU} p.144`,
    uncertainty: "Not drawn. Mau gives the door count as uncertain and the passage as partial, so any geometry would be invented. The summa spectators have no drawn entrance of their own.",
    status: "not-modelled", label: "Summa gallery outside passage: not modelled (Mau p.144, door count uncertain)",
  },
  {
    id: "ad79-state", object: "State of the theatre in AD 79", context: "After the earthquake of AD 62 the Quadriporticus behind the stage became a gladiators' barracks (GUIDE p.114)",
    date: "AD 62 to 79", location: "Whole building", scale: "Not applicable", material: "Not applicable",
    surviving: "Not recorded in the sources read", repairs: "A secondary summary of Sear (Roman Theatres, 2006, pp.380-382) lists a fourth phase, AD 63 to 79, of repairs after the AD 62 earthquake with brick-faced work; Mau and the guide state none. Not checked against Sear itself",
    source: `${MAU}; ${GUIDE}; guide p.114; Sear 2006 via a secondary page`, uncertainty: "Repairs after AD 62 are likely, but whether the theatre was in use or closed for repair on the day of the eruption is not stated. The model shows it working, repaired.",
    status: "hypothesis", label: "Hypothesis: theatre repaired and in use in AD 79 (AD 63 to 79 repair phase, use not recorded)",
  },
];

export const recordOf = (id: string): TheatreRecord => {
  const record = THEATRE_RECORDS.find((r) => r.id === id);
  if (!record) throw new Error("no theatre record " + id);
  return record;
};
