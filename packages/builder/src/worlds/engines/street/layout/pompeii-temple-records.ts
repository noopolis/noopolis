// One record per thing the people of the four sanctuaries rest on that the viewer must not take for certain, in the same
// form as the theatre's (pompeii-theatre-records.ts). MAU = August Mau, Pompeii: Its Life and Art (1899 text), public domain.
import type { TheatreRecord } from "./pompeii-theatre-records.ts";
import { theatreNotes } from "./pompeii-theatre-notes.ts";
import { APOLLO, CAPITOLIUM, ISIS_TEMPLE, POMPEII_VENUE_DATA, VENUS, type VenueId } from "./pompeii-venue-schedule.ts";

const record = (r: Pick<TheatreRecord, "id" | "object" | "location" | "source" | "uncertainty" | "label"> & Partial<TheatreRecord>): TheatreRecord => ({
  context: "Offering at the altar before the steps", date: "AD 79", scale: "A sample of the crowd", material: "Not applicable", surviving: "Altar, steps and court",
  repairs: "After the earthquake of AD 62", status: "inferred", ...r,
});

export const TEMPLE_RECORDS: Readonly<Record<VenueId, readonly TheatreRecord[]>> = {
  [APOLLO]: [record({
    id: "offering", object: "Priest, three servers and worshippers", location: "Round the altar in the court", source: "Mau 1899 ch. X; ch. VII for the feast of Apollo and its games",
    uncertainty: "Altar and feast are attested, and the temple was in good order in AD 79. Who stood at the altar, how many came and where they stood are inferred.",
    label: "Offering on the feast of Apollo (feast attested; people and hour inferred)",
  })],
  [CAPITOLIUM]: [record({
    id: "offering", object: "Priest, three servers and men of the town", location: "Landing of the steps, and the Forum before them", source: "Mau 1899 ch. VIII", status: "hypothesis",
    uncertainty: "The altar on the landing is attested. Mau has the temple in ruins in AD 79 and its worship held elsewhere for the time; this model shows it whole and in use.",
    label: "Hypothesis: Capitolium whole and in use in AD 79 (Mau: in ruins)",
  })],
  [ISIS_TEMPLE]: [record({
    id: "service", object: "Priests in linen, a priestess and worshippers", context: "Two services a day", location: "Portico, altar and court", source: "Mau 1899 ch. XXV pp. 174 to 178; Apuleius, Metamorphoses XI.20",
    uncertainty: "The two daily services, the priests above the steps and the priest at the altar are attested, in part from Rome and from a painting at Herculaneum. The number of people and their places are inferred.",
    label: "Services of Isis (attested); number of people and places (inferred)",
  })],
  [VENUS]: [record({
    id: "offering", object: "Priestess, three servers and worshippers", location: "Round the altar in the court", source: "Mau 1899 ch. II and pp. 124 to 129", status: "hypothesis",
    uncertainty: "A priestess of Venus is attested. In AD 79 the temple was being rebuilt and a small wooden shrine stood on its podium; this model shows it whole.",
    label: "Hypothesis: Temple of Venus whole in AD 79 (Mau: being rebuilt)",
  })],
};

/** The notes a sanctuary shows when it is open: its records, and a line for each entry of its schedule. */
export const templeNotes = (venue: VenueId): readonly string[] => theatreNotes(venue, POMPEII_VENUE_DATA, TEMPLE_RECORDS[venue] ?? []);
