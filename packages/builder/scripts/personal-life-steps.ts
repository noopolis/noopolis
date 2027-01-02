// What a body can do for an aim of a saved record. It reads the parts of the entry and never the words behind them.
import { calling, generic, giving } from "./personal-life-lexicon.ts";
import { lifeText } from "./personal-life-record.ts";
import type { Step } from "./personal-life-acts.ts";
import { many, tempoOf } from "./personal-life-tempo.ts";
import { parts, type Aim, type LifeProfile } from "./personal-life-types.ts";

const tempo = tempoOf(2);
/** Undefined when nobody could see anything of it: it stays on the mind, or the ordinary day does it. */
export function pieceOf(p: LifeProfile, a: Aim, draw: (key: string) => number): Step | undefined {
  const size = draw(a.id + "/length"), name = a.person?.id ? p.names?.[a.person.id]?.split(" ")[0] : undefined;
  const who = name ?? (a.person && lifeText(p, a.person.words).replace(/^(?:my|his|her|their) /i, "the ")), verb = a.label?.split(" ")[0]!.toLowerCase() ?? "";
  const base = { aim: a, rounds: a.seconds ? 1 : tempo.rounds(many.test(a.label ?? ""), a.id, draw) }, away = a.place?.at === "other";
  const time = (seconds: number) => Math.round(a.seconds ?? seconds), phone = !a.person?.id || away;
  if (a.how === "work") return away || !a.label || a.known === "shopping" ? undefined
    : { ...base, label: a.label, ...(a.place?.zone && { zone: a.place.zone }), ...(giving.has(verb) && { receiver: true as const }), ...(calling.has(verb) && !/^write/.test(verb) && { phone: true as const }), seconds: time(tempo.work(size)) };
  if (a.how === "see") {
    if (phone && !calling.has(verb)) return away || !a.label || a.person?.id ? undefined : { ...base, label: a.label, receiver: true, seconds: time(tempo.company(size)) };
    return { ...base, label: a.hidden || !a.label ? "keep " + who + " company" : a.label, ...(phone ? { phone: true as const } : { beside: a.person!.id! }), seconds: time(tempo.company(size)) };
  }
  // Somebody else has to act. What one can do is speak to them, and wait.
  if (a.how === "other") return a.way === "wait" || !who || !a.person!.id && generic.has(who.split(" ").at(-1)!.toLowerCase()) ? undefined
    : { ...base, rounds: 3, label: phone ? "call " + who : "have a word with " + who, ...(phone ? { phone: true as const } : { beside: a.person!.id! }), seconds: Math.round(40 + 80 * size) };
  // What is kept or guarded shows in a look from time to time. Strangers are watched from the post, a person of the home from beside them.
  if (a.how === "keep" && !a.hidden && (a.label || a.person)) return { ...base, rounds: 1, label: a.label ?? "keep an eye on " + who, ...(a.person?.id && !away ? { beside: a.person.id } : a.label ? {} : { post: true as const }), seconds: Math.round(60 * (1 + 3 * size)) };
  return;
}

/** When an aim is due, by this person's own clock. Undefined: not now. */
export function dueNow(a: Aim, minute: number): number | undefined {
  const now = minute % 1440, t = a.time;
  // What has to be done but is not wished for waits until the day gets short.
  const late = a.must ? -1.4 + 2 * Math.min(1, Math.max(0, (now - 480) / 600)) : 0;
  if (!t || t.every) return late;
  if (t.later) return -2.5;
  if (t.minute !== undefined) {
    const left = t.minute - now;
    if (t.before) return left < -90 ? -2 : left < 0 ? .6 : Math.max(0, 1.8 - left / 80);
    return left > 4 ? undefined : left < -60 ? -1.5 : 1.8;
  }
  if (t.part) {
    const [from, to] = parts[t.part], at = now < 300 && to > 1440 ? now + 1440 : now;
    return t.before ? at < to ? .8 : -1 : at < from ? undefined : at < to ? .9 : -1;
  }
  return t.before ? .8 : late;
}
