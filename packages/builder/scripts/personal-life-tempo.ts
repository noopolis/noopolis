import { checkpoint } from "./personal-checkpoint.ts";
// How a private life fills time. The first form was made for some minutes, the second for a whole day.
// A session is a piece of the work. The next piece comes after hours, by this person's own draw.
import type { Aim } from "./personal-life-types.ts";

const numbers: Readonly<Record<string, number>> = { a: 1, an: 1, "half an": .5, "a quarter of an": .25, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, twelve: 12, fifteen: 15, twenty: 20, thirty: 30, forty: 40 };
const span = new RegExp("\\b(\\d+|" + Object.keys(numbers).sort((a, b) => b.length - a.length).join("|") + ") (?:[a-z]+ )?(minute|hour)s?\\b", "i");
/** "For ten minutes", "a quiet hour": a time that the person named, in seconds. */
export function namedTime(text: string): number | undefined {
  const m = span.exec(text);
  if (!m || /\b(?:every|each|until|before|by|in)\s*$/i.test(text.slice(0, m.index))) return;
  return Math.min(5400, Math.round((numbers[m[1]!.toLowerCase()] ?? Number(m[1])) * (m[2]!.toLowerCase() === "hour" ? 3600 : 60)));
}

export interface Tempo {
  /** One piece of own work, and some time with somebody or on the phone. */
  work: (size: number) => number;
  company: (size: number) => number;
  rounds: (several: boolean, id: string, draw: (key: string) => number) => number;
  total: (seconds: number, rounds: number) => number;
  /** Until the next piece of the same work. */
  between: (a: Aim, n: number, draw: (key: string) => number) => number;
  /** Until something that never ends comes back: a look after somebody, a rest, a thought. */
  back: (a: Aim, draw: (key: string) => number) => number | undefined;
  /** Until the next worry. The first ones of a day come faster than the tenth. */
  worry: (draw: (key: string) => number, n: number) => number;
  /** Before another look into the same room for somebody, and before going out of the way again. */
  look: number;
  away: number;
}
const first: Tempo = {
  work: s => 110 + 290 * s, company: s => 80 + 200 * s,
  rounds: (_, id, draw) => draw("rounds/" + id) < .35 ? 2 : 1, total: (seconds, rounds) => seconds * (rounds > 1 ? 1.6 : 1),
  between: () => 0, back: () => undefined, worry: draw => 150 + 260 * draw("worry pause"), look: 240, away: 420,
};
/** More than one thing takes more than one sitting. */
export const many = /\b(?:every|all|each|both|several|dozen|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|twenty|thirty|forty|fifty|hundred|\d+)\b|[a-z]{2}[^su\W]s\b(?!['’])/i;
// The name of the draw comes last: two aims of one person must not get nearly the same number.
const day: Tempo = {
  work: s => 60 * (4 + 16 * s), company: s => 60 * (3 + 8 * s),
  rounds: (several, id, draw) => several ? 2 + Math.floor(4 * draw(id + "/rounds")) : 1 + Math.floor(2 * draw(id + "/rounds")), total: (seconds, rounds) => seconds * rounds,
  between: (a, n, draw) => 3600 * (1.2 + 2.3 * draw(a.id + "/" + n + "/between")) * (a.time?.before ? .3 : 1),
  back: (a, draw) => a.how === "work" ? undefined : 3600 * (a.how === "keep" ? .7 + 1.3 * draw(a.id + "/back") : 2.5 + 3 * draw(a.id + "/back")),
  worry: (draw, n) => 60 * Math.min(150, (9 + 16 * draw("worry pause")) * (1 + .8 * n)), look: 1200, away: 1200,
};
export const tempoOf = (level: 1 | 2): Tempo => level === 1 ? first : day;

/** An act as somebody would name what they see. Help, a check and a wish have no body of their own. */
export function seenAs(label: string): string {
  return label.replace(/\b(?:at last|for once|finally|once and for all)\b ?/gi, "").trim()
    .replace(/^(?:make|get|let) ((?:the )?[\p{L}'’-]+) (?:to )?(laugh|smile|eat|sleep|rest|talk|play|dance|sing|relax|calm|move|read|practise|practice)\b.*$/iu, "try to make $1 $2")
    .replace(/^make sure (?:that )?((?:the )?[\p{L}'’-]+(?: [\p{Lu}][\p{L}'’-]+)?)\b.*$/u, "check on $1")
    .replace(/^(?:have|get) (?:a )?(?:good |proper |quick )?(word|talk|chat) with\b.*?(\p{Lu}[\p{L}'’-]*).*$/u, "talk quietly with $2");
}

/** An act is written as others see it: "soak his swollen feet". Its owner says "my". After another name the word may mean that person. */
export const inOwnVoice = (act: string) => act.replace(/\b(?:himself|herself|themselves)\b/g, "myself")
  .replace(/\b(?:his|her|their)(?= \p{L})/gu, (word, at: number) => /\p{Lu}/u.test(act.slice(0, at)) ? word : "my");

/** Nobody tidies without end. Between two of these things a person just stands there for a while. */
const breather = 360;
/** A post where somebody stands for hours: what anybody does there when nothing else is asked. The trade has its own rules and goes first. */
const upkeep: readonly [act: string, seconds: number][] = [["wipe things down", 70], ["tidy up", 90], ["see that everything is in its place", 60], ["stretch", 25], ["look around", 45], ["check the phone", 50]];
export interface PostAct { action: string; seconds: number }
export function post(draw: (key: string) => number) {
  let phone = false, last = -Infinity;
  const due = new Map<string, number>(), least = 60 + 100 * draw("post"), pause = (action: string) => 60 * (20 + 25 * draw("post/" + action));
  return {
    clock: checkpoint({due},()=>({phone,last}),state=>{({phone,last}=state);}),
    /** How long this person stands still from `since` on: until the next thing falls due, and a while after the last one. */
    stands: (since: number) => Math.round(Math.max(least, last + breather - since, Math.min(900, ...[...due].filter(([a]) => phone || a !== "check the phone").map(([, at]) => at - since)))),
    acts(now: number, hasPhone: boolean): PostAct[] {
      phone = hasPhone;
      if (now - last < breather) return [];
      for (const [a] of upkeep) if (!due.has(a)) due.set(a, now + pause(a) * draw("post first/" + a) - 300);
      return upkeep.filter(([a]) => now >= due.get(a)! && (phone || a !== "check the phone"))
        .sort(([a], [b]) => due.get(a)! - due.get(b)!).slice(0, 1).map(([action, s]) => ({ action, seconds: Math.round(s * (.6 + .9 * draw(Math.floor(now / 1800) + "/post time/" + action))) }));
    },
    did(action: string, now: number) { if (due.has(action)) { due.set(action, now + pause(action)); last = now; } },
  };
}
