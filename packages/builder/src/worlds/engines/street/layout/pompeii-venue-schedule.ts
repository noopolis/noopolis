// A venue schedule for Pompeii: which event a venue holds at which hour of which kind of day, and what each entry
// rests on. The Large Theatre came first, then the amphitheatre; the Odeon is listed as the roofed control.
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

/** How full the audience area is during an event: climbing over the entry, full, or emptying over it. */
export type FillRule = "ramp-up" | "full" | "ramp-down";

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

export const VENUES: Readonly<Record<VenueId, VenueInfo>> = {
  [LARGE_THEATRE]: {
    id: LARGE_THEATRE, name: "Large Theatre (Teatro Grande)", plod: "r8-i7-p20", area: "Large Theatre", roofed: false, velarium: true,
    fills: { "doors-open": "ramp-up", performance: "full", dispersal: "ramp-down" }, actorsIn: ["performance"],
  },
  [AMPHITHEATRE]: {
    id: AMPHITHEATRE, name: "Amphitheatre (spectacula)", plod: "r2-i6-p1", area: "Amphitheatre of Pompeii", roofed: false, velarium: false,
    fills: { "gates-open": "ramp-up", procession: "full", games: "full", dispersal: "ramp-down" }, actorsIn: ["procession", "games"],
  },
  odeon: { id: "odeon", name: "Odeon (Teatro Piccolo, theatrum tectum)", plod: "r8-i7-p19", area: "Odeon", roofed: true, velarium: false, fills: {}, actorsIn: [] },
};

/** The day the viewer shows, because the simulated day has no calendar. Itself an inference, stated in every label. */
export const ASSUMED_DAY: DayKind = "ludi";
export const ASSUMED_DAY_NOTE = "inferred: the simulated day has no calendar, so it is shown as a festival day with scenic games";

const NO_SOURCE_HOURS = "inferred: no source read states a show hour at Pompeii; daytime scenic games are the general Roman practice";

const GAMES_HOURS = "inferred: no source states an hour for the games at Pompeii; at Rome the arena was busy from first light, the crowd broke off at noon and gladiators fought after that (Suetonius, Claudius 34; Seneca, Letters 7)";

export const VENUE_SCHEDULE: readonly VenueEntry[] = [
  { id: "large-theatre.doors", venue: "large-theatre", days: ["ludi"], startMin: 8 * 60 + 30, endMin: 9 * 60 + 30, type: "doors-open", basis: "inferred", source: NO_SOURCE_HOURS, note: "Spectators take their seats; the stage is empty." },
  { id: "large-theatre.show", venue: "large-theatre", days: ["ludi"], startMin: 9 * 60 + 30, endMin: 12 * 60 + 30, type: "performance", basis: "inferred", source: NO_SOURCE_HOURS, note: "Comedies and tragedies of the Greek and Roman tradition (park guide p.113); the hours are inferred." },
  { id: "large-theatre.leave", venue: "large-theatre", days: ["ludi"], startMin: 12 * 60 + 30, endMin: 13 * 60 + 15, type: "dispersal", basis: "inferred", source: NO_SOURCE_HOURS, note: "The cavea empties." },
  { id: "amphitheatre.gates", venue: AMPHITHEATRE, days: ["ludi"], startMin: 13 * 60 + 15, endMin: 14 * 60 + 25, type: "gates-open", basis: "inferred", source: GAMES_HOURS, note: "The seats fill: officials in the first range, citizens in the middle, the poor and the women highest. The two lower ranges come in by the north and south entrances and the covered corridor, the highest by the outside stairs (attested, Mau 1899 pp. 216 to 218); the times are inferred." },
  { id: "amphitheatre.procession", venue: AMPHITHEATRE, days: ["ludi"], startMin: 14 * 60 + 25, endMin: 14 * 60 + 30, type: "procession", basis: "inferred", source: GAMES_HOURS, note: "The gladiators cross the arena from one entrance to the other before the fights (attested, Mau 1899 pp. 214 to 215); the time is inferred." },
  { id: "amphitheatre.games", venue: AMPHITHEATRE, days: ["ludi"], startMin: 14 * 60 + 30, endMin: 17 * 60, type: "games", basis: "inferred", source: GAMES_HOURS, note: "Pairs of gladiators, announced on the walls of the town as 20 or 30 pairs a show (attested, Mau 1899 ch. XXIX); the times and the length of a fight are inferred." },
  { id: "amphitheatre.leave", venue: AMPHITHEATRE, days: ["ludi"], startMin: 17 * 60, endMin: 18 * 60, type: "dispersal", basis: "inferred", source: GAMES_HOURS, note: "The crowd leaves the way it came." },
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
  rule === "ramp-up" ? 0.1 + 0.85 * along : rule === "full" ? 1 : rule === "ramp-down" ? 1 - along : 0;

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
