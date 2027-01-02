// When what a resident is asked to do at home last changed, read back from the household's schedule, so a body
// seeked into the middle of a walk or of sitting down stands where one played there does (street-home-walk.ts).
import { isMindControlled, mindHomeTransition, sitsOnLegs, type Anchor, type HomeActivity, type HouseRoutineSpot } from "../../../shared/layout/index.ts";

/** When a request at home began, in ticks, and what was asked before it (place, activity, spot and any prior change). */
export interface HomeRequest {
  tick: number;
  from?: { place: string | undefined; phase: HomeActivity; spot?: HouseRoutineSpot | undefined; anchor?: Anchor | undefined; since?: HomeRequest | undefined } | undefined;
}

interface Schedule {
  housePhase(household: string, minute: number, id: string): HomeActivity;
  houseSpot(household: string, id: string, minute: number): HouseRoutineSpot | undefined;
}

// The longest a home motion runs (standing up, crossing the flat and sitting down), in the clock's seconds: an older
// request has long settled. A sit/rise reversal only matters within its own shorter window.
const LONGEST = 40, REVERSAL_WINDOW = 8;
const wrap = (minute: number): number => ((minute % 1440) + 1440) % 1440;
const same = (a: HouseRoutineSpot | undefined, b: HouseRoutineSpot | undefined): boolean =>
  a === b || !!a && !!b && a.posture === b.posture && a.inside.id === b.inside.id && a.inside.floor === b.inside.floor && a.at.every((v, i) => v === b.at[i]);

/** The tick at `minute` (now `tick`) where the household's schedule last changed what `id` is asked, a whole minute
 * the schedule steps on, chained back through any earlier changes within the sit/rise reversal window so reversals
 * seek cleanly without scanning the whole window on ordinary household requests. */
export function homeRequest(schedule: Schedule, household: string, id: string, place: string | undefined, minute: number, tick: number,
  tickSeconds: number, secondsPerTick: number): HomeRequest | undefined {
  const ask = (m: number) => ({ phase: schedule.housePhase(household, wrap(m), id), spot: place?.includes("/") ? undefined : schedule.houseSpot(household, id, wrap(m)) });
  let cur = ask(minute);
  const minutesPerTick = tickSeconds / 60;
  if (isMindControlled(id)) {
    const change = mindHomeTransition(id, place);
    if (!change || cur.phase === "sleep" || !(minutesPerTick > 0)) return undefined;
    const elapsed = wrap(minute) - wrap(change.changedAtMin);
    const age = Math.abs(elapsed) < 1e-8 ? 0 : wrap(elapsed);
    if (age * 60 > LONGEST) return undefined;
    const spot = schedule.houseSpot(household, id, wrap(change.changedAtMin - 1 / 60));
    return spot ? { tick: tick - age / minutesPerTick, from: { place, phase: change.prevRoom, spot } } : undefined;
  }
  const perSecond = minutesPerTick / Math.max(1e-6, secondsPerTick);
  let limit = Math.min(1440, Math.ceil(LONGEST * perSecond) + 1);
  const reversalSteps = Math.min(1440, Math.ceil(REVERSAL_WINDOW * perSecond) + 1);
  const changes: { tick: number; from: { place: string | undefined; phase: HomeActivity; spot?: HouseRoutineSpot | undefined } }[] = [];
  for (let m = Math.floor(minute), back = 0; back < limit; back++, m--) {
    const before = ask(m - 1);
    if (before.phase !== cur.phase || !same(before.spot, cur.spot)) {
      changes.push({ tick: tick - (minute - m) / minutesPerTick, from: { place, phase: before.phase, spot: before.spot } });
      if (!sitsOnLegs(cur.spot?.rest) && !sitsOnLegs(before.spot?.rest)) break;
      limit = Math.min(limit, back + 1 + reversalSteps);
      cur = before;
    }
  }
  let request: HomeRequest | undefined;
  for (let i = changes.length - 1; i >= 0; i--) {
    const change = changes[i]!;
    request = { tick: change.tick, from: { ...change.from, ...(request && { since: request }) } };
  }
  return request;
}
