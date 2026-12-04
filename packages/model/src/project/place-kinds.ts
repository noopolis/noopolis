// The civic and public places a world can hold: what each one is for, when it is open, who works there and who
// comes. Behavior only: a skin dresses each kind with a model and a name, it never changes what the place does.
// A place kind is a team's `buildingUse`; it compiles like every other workplace.
import { z } from "zod";

const clock = z.string().regex(/^(?:[01]\d|2[0-4]):[0-5]\d$/);

export const minuteOf = (time: string): number => {
  const [h = NaN, m = NaN] = time.split(":").map(Number);
  return h * 60 + m;
};

// Unified need vocabulary shared by place affordances, routines and agent vitals.
export const placeNeeds = [
  "home",
  "work",
  "school",
  "shopping",
  "eating",
  "hunger",
  "energy",
  "social",
  "leisure",
  "errands",
  "care",
  "worship",
  "store_goods",
  "bank",
  "teach",
  "enforce",
  "adjudicate",
] as const;
export type PlaceNeed = (typeof placeNeeds)[number];

// Core open-registry affordance kinds and institutional apparatus tags.
// Custom eras and institutions may declare additional string kinds without schema changes.
export const placeAffordanceKinds = [
  "home",
  "work",
  "eating",
  "care",
  "worship",
  "store_goods",
  "bank",
  "teach",
  "enforce",
  "adjudicate",
  "social",
  "leisure",
  "shopping",
  "school",
  "errands",
] as const;
export type PlaceAffordanceKind = (typeof placeAffordanceKinds)[number];

export const placeApparatusKinds = ["ideological", "repressive", "economic", "governance"] as const;
export type PlaceApparatus = (typeof placeApparatusKinds)[number];

export const placeAffordanceSchema = z.looseObject({
  kind: z.string().min(1),
  satisfies: z.array(z.string().min(1)).readonly(),
  hours: z.tuple([z.number().min(0).max(1440), z.number().min(0).max(1440)]).readonly().optional(),
  apparatus: z.string().min(1).optional(),
  doctrine: z.string().min(1).optional(),
});
export type PlaceAffordance = z.infer<typeof placeAffordanceSchema>;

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
  // Multi-function affordances this place kind provides by default.
  affordances: z.array(placeAffordanceSchema).min(1).readonly(),
  // The role of the people who work there, and who visits.
  staff: z.string().min(1),
  visitors: z.string().min(1),
});
export type CivicPlace = z.infer<typeof civicPlaceSchema>;

const day: [string, string] = ["00:00", "24:00"];
const span = (hours: readonly [string, string]): readonly [number, number] => [minuteOf(hours[0]), minuteOf(hours[1])];

interface CivicSpec {
  label: string;
  hours: [string, string];
  affordances: readonly PlaceAffordance[];
  staff: string;
  visitors: string;
}

const civic = (spec: CivicSpec): CivicPlace => ({
  ...spec,
  needs: [...new Set(spec.affordances.flatMap((a) => a.satisfies))] as PlaceNeed[],
});

const work = (hours: readonly [string, string], apparatus: PlaceApparatus): PlaceAffordance => ({
  kind: "work",
  satisfies: ["work"],
  hours: span(hours),
  apparatus,
});

export const civicPlaces: Readonly<Record<CivicPlaceKind, CivicPlace>> = Object.freeze(
  z.record(z.enum(civicPlaceKindIds), civicPlaceSchema).parse({
    "city-hall": civic({
      label: "City hall",
      hours: ["08:00", "18:00"],
      affordances: [
        work(["08:00", "18:00"], "governance"),
        { kind: "errands", satisfies: ["errands"], hours: span(["08:00", "18:00"]), apparatus: "governance" },
      ],
      staff: "Clerk",
      visitors: "Residents with errands",
    }),
    courthouse: civic({
      label: "Courthouse",
      hours: ["09:00", "17:00"],
      affordances: [
        work(["09:00", "17:00"], "repressive"),
        { kind: "adjudicate", satisfies: ["adjudicate", "errands"], hours: span(["09:00", "17:00"]), apparatus: "repressive" },
      ],
      staff: "Judge",
      visitors: "Parties and witnesses",
    }),
    "police-station": civic({
      label: "Police station",
      hours: day,
      affordances: [
        work(day, "repressive"),
        { kind: "enforce", satisfies: ["enforce", "errands"], hours: span(day), apparatus: "repressive" },
      ],
      staff: "Police officer",
      visitors: "Residents reporting",
    }),
    "fire-station": civic({
      label: "Fire station",
      hours: day,
      affordances: [work(day, "governance")],
      staff: "Firefighter",
      visitors: "School visits",
    }),
    hospital: civic({
      label: "Hospital",
      hours: day,
      affordances: [
        work(day, "governance"),
        { kind: "care", satisfies: ["care"], hours: span(day), apparatus: "governance" },
      ],
      staff: "Nurse",
      visitors: "Patients and visitors",
    }),
    "post-office": civic({
      label: "Post office",
      hours: ["08:00", "18:00"],
      affordances: [
        work(["08:00", "18:00"], "governance"),
        { kind: "errands", satisfies: ["errands"], hours: span(["08:00", "18:00"]), apparatus: "governance" },
      ],
      staff: "Postal clerk",
      visitors: "Residents with letters",
    }),
    temple: civic({
      label: "Temple",
      hours: ["06:00", "21:00"],
      affordances: [
        work(["06:00", "21:00"], "ideological"),
        { kind: "worship", satisfies: ["worship", "social"], hours: span(["06:00", "21:00"]), apparatus: "ideological" },
      ],
      staff: "Priest",
      visitors: "Worshippers",
    }),
    theater: civic({
      label: "Theater",
      hours: ["17:00", "23:30"],
      affordances: [
        work(["17:00", "23:30"], "ideological"),
        { kind: "leisure", satisfies: ["leisure", "social"], hours: span(["17:00", "23:30"]), apparatus: "ideological" },
      ],
      staff: "Actor",
      visitors: "Audience",
    }),
    stadium: civic({
      label: "Stadium",
      hours: ["10:00", "22:00"],
      affordances: [
        work(["10:00", "22:00"], "ideological"),
        { kind: "leisure", satisfies: ["leisure", "social"], hours: span(["10:00", "22:00"]), apparatus: "ideological" },
      ],
      staff: "Groundskeeper",
      visitors: "Spectators",
    }),
    baths: civic({
      label: "Bath house",
      hours: ["07:00", "21:00"],
      affordances: [
        work(["07:00", "21:00"], "economic"),
        { kind: "leisure", satisfies: ["leisure", "social", "care"], hours: span(["07:00", "21:00"]), apparatus: "economic" },
      ],
      staff: "Bath attendant",
      visitors: "Bathers",
    }),
    bank: civic({
      label: "Bank",
      hours: ["09:00", "16:00"],
      affordances: [
        work(["09:00", "16:00"], "economic"),
        { kind: "bank", satisfies: ["bank", "errands"], hours: span(["09:00", "16:00"]), apparatus: "economic" },
      ],
      staff: "Teller",
      visitors: "Customers",
    }),
    museum: civic({
      label: "Museum",
      hours: ["10:00", "18:00"],
      affordances: [
        work(["10:00", "18:00"], "ideological"),
        { kind: "leisure", satisfies: ["leisure", "teach", "social"], hours: span(["10:00", "18:00"]), apparatus: "ideological" },
      ],
      staff: "Curator",
      visitors: "Visitors",
    }),
    library: civic({
      label: "Library",
      hours: ["09:00", "20:00"],
      affordances: [
        work(["09:00", "20:00"], "ideological"),
        { kind: "leisure", satisfies: ["leisure", "teach"], hours: span(["09:00", "20:00"]), apparatus: "ideological" },
      ],
      staff: "Librarian",
      visitors: "Readers",
    }),
    archive: civic({
      label: "Records hall",
      hours: ["08:00", "17:00"],
      affordances: [
        work(["08:00", "17:00"], "governance"),
        { kind: "errands", satisfies: ["errands"], hours: span(["08:00", "17:00"]), apparatus: "governance" },
      ],
      staff: "Archivist",
      visitors: "Researchers",
    }),
    plaza: civic({
      label: "Town square",
      hours: ["06:00", "22:00"],
      affordances: [
        work(["06:00", "22:00"], "governance"),
        { kind: "social", satisfies: ["social", "leisure"], hours: span(["06:00", "22:00"]) },
        { kind: "shopping", satisfies: ["shopping"], hours: span(["06:00", "22:00"]), apparatus: "economic" },
      ],
      staff: "Steward",
      visitors: "Strollers",
    }),
  }),
);

export const isCivicPlaceKind = (use: string | undefined): use is CivicPlaceKind =>
  use !== undefined && (civicPlaceKindIds as readonly string[]).includes(use);
