// The crew of the Colosseum's awning: what should be out now, and the cloth on its way there. By itself the awning is out
// while the house is open on a dry and calm day, and follows the sun; a visitor may order it out or in at any time, and it
// goes by itself again as soon as the day agrees with that order.
import { awningBetween, awningForSun, FURLED, SPREAD, type AwningState } from "../layout/colosseum-awning.ts";
import { ROME_SHOW } from "../layout/rome-show-hours.ts";
import { isWarm } from "../layout/pompeii-venue-schedule.ts";

export interface AwningMoment {
  /** Minute of the day. */
  readonly minute: number;
  readonly weather?: { sun?: number; rain?: number; wind?: number } | undefined;
  /** To the sun along the axes of the building, or nothing by night. */
  readonly sun?: readonly [number, number, number] | undefined;
}

/** The sailors start half an hour after the arches open and stay until the last people leave. */
export const awningDue = ({ minute, weather, sun }: AwningMoment): boolean =>
  minute >= ROME_SHOW.open + 30 && minute < ROME_SHOW.end && !!sun && sun[1] > .05 && isWarm(weather);

const STEPS = 12;
/** Real milliseconds between two steps of the cloth, and minutes of the clock after which it simply lies as it should. */
export const STEP_MS = 120, JUMP_MIN = 12;

export interface AwningCrew {
  /** The cloth to draw now, whether it is out or on its way out, and whether it still moves. */
  at(moment: AwningMoment, now: number): { readonly state: AwningState; readonly out: boolean; readonly moving: boolean };
  /** A visitor's order: the other way from how it is. */
  toggle(): void;
}

export function awningCrew(): AwningCrew {
  let order: boolean | undefined, out = false, key = "", from = FURLED, to = FURLED, step = STEPS, state = FURLED, last = 0, minute = NaN;
  return {
    toggle() { order = !out; },
    at(moment, now) {
      const due = awningDue(moment);
      if (order === due) order = undefined;
      out = order ?? due;
      // The sun moves on in steps, so the cloth is made anew a few times a day only.
      const sun = moment.sun && moment.sun[1] > .05 ? moment.sun : undefined, next = out ? `out.${sun?.map((n) => Math.round(n * 10)).join() ?? ""}` : "in";
      if (next !== key) {
        const wanted = !out ? FURLED : sun ? awningForSun(sun) : SPREAD;
        key = next; from = state; to = wanted.some((n) => n) || !out ? wanted : SPREAD; step = 0; last = now;
      }
      if (!(Math.abs(moment.minute - minute) < JUMP_MIN)) step = STEPS;
      minute = moment.minute;
      if (step < STEPS && now - last >= STEP_MS) { step++; last = now; }
      const shown = awningBetween(from, to, step / STEPS);
      if (shown.some((n, i) => n !== state[i])) state = shown;
      return { state, out, moving: step < STEPS };
    },
  };
}
