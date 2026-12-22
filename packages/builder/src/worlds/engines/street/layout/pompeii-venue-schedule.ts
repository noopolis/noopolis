// A venue schedule for Pompeii: which event a venue holds at which hour of which kind of day, and what each entry
// rests on. The Large Theatre came first, then the amphitheatre and the baths; the Odeon is listed as the roofed control.
// Other venues add entries here and nothing else changes.
//
// HONESTY RULE: no source read states a show hour at Pompeii. Every theatre time below is INFERRED from the general
// practice of daytime scenic games (ludi scaenici) and says so, in this data and in every label drawn from it. Where the
// event itself is attested and only its hour is not, the entry's note says which is which.
// What is attested is only that the theatre had a velarium used on warm days (park guide p.113, Mau 1899 p.145).
import type { CityMap, MapBuilding } from "./city-map-data.ts";

export type Basis = "attested" | "inferred";
/** The simulated day carries no calendar, so a day is one of these kinds. */
export type DayKind = "ludi" | "ordinary";
/** What a venue holds. Open on purpose: the amphitheatre, baths or a temple add their own event names as data. */
export type EventType = string;
export type VenueId = string;

export interface VenueEntry {
  readonly id: string;
  readonly venue: VenueId;
  readonly days: readonly DayKind[];
  /** Minutes after midnight, local time. */
  readonly startMin: number;
  readonly endMin: number;
  readonly type: EventType;
  readonly basis: Basis;
  /** What the entry rests on: a source and page for attested ones, the reasoning for inferred ones. */
  readonly source: string;
  readonly note: string;
}

/** How full the audience area is during an event: climbing over the entry, full, a few people, or emptying over it. */
export type FillRule = "ramp-up" | "full" | "few" | "ramp-down";

export interface VenueInfo {
  readonly id: VenueId;
  readonly name: string;
  /** P-LOD plot id of the building (regio.insula.door), for the records. */
  readonly plod: string;
  /** The mapped area name the building is found by, so no building index is ever hard-coded. */
  readonly area: string;
  readonly roofed: boolean;
  /** An awning is drawn over it while it is filling, full or emptying on a warm day. */
  readonly velarium: boolean;
  /** Event types that fill the audience area, and how. An event type not listed here leaves the area empty. */
  readonly fills: Readonly<Record<EventType, FillRule>>;
  /** Event types in which performers are on stage (or in the arena, the pool, the cella). */
  readonly actorsIn: readonly EventType[];
}

/** Everything a venue state is read from: the venues and their entries. Other cities or venues pass their own. */
export interface VenueData {
  readonly venues: Readonly<Record<VenueId, VenueInfo>>;
  readonly schedule: readonly VenueEntry[];
}

/** The Large Theatre's key in the venue table: the one place theatre-specific code names it. */
export const LARGE_THEATRE: VenueId = "large-theatre";
export const AMPHITHEATRE: VenueId = "pompeii-amphitheatre";
export const STABIAN_BATHS: VenueId = "stabian-baths", FORUM_BATHS: VenueId = "forum-baths", CENTRAL_BATHS: VenueId = "central-baths";
export const APOLLO: VenueId = "apollo-sanctuary", CAPITOLIUM: VenueId = "capitolium", ISIS_TEMPLE: VenueId = "isis-sanctuary", VENUS: VenueId = "venus-sanctuary";

/** The open court of a bath fills with the men; the women's rooms have no way into it. */
const BATH_FILLS: VenueInfo["fills"] = { "men-arriving": "ramp-up", "men-bathing": "full", "men-leaving": "ramp-down" };

/** Worshippers come before a service and go after it; in the open hours only a few visitors stand about. */
const TEMPLE_FILLS: VenueInfo["fills"] = { gathering: "ramp-up", "feast-offering": "full", "morning-service": "full", "afternoon-service": "full", "morning-offering": "few", leaving: "ramp-down" };
const temple = (id: VenueId, name: string, plod: string, area: string): VenueInfo => ({ id, name, plod, area, roofed: false, velarium: false, fills: TEMPLE_FILLS, actorsIn: [] });

export const VENUES: Readonly<Record<VenueId, VenueInfo>> = {
  [LARGE_THEATRE]: {
    id: LARGE_THEATRE, name: "Large Theatre (Teatro Grande)", plod: "r8-i7-p20", area: "Large Theatre", roofed: false, velarium: true,
    fills: { "doors-open": "ramp-up", performance: "full", dispersal: "ramp-down" }, actorsIn: ["performance"],
  },
  [AMPHITHEATRE]: {
    id: AMPHITHEATRE, name: "Amphitheatre (spectacula)", plod: "r2-i6-p1", area: "Amphitheatre of Pompeii", roofed: false, velarium: false,
    fills: { "gates-open": "ramp-up", procession: "full", games: "full", dispersal: "ramp-down" }, actorsIn: ["procession", "games"],
  },
  [STABIAN_BATHS]: {
    id: STABIAN_BATHS, name: "Stabian Baths", plod: "r7-i1-p8", area: "Stabian Baths", roofed: true, velarium: false, fills: BATH_FILLS, actorsIn: [],
  },
  [FORUM_BATHS]: {
    id: FORUM_BATHS, name: "Forum Baths", plod: "r7-i5-p2", area: "Forum Baths", roofed: true, velarium: false, fills: BATH_FILLS, actorsIn: [],
  },
  [CENTRAL_BATHS]: {
    id: CENTRAL_BATHS, name: "Central Baths (building site)", plod: "r9-i4-p5", area: "Central Baths", roofed: false, velarium: false, fills: { "building-work": "full" }, actorsIn: [],
  },
  [APOLLO]: temple(APOLLO, "Sanctuary of Apollo", "r7-i7-p32", "Temple of Apollo"),
  [CAPITOLIUM]: temple(CAPITOLIUM, "Capitolium (Temple of Jupiter)", "r7-i8-p1", "Temple of Jupiter"),
  [ISIS_TEMPLE]: temple(ISIS_TEMPLE, "Sanctuary of Isis", "r8-i7-p28", "Temple of Isis"),
  [VENUS]: temple(VENUS, "Sanctuary of Venus", "r8-i1-p3", "Temple of Venus"),
  odeon: { id: "odeon", name: "Odeon (Teatro Piccolo, theatrum tectum)", plod: "r8-i7-p19", area: "Odeon", roofed: true, velarium: false, fills: {}, actorsIn: [] },
};

/** The day the viewer shows, because the simulated day has no calendar. Itself an inference, stated in every label. */
export const ASSUMED_DAY: DayKind = "ludi";
export const ASSUMED_DAY_NOTE = "inferred: the simulated day has no calendar, so it is shown as a festival day with scenic games";

const NO_SOURCE_HOURS = "inferred: no source read states a show hour at Pompeii; daytime scenic games are the general Roman practice";

const GAMES_HOURS = "inferred: no source states an hour for the games at Pompeii; at Rome the arena was busy from first light, the crowd broke off at noon and gladiators fought after that (Suetonius, Claudius 34; Seneca, Letters 7)";

const EVERY_DAY: readonly DayKind[] = ["ludi", "ordinary"];
const BATH_HOURS = "inferred: no source states bathing hours for Pompeii; at the mines of Vipasca women bathed from daybreak to the seventh hour and men from the eighth hour to the second hour of the night (CIL II 5181), and Vitruvius V.10 has people bathe from midday to evening";
const SITE_HOURS = "inferred: no source states working hours for this site; daylight with a rest at noon";

/** A bath's day: women first, then men. Both great baths had separate rooms for women, so the split by hours is a choice. */
const bathDay = (venue: VenueId, visit: string): readonly VenueEntry[] => ([
  ["women-bathing", 7 * 60, 12 * 60 + 30, `Women in the women's rooms, which have doors of their own on the street. ${visit}`],
  ["men-arriving", 13 * 60, 14 * 60, `Men come in. ${visit}`], ["men-bathing", 14 * 60, 18 * 60, `Men in the men's rooms. ${visit}`],
  ["men-leaving", 18 * 60, 19 * 60, "The last bathers dress and go home before dark."],
] as const).map(([type, startMin, endMin, note]) => ({ id: `${venue}.${type}`, venue, days: EVERY_DAY, startMin, endMin, type, basis: "inferred", source: BATH_HOURS, note }));

const RITE_HOURS = "inferred: no source states an hour for a public offering at Pompeii; a morning hour before the shows of a festival day is assumed";
const OPEN_HOURS = "inferred: no source states when the courts of the temples stood open; daylight is assumed";
const ISIS_MORNING = "Apuleius, Metamorphoses XI.20, in Mau 1899 pp. 176 to 177: the temple was opened before daybreak and the service ended an hour after it";
const ISIS_AFTERNOON = "Mau 1899 p. 177: the second daily service was held at two o'clock in the afternoon";
/** Entries of one sanctuary one after another: each starts when the one before it ends. */
const rites = (venue: VenueId, days: readonly DayKind[], startMin: number, list: readonly (readonly [type: EventType, endMin: number, basis: Basis, source: string, note: string])[]): readonly VenueEntry[] =>
  list.map(([type, endMin, basis, source, note], i) => ({ id: `${venue}.${days[0]}.${type}.${endMin}`, venue, days, startMin: list[i - 1]?.[1] ?? startMin, endMin, type, basis, source, note }));
const GATHER = "People come into the court and stand round the altar.", LEAVE = "They go the way they came.", OPEN = "A few visitors come to look, to pray or to wait.";
const TEMPLE_SCHEDULE: readonly VenueEntry[] = [
  ...rites(ISIS_TEMPLE, EVERY_DAY, 5 * 60 + 30, [
    ["gathering", 6 * 60, "attested", ISIS_MORNING, "The street door is opened and the worshippers take their places before the temple. The clock time is inferred from a sunrise soon after six."],
    ["morning-service", 7 * 60 + 15, "attested", ISIS_MORNING, "Two priests and a priestess stand above the steps, one priest at the altar. The clock time is inferred from a sunrise soon after six; the number of people is inferred."],
    ["leaving", 7 * 60 + 35, "inferred", "inferred from: " + ISIS_MORNING, LEAVE], ["open-court", 13 * 60 + 40, "inferred", OPEN_HOURS, OPEN],
    ["gathering", 14 * 60, "inferred", "inferred from: " + ISIS_AFTERNOON, "People come in for the second service."],
    ["afternoon-service", 14 * 60 + 40, "attested", ISIS_AFTERNOON, "The holy water is shown from the portico, as a painting from Herculaneum has it (Mau 1899 fig. 81). How long it took is inferred."],
    ["leaving", 15 * 60, "inferred", "inferred from: " + ISIS_AFTERNOON, LEAVE], ["open-court", 17 * 60 + 30, "inferred", OPEN_HOURS, OPEN],
  ]),
  ...rites(APOLLO, ["ludi"], 6 * 60 + 50, [
    ["gathering", 7 * 60 + 20, "inferred", RITE_HOURS, GATHER],
    ["feast-offering", 8 * 60, "inferred", RITE_HOURS, "An offering at the altar on the feast of Apollo. The feast with its games is attested (epitaph of Aulus Clodius Flaccus, Mau 1899 ch. VII), and the temple was in good order in AD 79 (Mau 1899 p. 80); the hour, the servers and the crowd are inferred."],
    ["leaving", 8 * 60 + 20, "inferred", RITE_HOURS, LEAVE], ["open-court", 17 * 60 + 30, "inferred", OPEN_HOURS, OPEN],
  ]),
  ...rites(CAPITOLIUM, ["ludi"], 7 * 60 + 50, [
    ["gathering", 8 * 60 + 10, "inferred", RITE_HOURS, "Men stand in the Forum before the steps."],
    ["feast-offering", 8 * 60 + 40, "inferred", RITE_HOURS, "An offering at the altar on the landing of the steps. Hypothesis: this model shows the temple whole. Mau (1899 ch. VIII) has it in ruins since the earthquake, with its worship held elsewhere for the time."],
    ["leaving", 9 * 60, "inferred", RITE_HOURS, LEAVE],
  ]),
  ...rites(VENUS, ["ludi"], 8 * 60, [
    ["open-court", 9 * 60 + 50, "inferred", OPEN_HOURS, OPEN], ["gathering", 10 * 60 + 15, "inferred", RITE_HOURS, GATHER],
    ["feast-offering", 10 * 60 + 50, "inferred", RITE_HOURS, "A priestess at the altar: the city had a priestess of Venus (attested, Mau 1899 ch. II). Hypothesis: this model shows the temple whole; in AD 79 it was being rebuilt and a small wooden shrine served for worship (Mau 1899 p. 129)."],
    ["leaving", 11 * 60 + 10, "inferred", RITE_HOURS, LEAVE], ["open-court", 17 * 60 + 30, "inferred", OPEN_HOURS, OPEN],
  ]),
  ...[APOLLO, CAPITOLIUM, VENUS].flatMap((venue) => rites(venue, ["ordinary"], 7 * 60, [["morning-offering", 7 * 60 + 30, "inferred", RITE_HOURS, "A small offering with a few people on a day without a feast."]])),
];

export const VENUE_SCHEDULE: readonly VenueEntry[] = [
  { id: "large-theatre.doors", venue: "large-theatre", days: ["ludi"], startMin: 8 * 60 + 30, endMin: 9 * 60 + 30, type: "doors-open", basis: "inferred", source: NO_SOURCE_HOURS, note: "Spectators take their seats; the stage is empty." },
  { id: "large-theatre.show", venue: "large-theatre", days: ["ludi"], startMin: 9 * 60 + 30, endMin: 12 * 60 + 30, type: "performance", basis: "inferred", source: NO_SOURCE_HOURS, note: "Comedies and tragedies of the Greek and Roman tradition (park guide p.113); the hours are inferred." },
  { id: "large-theatre.leave", venue: "large-theatre", days: ["ludi"], startMin: 12 * 60 + 30, endMin: 13 * 60 + 15, type: "dispersal", basis: "inferred", source: NO_SOURCE_HOURS, note: "The cavea empties." },
  { id: "amphitheatre.gates", venue: AMPHITHEATRE, days: ["ludi"], startMin: 13 * 60 + 15, endMin: 14 * 60 + 25, type: "gates-open", basis: "inferred", source: GAMES_HOURS, note: "The seats fill: officials in the first range, citizens in the middle, the poor and the women highest. The two lower ranges come in by the north and south entrances and the covered corridor, the highest by the outside stairs (attested, Mau 1899 pp. 216 to 218); the times are inferred." },
  { id: "amphitheatre.procession", venue: AMPHITHEATRE, days: ["ludi"], startMin: 14 * 60 + 25, endMin: 14 * 60 + 30, type: "procession", basis: "inferred", source: GAMES_HOURS, note: "The gladiators cross the arena from one entrance to the other before the fights (attested, Mau 1899 pp. 214 to 215); the time is inferred." },
  { id: "amphitheatre.games", venue: AMPHITHEATRE, days: ["ludi"], startMin: 14 * 60 + 30, endMin: 17 * 60, type: "games", basis: "inferred", source: GAMES_HOURS, note: "Pairs of gladiators, announced on the walls of the town as 20 or 30 pairs a show (attested, Mau 1899 ch. XXX); the times and the length of a fight are inferred." },
  { id: "amphitheatre.leave", venue: AMPHITHEATRE, days: ["ludi"], startMin: 17 * 60, endMin: 18 * 60, type: "dispersal", basis: "inferred", source: GAMES_HOURS, note: "The crowd leaves the way it came." },
  ...bathDay(STABIAN_BATHS, "They change, sit in the warm room, bathe in the hot room, go into the cold bath last. The rooms, benches and basins are attested, and the palaestra with its swimming tank and bowling strip (Mau 1899 ch. XXVII); the order and the time in each room are inferred."),
  ...bathDay(FORUM_BATHS, "They change, sit in the warm room by the brazier, bathe in the hot room, go into the cold bath last. The rooms and the garden court as a place to talk are attested (Mau 1899 ch. XXVIII); the order and the time in each room are inferred."),
  ...([[7 * 60, 12 * 60, "morning"], [13 * 60, 17 * 60, "afternoon"]] as const).map(([startMin, endMin, part]): VenueEntry => ({
    id: `central-baths.${part}`, venue: CENTRAL_BATHS, days: EVERY_DAY, startMin, endMin, type: "building-work", basis: "inferred", source: SITE_HOURS,
    note: "Builders at work. That the baths were unfinished in AD 79 and had no bathers is attested (Mau 1899 ch. XXIX, pp. 208 to 211); the men and their hours are inferred.",
  })),
  ...TEMPLE_SCHEDULE,
  { id: "odeon.recital", venue: "odeon", days: ["ludi"], startMin: 16 * 60, endMin: 18 * 60, type: "recital", basis: "inferred", source: "inferred: mime and song (park guide p.115) in the late afternoon; no source states hours", note: "Roofed hall: the roof stays on at every hour." },
];

export interface VenueClock {
  /** Minute of the day, 0 to 1439. */
  readonly minute: number;
  readonly day?: DayKind | undefined;
  /** A warm, dry, calm day: the only kind on which the awning goes up. */
  readonly warm: boolean;
}

export interface VenueState {
  readonly venue: VenueId;
  readonly entry: VenueEntry | undefined;
  readonly phase: EventType;
  /** 0 to 1: how full the audience area is. */
  readonly fill: number;
  readonly actors: boolean;
  readonly velarium: "deployed" | "furled" | "none";
  readonly roofed: boolean;
  /** UI text; always says whether the hours are inferred or attested. */
  readonly label: string;
}

export const POMPEII_VENUE_DATA: VenueData = { venues: VENUES, schedule: VENUE_SCHEDULE };

const clockText = (min: number): string => `${String(Math.floor(min / 60)).padStart(2, "0")}:${String(min % 60).padStart(2, "0")}`;

/** One schedule line for the viewer: the event, its hours and whether they are attested or inferred. */
export const entryLine = (e: VenueEntry): string => `${e.type} ${clockText(e.startMin)} to ${clockText(e.endMin)} (${e.basis})`;

/** Weather the awning goes up in: sun high, no rain, little wind. The thresholds are inferred. */
export const isWarm = (w: { sun?: number; rain?: number; wind?: number } | undefined): boolean =>
  !!w && (w.sun ?? 0) >= 0.45 && (w.rain ?? 0) < 0.15 && (w.wind ?? 0) < 0.65;

const fillAt = (rule: FillRule | undefined, along: number): number =>
  rule === "ramp-up" ? 0.1 + 0.85 * along : rule === "full" ? 1 : rule === "few" ? 0.4 : rule === "ramp-down" ? 1 - along : 0;

/** What a venue holds at a clock reading, read only from the venue table and the schedule: a new venue is data. */
export function venueState(venue: VenueId, clock: VenueClock, data: VenueData = POMPEII_VENUE_DATA): VenueState {
  const info = data.venues[venue];
  if (!info) throw new Error("no venue " + venue);
  const day = clock.day ?? ASSUMED_DAY, minute = ((clock.minute % 1440) + 1440) % 1440;
  const entry = data.schedule.find((e) => e.venue === venue && e.days.includes(day) && minute >= e.startMin && minute < e.endMin);
  const phase: EventType = entry?.type ?? "closed";
  const along = entry ? (minute - entry.startMin) / (entry.endMin - entry.startMin) : 0;
  const rule = entry ? info.fills[entry.type] : undefined;
  const fill = fillAt(rule, along);
  const velarium = !info.velarium ? "none" : rule && clock.warm ? "deployed" : "furled";
  const when = entry ? `${phase} ${clockText(entry.startMin)} to ${clockText(entry.endMin)}` : "no event now";
  return {
    venue, entry, phase, fill, actors: info.actorsIn.includes(phase), velarium, roofed: info.roofed,
    label: `${info.name}: ${when} (${entry?.basis ?? "inferred"} times; ${ASSUMED_DAY_NOTE})`,
  };
}

/** The building of a venue on a map, found by its mapped area name. */
export function venueBuilding(map: CityMap, venue: VenueId, data: VenueData = POMPEII_VENUE_DATA): MapBuilding | undefined {
  const area = data.venues[venue]?.area;
  return area === undefined ? undefined : map.buildings.find((b) => !b.hidden && !b.outline && b.partOf === undefined && b.name === area);
}
