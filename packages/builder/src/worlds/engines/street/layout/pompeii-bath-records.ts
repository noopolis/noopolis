// One record per thing the people of the three great baths rest on that the viewer must not take for certain, in the same
// form as the theatre's (pompeii-theatre-records.ts). MAU = August Mau, Pompeii: Its Life and Art (1899 text), public domain.
import type { TheatreRecord } from "./pompeii-theatre-records.ts";
import { theatreNotes } from "./pompeii-theatre-notes.ts";
import { CENTRAL_BATHS, FORUM_BATHS, POMPEII_VENUE_DATA, STABIAN_BATHS, type VenueId } from "./pompeii-venue-schedule.ts";

const record = (r: Pick<TheatreRecord, "id" | "object" | "context" | "location" | "scale" | "source" | "uncertainty" | "label"> & Partial<TheatreRecord>): TheatreRecord =>
  ({ date: "AD 79", material: "Not applicable", surviving: "The rooms", repairs: "Not applicable", status: "inferred", ...r });

const HOURS = "CIL II 5181 (mines of Vipasca: women from daybreak, men from the eighth hour); Vitruvius V.10";
const hours = (location: string, chapter: string): TheatreRecord => record({
  id: "hours", object: "Women in the morning, men in the afternoon", context: "Bathing by the clock", location, scale: "Not applicable", source: `${HOURS}; Mau 1899 ${chapter}`,
  uncertainty: "Separate rooms for women with doors of their own are attested, so both could bathe at one time. The split by hours is a rule known from elsewhere, applied here.",
  label: "Women in the morning, men in the afternoon (inferred)",
});
const bathers = (location: string, chapter: string): TheatreRecord => record({
  id: "bathers", object: "Bathers", context: "Dressing room, warm room, hot room, cold bath", location, scale: "A sample: one drawn figure for several bathers", source: `Mau 1899 ${chapter}`,
  uncertainty: "The use of each room is attested. The order of a visit, the time in each room and the number of people are inferred. All are drawn in a tunic, which is a choice of this model.",
  label: "Bathers (inferred): a sample, all drawn in a tunic",
});

export const BATH_RECORDS: Readonly<Record<VenueId, readonly TheatreRecord[]>> = {
  [STABIAN_BATHS]: [bathers("Men's and women's rooms", "ch. XXVII"), hours("Men's and women's rooms", "ch. XXVII"), record({
    id: "court", object: "Exercise, ball games and bathing in the open court", context: "Palaestra with bowling strip and swimming tank", location: "Palaestra", scale: "About 20 people",
    source: "Mau 1899 ch. XXVII", surviving: "Court, tank, bowling strip and two stone balls", uncertainty: "Court, tank and bowling strip are attested. Who stood where is inferred.", label: "People in the palaestra (inferred)",
  })],
  [FORUM_BATHS]: [bathers("Men's and women's rooms", "ch. XXVIII"), hours("Men's and women's rooms", "ch. XXVIII"), record({
    id: "court", object: "People talking in the garden court", context: "The court was a garden, not a place for exercise", location: "Court", scale: "8 people",
    source: "Mau 1899 ch. XXVIII", surviving: "Court and colonnade", uncertainty: "The garden and its colonnade are attested. The people are inferred.", label: "People in the garden court (inferred)",
  })],
  [CENTRAL_BATHS]: [record({
    id: "builders", object: "Builders", context: "The baths were being built at the time of the eruption", location: "Palaestra", scale: "14 men", source: "Mau 1899 ch. XXIX, pp. 208 to 211",
    surviving: "Unfinished walls, floors and swimming tank", uncertainty: "That the baths were unfinished and had no bathers is attested. The men, their number and their work are inferred.",
    label: "No bathers: unfinished in AD 79 (attested); builders at work (inferred)",
  })],
};

/** The notes a bath shows when it is open: its records, and a line for each entry of its schedule. */
export const bathNotes = (venue: VenueId): readonly string[] => theatreNotes(venue, POMPEII_VENUE_DATA, BATH_RECORDS[venue] ?? []);
