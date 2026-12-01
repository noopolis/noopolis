// The civic and public places a world can hold: what each one is for, when it is open, who works there and who
// comes. Behavior only: a skin dresses each kind with a model and a name, it never changes what the place does.
// A place kind is a team's `buildingUse`; it compiles like every other workplace.
import { z } from "zod";

const clock = z.string().regex(/^(?:[01]\d|2[0-4]):[0-5]\d$/);
export const placeNeeds = ["home", "work", "school", "shopping", "eating", "leisure", "errands", "care", "worship"] as const;
export type PlaceNeed = (typeof placeNeeds)[number];

export const civicPlaceKindIds = [
  "city-hall", "courthouse", "police-station", "fire-station", "hospital", "post-office", "temple", "theater",
  "stadium", "baths", "bank", "museum", "library", "archive", "plaza",
] as const;
export type CivicPlaceKind = (typeof civicPlaceKindIds)[number];

export const civicPlaceSchema = z.strictObject({
  // The plain name, used when a skin names none.
  label: z.string().min(1),
  // What the place is for: staff always come to work; visitors come for the other needs.
  needs: z.array(z.enum(placeNeeds)).min(1),
  // When visitors may come. Staff may arrive earlier to open up.
  hours: z.tuple([clock, clock]),
  // The role of the people who work there, and who visits.
  staff: z.string().min(1),
  visitors: z.string().min(1),
});
export type CivicPlace = z.infer<typeof civicPlaceSchema>;

const day: [string, string] = ["00:00", "24:00"];
export const civicPlaces: Readonly<Record<CivicPlaceKind, CivicPlace>> = Object.freeze(
  z.record(z.enum(civicPlaceKindIds), civicPlaceSchema).parse({
    "city-hall": { label: "City hall", needs: ["work", "errands"], hours: ["08:00", "18:00"], staff: "Clerk", visitors: "Residents with errands" },
    courthouse: { label: "Courthouse", needs: ["work", "errands"], hours: ["09:00", "17:00"], staff: "Judge", visitors: "Parties and witnesses" },
    "police-station": { label: "Police station", needs: ["work", "errands"], hours: day, staff: "Police officer", visitors: "Residents reporting" },
    "fire-station": { label: "Fire station", needs: ["work"], hours: day, staff: "Firefighter", visitors: "School visits" },
    hospital: { label: "Hospital", needs: ["work", "care"], hours: day, staff: "Nurse", visitors: "Patients and visitors" },
    "post-office": { label: "Post office", needs: ["work", "errands"], hours: ["08:00", "18:00"], staff: "Postal clerk", visitors: "Residents with letters" },
    temple: { label: "Temple", needs: ["work", "worship"], hours: ["06:00", "21:00"], staff: "Priest", visitors: "Worshippers" },
    theater: { label: "Theater", needs: ["work", "leisure"], hours: ["17:00", "23:30"], staff: "Actor", visitors: "Audience" },
    stadium: { label: "Stadium", needs: ["work", "leisure"], hours: ["10:00", "22:00"], staff: "Groundskeeper", visitors: "Spectators" },
    baths: { label: "Bath house", needs: ["work", "leisure"], hours: ["07:00", "21:00"], staff: "Bath attendant", visitors: "Bathers" },
    bank: { label: "Bank", needs: ["work", "errands"], hours: ["09:00", "16:00"], staff: "Teller", visitors: "Customers" },
    museum: { label: "Museum", needs: ["work", "leisure"], hours: ["10:00", "18:00"], staff: "Curator", visitors: "Visitors" },
    library: { label: "Library", needs: ["work", "leisure"], hours: ["09:00", "20:00"], staff: "Librarian", visitors: "Readers" },
    archive: { label: "Records hall", needs: ["work", "errands"], hours: ["08:00", "17:00"], staff: "Archivist", visitors: "Researchers" },
    plaza: { label: "Town square", needs: ["work", "leisure", "shopping"], hours: ["06:00", "22:00"], staff: "Steward", visitors: "Strollers" },
  }),
);

export const isCivicPlaceKind = (use: string | undefined): use is CivicPlaceKind =>
  use !== undefined && (civicPlaceKindIds as readonly string[]).includes(use);
