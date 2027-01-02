// The last way to a record, when neither an author nor a model wrote one: the rules draft the same form from the goal,
// and the same check reads it. They know the plainest sentences only.
import { stepFor } from "./personal-life-acts.ts";
import { groceryList } from "./personal-errands.ts";
import { aloof } from "./personal-life-lexicon.ts";
import { lifeText, rulesLife } from "./personal-life-record.ts";
import { checkLife, kinds, SAVED_FORM, serves, type SavedAim, type SavedLife, type SavedPerson } from "./personal-life-saved.ts";
import { namedTime, seenAs } from "./personal-life-tempo.ts";
import type { Aim, Life, LifeProfile, Who } from "./personal-life-types.ts";

const clockOf = (m: number) => String(Math.floor(m / 60)).padStart(2, "0") + ":" + String(m % 60).padStart(2, "0");
const buying = /^(?:buy|get|fetch|pick|collect|shop|bring|order)\b/i;

export function draftLife(p: LifeProfile): SavedLife {
  const life = rulesLife(p), text = (w: readonly [string, number, number]) => lifeText(p, w as Aim["words"]);
  const person = (w: Who | undefined): SavedPerson | undefined => w && { quote: text(w.words), id: w.id ?? null };
  const aims = life.aims.map((a): SavedAim => {
    const quote = text(a.words), low = quote.toLowerCase(), step = stepFor(p, life, a, () => .5), verb = a.act ? text(a.act).toLowerCase() : "";
    const shopping = a.how === "work" && (a.known === "shopping" || buying.test(verb) && groceryList(quote).length > 0);
    const known = shopping ? "groceries" : (Object.keys(serves) as (keyof typeof serves)[]).find(k => serves[k] === a.known);
    const far = [...aloof].some(w => low.split(/\W+/).includes(w)), seen = step && seenAs(step.label).replace(/ (?:that )?I .*$/, ""), act = seen ? /^keep .* company$/.test(seen) ? undefined : seen : a.how === "work" && a.known ? a.known === "cut" ? "cut cardboard" : verb : undefined;
    const kind = a.how === "work" ? act || shopping ? "do" : "keep" : a.how === "see" ? a.person ? "with" : "keep" : a.how === "avoid" ? a.person || far ? "away" : "refuse"
      : (Object.keys(kinds) as (keyof typeof kinds)[]).find(k => kinds[k] === a.how)!;
    const minutes = namedTime(quote), other = person(a.person), t = a.time;
    return { quote, kind,
      ...(act && (kind === "do" || kind === "with") ? { act } : kind === "do" ? { act: verb } : {}), ...(known && { serves: known }), ...(other && { person: other }),
      ...(a.thing && { thing: text(a.thing) }), ...(a.place ? { place: { quote: text(a.place.words), room: a.place.at !== "home" ? "away" as const : a.place.zone ?? null } } : step?.zone && a.thing ? { place: { quote: text(a.thing), room: step.zone } } : {}),
      ...(t && { when: { quote: text(t.words), ...(t.minute !== undefined && { at: clockOf(t.minute) }), ...(t.before && /^(?:before|by)\b/i.test(text(t.words)) && { before: true }), ...(t.daily && /\bhours?\b/.test(text(t.words)) && { every: /half/.test(text(t.words)) ? 30 : 60 }) } }),
      ...(minutes && { minutes: minutes / 60 }), ...(a.hidden && { secret: true }) };
  });
  return { form: SAVED_FORM, person: p.id, by: "rules", aims,
    worries: life.worries.map(w => ({ quote: text(w.words), weight: w.weight, ...(w.aim && { aim: Number(w.aim.slice(4)) }), ...(w.who && { person: person(w.who)! }), ...(w.hidden && { secret: true }) })),
    people: life.people.flatMap(b => b.feels.flatMap(f => text(f.words) && text(b.who.words) && !b.who.words[0].startsWith("tie") ? [{ quote: text(f.words), person: person(b.who)!, feels: f.feeling }] : [])),
    mind: life.mind.map(m => ({ quote: text(m.words), ...(m.who && { person: person(m.who)! }), ...(m.hidden && { secret: true }) })),
    habits: life.habits.map(h => ({ quote: text(h.words), ...(h.minute !== undefined && { at: clockOf(h.minute) }) })),
    ...(life.manner.words.length && { manner: { quotes: life.manner.words.map(text), talk: life.manner.talk, warmth: life.manner.warmth, patience: life.manner.patience } }) };
}

/** The record that a run uses: the saved one of this person, or the draft of the rules. */
export const lifeOf = (p: LifeProfile, saved: unknown): Life => checkLife(saved ?? draftLife(p), p).life;
