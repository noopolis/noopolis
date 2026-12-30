import type { WorldView } from "./society-bodies.ts";
import type { AgentState } from "./society-world-types.ts";

type Clock = Pick<WorldView, "day" | "minute">;
const minuteOf = (view: Clock) => (view.day ?? 0) * 1440 + view.minute;

/** A quiet pause and a time the person chose are separate. Explicitly waiting
 * for a new person, event or time replaces the old reminder. */
export function chooseWait(person: AgentState, view: Clock, goal: string) {
  person.waitingFor = goal || undefined;
  if (!goal) return;
  delete person.clockWait;
  if (!/^(?:[01]?\d|2[0-3]):[0-5]\d$/.test(goal)) return;
  const time = goal.padStart(5, "0");
  const minute = Number(time.slice(0, 2)) * 60 + Number(time.slice(3));
  const due = minuteOf(view) + (minute < view.minute ? 1440 : 0) + minute - view.minute;
  person.clockWait = { time, due, signaled: false };
}

/** Makes the time an opportunity for a decision. No prescribed words, movement
 * or cancellation of work. Sleeping people have no automatic alarm. */
export function settleWait(person: AgentState, view: Clock, sleeping: boolean) {
  const goal = person.clockWait;
  if (!goal) return;
  if (sleeping) {
    if (person.waitingFor?.padStart(5, "0") === goal.time) person.waitingFor = undefined;
    delete person.clockWait;
    return;
  }
  if (goal.signaled || minuteOf(view) < goal.due) return;
  goal.signaled = true;
  if (person.waitingFor?.padStart(5, "0") === goal.time) person.waitingFor = undefined;
  return goal.time;
}

export function withClockWait(person: AgentState, prompt: string) {
  const goal = person.clockWait;
  return goal ? prompt + "\nEarlier you chose to wait until " + goal.time + "." : prompt;
}

/** Capture the intended cue separately so replay can check the rendered prompt.
 * Only consume a due reminder when the person actually gets a turn. */
export function clockReceipt(person: AgentState) {
  const goal = person.clockWait;
  if (goal?.signaled) delete person.clockWait;
  return goal ? { waitClock: goal.time } : {};
}
