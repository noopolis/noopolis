import { waitDurationSec } from "@noopolis/model";
import { clockSec } from "./society-walking-party.ts";
import type { WorldView } from "./society-bodies.ts";
import type { AgentState } from "./society-world-types.ts";

type Clock = Pick<WorldView, "day" | "minute" | "simTimeSec" | "simSecondsPerTick" | "tick">;
const minuteOf = (view: Clock) => (view.day ?? 0) * 1440 + view.minute;

/** A quiet pause and a time the person chose are separate. Explicitly waiting
 * for a new person, event or time replaces the old reminder. */
export function chooseWait(person: AgentState, view: Clock, goal: string) {
  person.waitingFor = goal || undefined;
  if (!goal) return;
  delete person.clockWait;
  const seconds = waitDurationSec(goal);
  if (seconds !== undefined) {
    person.clockWait = { time: "+" + seconds + "s", seconds, requested: goal, dueSec: clockSec(view) + seconds, signaled: false };
    return;
  }
  if (!/^(?:[01]?\d|2[0-3]):[0-5]\d$/.test(goal)) return;
  const time = goal.padStart(5, "0");
  const minute = Number(time.slice(0, 2)) * 60 + Number(time.slice(3));
  const due = minuteOf(view) + (minute < view.minute ? 1440 : 0) + minute - view.minute;
  person.clockWait = { time, minute: due, signaled: false };
}

/** Makes the time an opportunity for a decision. No prescribed words, movement
 * or cancellation of work. Sleeping people have no automatic alarm. */
export function settleWait(person: AgentState, view: Clock, sleeping: boolean) {
  const goal = person.clockWait;
  if (!goal) return;
  const waiting = "requested" in goal ? person.waitingFor === goal.requested : person.waitingFor?.padStart(5, "0") === goal.time;
  if (sleeping) {
    if (waiting) person.waitingFor = undefined;
    delete person.clockWait;
    return;
  }
  if (goal.signaled || ("minute" in goal ? minuteOf(view) < goal.minute : clockSec(view) < goal.dueSec)) return;
  goal.signaled = true;
  if (waiting) person.waitingFor = undefined;
  return "minute" in goal ? "it is " + goal.time : "chosen wait elapsed";
}

/** A chosen wall time is its next occurrence. After midnight an early
 * wake refers to today. A delayed reminder is never a new deadline. */
export function nextDayWait(person: AgentState, minute: number) {
  const goal = person.clockWait;
  return !!goal && "minute" in goal && !goal.signaled && goal.minute % 1440 < minute;
}

export function withClockWait(person: AgentState, prompt: string, now: number, minute: number) {
  const goal = person.clockWait;
  if (!goal) return prompt;
  if ("minute" in goal) return prompt + "\nEarlier you chose to wait until " + goal.time + (nextDayWait(person, minute) ? " tomorrow." : ".");
  const remaining = Math.ceil(goal.dueSec - now);
  return prompt + "\nEarlier you chose to wait for " + goal.seconds + "s. " + (remaining > 0 ? remaining + "s left." : "Time is up.");
}

/** A brief reply during a chosen wait does not reset it to the routine
 * interval. A new physical action can have its own schedule. */
export function remainingWait(person: AgentState, now: number, acted: boolean) {
  const goal = person.clockWait;
  if (!goal || !("seconds" in goal) || (acted && !person.waitingFor) || goal.dueSec <= now)
    return waitDurationSec(person.waitingFor);
  return goal.dueSec - now;
}

/** Capture the intended cue separately so replay can check the rendered prompt.
 * Only consume a due reminder when the person actually gets a turn. */
export function clockReceipt(person: AgentState, minute: number) {
  const goal = person.clockWait;
  if (!goal) return {};
  const waitTomorrow = nextDayWait(person, minute);
  if (goal.signaled) delete person.clockWait;
  return { waitClock: goal.time, waitTomorrow };
}
