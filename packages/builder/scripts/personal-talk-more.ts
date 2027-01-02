import { checkpoint, type Checkpoint } from "./personal-checkpoint.ts";
// Two rules of one person's talk at home. Both read only what this person carries, sees and hears.
// "More to say": in a quiet moment at home I may say a thing that I carry with me and that is true on any day. Its own reasons: how long the two of us
// have been silent, by my own nature, and whether I am at rest. My need for company and how close we are count as they do for every word.
// "Talk in light acts": an act that leaves my head free costs a word nothing, and I look up when somebody near me starts or ends something or comes in.
import { fnv } from "./personal-talk-near.ts";
import type { HomeTask } from "./society-task-state.ts";
import type { Fit } from "./personal-talk-types.ts";

const NIGHT = /\b(?:tonight|to bed|bedtime|this evening|good ?night)\b/i;
/** A line that names the night waits for the evening. No other line knows an hour. */
export const suitsHour = (line: string, minute: number) => !NIGHT.test(line) || minute % 1440 >= 1080;

/** How I am in this moment, for a quiet word. `rest`: my act is time of my own, or I do nothing. `fed`: I ate a short while ago. `duty`: something with an hour waits for me in the next two hours. */
export interface Ease { sociability: number; rest: boolean; fed: boolean; duty: boolean }
/** The wish to talk comes back after silence: in an hour for somebody sociable, in more than two hours for somebody quiet. */
export const talkAgain = (sociability: number) => 8400 - 4800 * sociability;

/** My words for a quiet moment with one person: the questions and the plain words apart, because a question waits for its answer.
 * `left`: my written lines for this person that suit the hour and are not worn today. `since`: seconds since a word went between us.
 * Such a word comes easier at rest and after a meal, when no duty waits. */
export function quietWords(left: readonly string[], since: number, me: Ease): Fit[] {
  const points = Math.round((3 * Math.min(1, since / talkAgain(me.sociability)) - 2.5) * 1000) / 1000, free = !me.duty;
  const why: [string, number][] = [[points < 0 ? "we talked a short while ago" : "long since we talked", points], ...(free && me.rest ? [["at rest", .8] as [string, number]] : []), ...(free && me.fed ? [["after a meal", .6] as [string, number]] : [])];
  // The key names the lines that are left. It changes with every line that I say, so the next one is a new thing to say, and a line that waited for the evening is new then.
  const key = "home/" + fnv(left.join("|")), fit = (family: string, lines: string[]): Fit[] => lines.length ? [{ kind: "mind", family, slots: {}, key, points, lines, why }] : [];
  return [...fit("home.ask", left.filter(l => l.endsWith("?"))), ...fit("home.talk", left.filter(l => !l.endsWith("?")))];
}

const LIGHT = /^(?:eat|get snack|drink|pour cup|make (?:mate|coffee|tea)|cook|watch|draw|sketch|sew|hem|knit|look out|rest|lie down|clear the table|wash up|tidy)/;
/** An act that leaves the head and the mouth free: time of one's own, a meal, a drink, the stove, the dishes, a drawing, a seam, the television.
 * Not the bathroom, and not work that needs the whole attention: an aim with a name of its own, a book, a screen, a call, a post. */
export const lightAct = (task: Pick<HomeTask, "action" | "room" | "easy"> | undefined) => !!task && task.room !== "bathroom" && (!!task.easy || LIGHT.test(task.action));

/** What I saw of the people near me at my last look: who was there, and the act of each. */
export function lookUps(draw: (tag: string) => number) {
  const acts = new Map<string, string>();
  let due: number | undefined;
  const kept = checkpoint({acts}, () => ({ due }), state => { ({ due } = state); for (const [who, act] of [...acts]) if (act) acts.set(who, "before/" + act); });
  // A memory that was saved before this rule has no such part: then I saw nobody yet.
  const clock: Checkpoint = { save: kept.save, load: (saved?: string) => { if (saved === undefined) { acts.clear(); due = undefined; } else kept.load(saved); } };
  return { clock,
    /** Every step: the people near me, and the act that I can see of each. Somebody new, or another act than a moment ago, makes me look up a moment later. */
    notice(now: number, near: readonly string[], actOf: (who: string) => string | undefined) {
      let changed = false;
      for (const who of [...acts.keys()]) if (!near.includes(who)) acts.delete(who);
      for (const who of near) { const act = actOf(who) ?? ""; if (acts.get(who) !== act) { acts.set(who, act); changed = true; } }
      if (changed && !(due !== undefined && now - due <= 10)) due = now + 1 + Math.floor(3 * draw("look up/" + now));
    },
    /** True once when the moment to look up has come. A moment that passed while I could not look is gone. */
    looks(now: number) { if (due === undefined || now < due) return false; const fresh = now - due <= 10; due = undefined; return fresh; } };
}
