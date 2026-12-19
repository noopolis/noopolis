// A venue schedule for Pompeii: which event a venue holds at which hour of which kind of day, and what each entry
// rests on. The pilot covers the Large Theatre; the Odeon is listed as the roofed control. Other venues (amphitheatre,
// baths, temples, workshops) add entries here and nothing else changes.
//
// HONESTY RULE: no source read states a show hour at Pompeii. Every theatre time below is INFERRED from the general
// practice of daytime scenic games (ludi scaenici) and says so, in this data and in every label drawn from it.
// What is attested is only that the theatre had a velarium used on warm days (park guide p.113, Mau 1899 p.145).
import type { CityMap, MapBuilding } from "./city-map-data.ts";

export type Basis = "attested" | "inferred";
/** The simulated day carries no calendar, so a day is one of these kinds. */
export type DayKind = "ludi" | "ordinary";
export type EventType = "doors-open" | "performance" | "dispersal" | "recital" | "closed";
export type VenueId = "large-theatre" | "odeon";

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

export interface VenueInfo {
  readonly id: VenueId;
  readonly name: string;
  /** P-LOD plot id of the building (regio.insula.door), for the records. */
  readonly plod: string;
  /** The mapped area name the building is found by, so no building index is ever hard-coded. */
  readonly area: string;
  readonly roofed: boolean;
  /** A velarium is drawn over it on warm days of an event. */
  readonly velarium: boolean;
}

export const VENUES: Readonly<Record<VenueId, VenueInfo>> = {
  "large-theatre": { id: "large-theatre", name: "Large Theatre (Teatro Grande)", plod: "r8-i7-p20", area: "Large Theatre", roofed: false, velarium: true },
  odeon: { id: "odeon", name: "Odeon (Teatro Piccolo, theatrum tectum)", plod: "r8-i7-p19", area: "Odeon", roofed: true, velarium: false },
};

/** The day the viewer shows, because the simulated day has no calendar. Itself an inference, stated in every label. */
export const ASSUMED_DAY: DayKind = "ludi";
export const ASSUMED_DAY_NOTE = "inferred: the simulated day has no calendar, so it is shown as a festival day with scenic games";

const NO_SOURCE_HOURS = "inferred: no source read states a show hour at Pompeii; daytime scenic games are the general Roman practice";

export const VENUE_SCHEDULE: readonly VenueEntry[] = [
  { id: "large-theatre.doors", venue: "large-theatre", days: ["ludi"], startMin: 8 * 60 + 30, endMin: 9 * 60 + 30, type: "doors-open", basis: "inferred", source: NO_SOURCE_HOURS, note: "Spectators take their seats; the stage is empty." },
  { id: "large-theatre.show", venue: "large-theatre", days: ["ludi"], startMin: 9 * 60 + 30, endMin: 12 * 60 + 30, type: "performance", basis: "inferred", source: NO_SOURCE_HOURS, note: "Comedies and tragedies of the Greek and Roman tradition (park guide p.113); the hours are inferred." },
  { id: "large-theatre.leave", venue: "large-theatre", days: ["ludi"], startMin: 12 * 60 + 30, endMin: 13 * 60 + 15, type: "dispersal", basis: "inferred", source: NO_SOURCE_HOURS, note: "The cavea empties." },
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

const clockText = (min: number): string => `${String(Math.floor(min / 60)).padStart(2, "0")}:${String(min % 60).padStart(2, "0")}`;

/** Weather the awning goes up in: sun high, no rain, little wind. The thresholds are inferred. */
export const isWarm = (w: { sun?: number; rain?: number; wind?: number } | undefined): boolean =>
  !!w && (w.sun ?? 0) >= 0.45 && (w.rain ?? 0) < 0.15 && (w.wind ?? 0) < 0.65;

/** What a venue holds at a clock reading. */
export function venueState(venue: VenueId, clock: VenueClock): VenueState {
  const info = VENUES[venue], day = clock.day ?? ASSUMED_DAY;
  const minute = ((clock.minute % 1440) + 1440) % 1440;
  const entry = VENUE_SCHEDULE.find((e) => e.venue === venue && e.days.includes(day) && minute >= e.startMin && minute < e.endMin);
  const phase: EventType = entry?.type ?? "closed";
  const span = entry ? entry.endMin - entry.startMin : 1, along = entry ? (minute - entry.startMin) / span : 0;
  const fill = venue !== "large-theatre" ? 0
    : phase === "doors-open" ? 0.1 + 0.85 * along : phase === "performance" ? 1 : phase === "dispersal" ? 1 - along : 0;
  const live = venue === "large-theatre" && (phase === "doors-open" || phase === "performance" || phase === "dispersal");
  const velarium = !info.velarium ? "none" : live && clock.warm ? "deployed" : "furled";
  const when = entry ? `${phase} ${clockText(entry.startMin)} to ${clockText(entry.endMin)}` : "no event now";
  return {
    venue, entry, phase, fill, actors: venue === "large-theatre" && phase === "performance", velarium, roofed: info.roofed,
    label: `${info.name}: ${when} (${entry?.basis ?? "inferred"} times; ${ASSUMED_DAY_NOTE})`,
  };
}

/** The building of a venue on a map, found by its mapped area name. */
export function venueBuilding(map: CityMap, venue: VenueId): MapBuilding | undefined {
  const area = VENUES[venue].area;
  return map.buildings.find((b) => !b.hidden && !b.outline && b.partOf === undefined && b.name === area);
}
