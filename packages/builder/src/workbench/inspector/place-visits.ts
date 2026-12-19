// A place's visitor history, read only from the session's recording: every "presence.arrived" event whose place is
// this place (or one of its rooms) is one entry, with the person, the clock time and whether they work there. Nothing
// is estimated: ticks the recording does not hold (thinned to stay in budget, or skipped by a jump) are reported as
// gaps, so the sheet can say which stretches it cannot speak for.
import { worksAt, type Society, type Team } from "@noopolis/model";
import type { ScannedTick } from "../../simulation/live/index.ts";

export interface PlaceVisit { tick: number; minute: number | undefined; person: string; staff: boolean }
export interface VisitGap { from: number; to: number; fromMinute: number | undefined; toMinute: number | undefined }
export interface PlaceVisits {
  visits: PlaceVisit[];
  /** The first and last recorded ticks read, -1 when none. */
  first: number;
  last: number;
  firstMinute: number | undefined;
  lastMinute: number | undefined;
  /** Stretches between recorded ticks that the recording does not hold. */
  gaps: VisitGap[];
}

interface Arrival { kind: "presence.arrived"; actor: string; place: string; tick: number | undefined }

function arrival(event: unknown): Arrival | null {
  if (!event || typeof event !== "object") return null;
  const e = event as { kind?: unknown; actor?: unknown; target?: unknown; payload?: { place?: unknown; tick?: unknown } };
  if (e.kind !== "presence.arrived" || typeof e.actor !== "string") return null;
  const place = typeof e.target === "string" ? e.target : typeof e.payload?.place === "string" ? e.payload.place : "";
  return { kind: e.kind, actor: e.actor, place, tick: typeof e.payload?.tick === "number" ? e.payload.tick : undefined };
}

/** Whether `person` works at `team`: it is their workplace, or they are on its staff. */
export function worksHere(s: Society, team: Team, personId: string): boolean {
  const person = s.people.find((each) => each.id === personId);
  return !!person && (person.teamIds.includes(team.id) || worksAt(s, person)?.id === team.id);
}

export const emptyVisits = (): PlaceVisits => ({ visits: [], first: -1, last: -1, firstMinute: undefined, lastMinute: undefined, gaps: [] });

/**
 * Adds `ticks` (in order, after what `into` holds) to a place's history. The session's first tick sets everyone
 * down where their day starts, which is no visit.
 */
export function addVisits(s: Society, team: Team, into: PlaceVisits, ticks: readonly ScannedTick[]): PlaceVisits {
  const out: PlaceVisits = { ...into, visits: [...into.visits], gaps: [...into.gaps] };
  for (const tick of ticks) {
    if (out.first < 0) { out.first = tick.tick; out.firstMinute = tick.localMinute; }
    else if (tick.tick > out.last + 1) out.gaps.push({ from: out.last, to: tick.tick, fromMinute: out.lastMinute, toMinute: tick.localMinute });
    out.last = tick.tick;
    out.lastMinute = tick.localMinute;
    for (const event of tick.events) {
      const seen = arrival(event);
      if (!seen || (seen.tick ?? tick.tick) === 0) continue;
      if (seen.place !== team.id && !seen.place.startsWith(team.id + "/")) continue;
      out.visits.push({ tick: tick.tick, minute: tick.localMinute, person: seen.actor, staff: worksHere(s, team, seen.actor) });
    }
  }
  return out;
}
