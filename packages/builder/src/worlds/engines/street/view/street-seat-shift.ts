// The way from one thing to another on the same seat: he puts his game away to laugh at her phone, she turns it to him.
// It is read back from the household's schedule at the minute shown, never from the pictures before, so a seek from
// either side, a replay and a pause all show the same pose.
import type { NormalizedLiveFrame } from "../../../core/index.ts";
import { restTagOf, type HomeAct, type HouseRoutineSpot } from "../../../shared/layout/index.ts";
import type { StreetPose } from "../three/street-movement.ts";

/** What each act on a sofa can come from without getting up, and how long the way takes, in the seconds of whoever watches
 *  (as sitting down does, street-home-walk.ts). There and back take the same time. */
const WAYS: Partial<Record<HomeAct, readonly [from: HomeAct, seconds: number]>> = { laugh: ["game", 3.2], game: ["laugh", 3.2], meme: ["scroll", 1.8], scroll: ["meme", 1.8] };
/** Played fast, a way takes at most this many minutes of the household: half of the shortest thing they do on a sofa (home-day.ts). */
const MOST = 4;

export function seatShift(pose: StreetPose, spotAt: (minute: number) => HouseRoutineSpot | undefined, frame: NormalizedLiveFrame | null | undefined): StreetPose {
  const rest = restTagOf(pose.rest), act = rest?.act, way = act && WAYS[act], asked = frame?.daylight?.minute ?? frame?.localMinute;
  if (!frame || !way || asked === undefined || rest?.kind !== "sofa" || pose.posture !== "seated" || pose.moving) return pose;
  const step = frame.tickSeconds ?? 60, speed = step / (frame.playbackSecondsPerTick ?? step), length = Math.min(MOST, way[1] * speed / 60);
  // Daylight runs on between two steps; the bare minute of a step does not.
  const now = frame.daylight ? asked : asked + (frame.renderTick - frame.tick) * step / 60;
  // The schedule changes on whole minutes: the last one on which this began, if it is that near.
  const spot = (minute: number): HouseRoutineSpot | undefined => spotAt(((minute % 1440) + 1440) % 1440);
  let start = Math.floor(asked + 1e-9);
  while (now - start < length) {
    const here = spot(start), before = spot(start - 1);
    if (!here || here.rest?.act !== act) return pose;
    if (before?.rest?.act === act) { start--; continue; }
    const same = before?.rest && before.rest.act === way[0] && before.at.every((v, i) => v === here.at[i]);
    return same ? { ...pose, rest: { ...rest, shift: { from: way[0], done: Math.max(0, (now - start) / length) } } } : pose;
  }
  return pose;
}
