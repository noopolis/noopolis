import { checkpoint } from "./personal-checkpoint.ts";
import { requiresBothHands } from "@noopolis/model";
import type { HomeTask } from "./society-task-state.ts";
import type { HeardLine } from "./society-world-types.ts";

type Sample = (key: string) => number;
export function replyDelay(text: string, work: HomeTask | undefined, outgoing: number, draw: Sample) {
  const fine = work && /draw|sketch|cut|laptop|write|cook|sew|read/.test(work.action);
  const effort = work && requiresBothHands(work.prop, work.action) ? 3 : fine ? 2 : work ? 1 : 0;
  const length = Math.min(3, text.trim().split(/\s+/).length / 5);
  const familiar = /^(hi|hey|morning|hello|hungry|you okay)\b/i.test(text);
  const attention = fine && !familiar ? 1 + 4*(1-outgoing) : 0;
  return Math.floor((familiar ? .4 : 1)*effort + length + attention + (1-outgoing)*(1+draw("reply/"+text)));
}

/** Recognition comes from my own encounters. A person already present at the start is familiar to the scene. */
export function attention(outgoing: number, draw: Sample) {
  const met = new Map<string, { first: number; last: number; known: boolean }>();
  let first = true, glance = 0, lastTask: string | undefined;
  const delays = new Map<string, number>();
  function notice(now: number, visible: readonly string[], heard: readonly HeardLine[], name: (id: string) => string) {
    for (const id of visible) {
      let encounter = met.get(id);
      if (!encounter || now - encounter.last >= 90) {
        encounter = { first: now, last: now, known: first };
        met.set(id, encounter);
      }
      encounter.last = now;
      if (now - encounter.first > 20 || heard.some(l => l.speaker === name(id) && l.band === "clear"
        && (l.untilSec ?? now) >= encounter.first && (l.untilSec ?? now) <= now)) encounter.known = true;
    }
    first = false;
  }
  function delay(line: HeardLine, work: HomeTask | undefined) {
    const saved = delays.get(line.line);
    if (saved !== undefined) return saved;
    const seconds = replyDelay(line.text, work, outgoing, draw);
    if (delays.size >= 24) delays.clear();
    delays.set(line.line, seconds);
    return seconds;
  }
  function thought(now: number, work: HomeTask | undefined) {
    if (!work || work.durationSec < 50 || work.room === "bathroom") return false;
    const interval = (n: number) => Math.round(25 + 55 * (1 - outgoing) + 60 * draw("attention/" + work.action + "/" + n));
    if (work.taskId !== lastTask) {
      lastTask = work.taskId;
      glance = work.startedSec + interval(0);
    }
    if (now < glance) return false;
    glance = now + interval(now - work.startedSec);
    return true;
  }
  return { notice, clock:checkpoint({met,delays},()=>({first,glance,lastTask}),state=>{({first,glance}=state);lastTask=state.lastTask && "before/"+state.lastTask;}), delay, thought, met: (id: string) => !!met.get(id)?.known };
}
