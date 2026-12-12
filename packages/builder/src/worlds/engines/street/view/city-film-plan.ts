// The shot list of a real city's tour film, as a short film tells its story (city-film-story.ts): an aerial over the
// city at golden hour, a slow descent to the family's home, a look in through their window, the street as one of them
// sets out, the walk, a look in on the family waiting at the place they meet, a short beat of the city's transit,
// a descent as they arrive, the family together, and the rise back up over the city. Each shot has a length it keeps
// to (a story moment it waits for may hold it up to its cap) and the family's message, if one is sent then. Pure.
import type { FilmCast, FilmStory } from "./city-film-story.ts";
import { PLAIN } from "./city-story-voice.ts";

/** How a shot frames its subject: from high above, flying down onto it, through the window of its floor, at street
 *  level ahead of a walker, over a walker's shoulder, or rising away. */
export type FilmShotKind = "aerial" | "descent" | "window" | "street" | "shoulder" | "rise";
export type FilmSubject =
  | { type: "city" }
  | { type: "place"; id: string; person?: string | undefined }
  | { type: "person"; id: string }
  | { type: "transit"; near: string };
/** A story moment a shot waits for before it may end: the leaver sets out, the leaver arrives. */
export type FilmCue = "leaves" | "arrives";

/** One message of the family's chat: who sends it, to whom, the facts it may use, an authored line from them, the
 *  first names and words it must not use (the sender, whoever it would get wrong, such as someone it is not going to
 *  see, and a walk the sender is not on, or has not ended), and
 *  the words of a concrete detail (where: the meeting place; why: someone's work or school there; what: what happens
 *  there), at least one of which it must say. */
export interface FilmMessage { from: FilmCast; to: FilmCast[]; facts: string[]; ask: string; authored: string; avoid: string[]; details: string[] }

export interface FilmShot {
  id: string;
  kind: FilmShotKind;
  subject: FilmSubject;
  /** The shortest and longest the shot lasts, in seconds. */
  min: number;
  max: number;
  until?: FilmCue | undefined;
  /** Starts with a short dip through black, or flies on from the shot before. */
  enter: "cut" | "fly";
  title: string;
  caption: string;
  message?: FilmMessage | undefined;
  /** The minute of the day the shot plays at: the clock jumps there first, behind a title card with this label, when
   *  it is not there already. */
  at?: { minute: number; label: string } | undefined;
}
export interface PlanOptions {
  /** The minute of golden hour, which the opening plays at when the story comes later. */
  golden: number;
  /** Whether the city has trams or trains near the meeting place, for the beat between the two halves. */
  transit?: boolean | undefined;
  /** The clock's minute when the film starts: past golden hour, the opening plays just before the story instead. */
  now?: number | undefined;
}

/** The longest any shot lasts, and the longest a shot that waits for the story may hold. */
export const SHOT_CAP = 12, STORY_CAP = 14;
/** The transit beat is a glance, not a scene. */
export const BEAT_CAP = 5;
/** How many minutes before the leaver sets out the story starts, and before golden hour's lowest sun the opening. */
export const LEAD = 4, GOLDEN_LEAD = 10;

const list = (names: readonly string[]): string => names.length > 1 ? names.slice(0, -1).join(", ") + " and " + names.at(-1) : names[0] ?? "";
const article = (word: string): string => (/^[aeiou]/i.test(word) ? "an " : "a ") + word;
// What someone does at the meeting place, as a fact ("Greet is a verger at Oude Kerk.").
const roleAt = (p: FilmCast, place: string): string | undefined => p.role ? p.first + " is " + article(p.role.toLowerCase()) + " at " + place + "." : undefined;
// The meeting place as its design describes it ("Oude Kerk is the oldest church in the city: ...").
const about = (meet: FilmStory["meet"]): string | undefined => {
  const text = meet.about?.trim();
  if (!text) return undefined;
  const sentence = text.match(/^[^.!?]+[.!?]?/)?.[0] ?? text, closed = /[.!?]$/.test(sentence) ? sentence : sentence + ".";
  return /^(the|a|an)\s/i.test(closed) ? meet.name + " is " + closed.charAt(0).toLowerCase() + closed.slice(1) : meet.name + ": " + closed;
};

/** The facts every message of the story may draw on. */
export function storyFacts(story: FilmStory, city: string): string[] {
  const { leaver, waiting, staying, meet, home } = story, there = list(waiting.map(w => w.first));
  return [
    "The " + story.family + " family lives in " + (home.district ?? city) + ", " + city + ".",
    leaver.first + " is leaving home now and " + (/walk/i.test(story.mode) ? "walking" : /bi(ke|cycle)|cycle/i.test(story.mode) ? "cycling" : "going") + " to " + meet.name + ".",
    there + (waiting.length > 1 ? " are" : " is") + " at " + meet.name + " already.",
    ...(staying.length ? [list(staying.map(s => s.first)) + (staying.length > 1 ? " stay" : " stays") + " at home."] : []),
    ...[leaver, ...waiting].flatMap(p => roleAt(p, meet.name) ?? []),
    ...(about(meet) ? [about(meet)!] : []),
  ];
}

function messages(story: FilmStory, city: string): Record<"leave" | "reply" | "home" | "here", FilmMessage | undefined> {
  const { leaver, waiting, staying, meet } = story, family = [...waiting, ...staying], facts = storyFacts(story, city);
  const short = meet.name.replace(/^(Café|Cafe|Bar|Restaurant)\s+/i, "");
  const [host] = waiting, [kid] = staying, firsts = (people: readonly FilmCast[]) => people.map(p => p.first);
  // A concrete detail any line may carry: the meeting place by its own words ("oude", "kerk", "temple"), what the family
  // do there ("verger", "pupil") and what happens there, by the place's description ("organ", "recitals").
  const words = (text: string, least: number): string[] => (text.toLowerCase().match(new RegExp("\\p{L}{" + least + ",}", "gu")) ?? []).filter(w => !PLAIN.has(w));
  const details = [...new Set([...words(meet.name + " " + (meet.use ?? ""), 4), ...words([leaver, ...waiting].map(p => p.role ?? "").join(" "), 4),
    ...words(meet.about ?? "", 5)])];
  // Words of a walk, for the messages of someone already there; and of arriving, for someone still on the way.
  const walking = ["walking", "leaving", "heading", "cycling", "way"], arriving = ["arrived", "made", "reached"];
  const doing = (p: FilmCast): string => p.role ? ", where you are " + article(p.role.toLowerCase()) : "";
  // The authored lines carry the same detail a model's must: what someone does there, when the design says.
  const work = (p: FilmCast | undefined): string | undefined => p?.role && "my " + p.role.toLowerCase() + " work";
  return {
    leave: { from: leaver, to: family, facts, ask: "You are leaving home now for " + meet.name + doing(leaver) + ". Tell your family where you are " +
        "going and why, with one thing from the facts (who is there, what you do there or what happens there).",
      authored: work(leaver) ? "Leaving home now for " + work(leaver) + " at " + meet.name + "." : "Leaving home now, on my way to " + meet.name + ".", avoid: [...firsts([leaver, ...staying]), ...arriving], details },
    reply: host && { from: host, to: [leaver, ...family.filter(f => f !== host)], facts,
      ask: "You" + (waiting.length > 1 ? " and " + list(waiting.filter(w => w !== host).map(w => w.first)) : "") + " are at " + meet.name + doing(host) +
        ". Answer " + leaver.first + ": say where you are and one thing from the facts about it (what you do there or what happens there).",
      authored: (waiting.length > 1 ? list(waiting.filter(w => w !== host).map(w => w.first)) + " and I are" : "I am") + " here at " + short +
        (work(host) ? " for " + work(host) + ". See you here, " + leaver.first + "!" : ". See you soon!"),
      avoid: [...firsts([host, ...staying]), ...walking], details },
    home: kid && { from: kid, to: [leaver, ...waiting], facts,
      ask: "You are at home. Ask " + leaver.first + " to say hello to " + list(waiting.map(w => w.first)) + " at " + meet.name + " for you.",
      authored: "Say hello to " + list(waiting.map(w => w.first)) + " at " + short + " from home!", avoid: [kid.first], details },
    here: { from: leaver, to: family, facts, ask: "You have arrived at " + meet.name + " and are with " + list(waiting.map(w => w.first)) +
        " now. Tell your family, with one thing from the facts about " + meet.name + ".",
      authored: "Made it to " + short + ". With " + list(waiting.map(w => w.first)) + " now" + (work(leaver) ? ", ready for " + work(leaver) : "") + ".", avoid: [...firsts([leaver, ...staying]), ...walking],
      details },
  };
}

// The part of the day a minute falls in, for the film's words.
const dayPart = (minute: number): string => minute < 12 * 60 ? "morning" : minute < 17 * 60 ? "afternoon" : "evening";

/** The film's shots, in story order. The opening flies over the city in golden light (the morning's, when the story is
 *  before the evening's), and the story itself starts a few minutes before the leaver sets out; when that is later in
 *  the day the clock jumps there between the two. */
export function filmPlan(story: FilmStory, city: string, { golden, transit = true, now }: PlanOptions): FilmShot[] {
  const { leaver, waiting, staying, meet, home, family } = story, said = messages(story, city), there = list(waiting.map(w => w.first));
  const start = story.depart - LEAD, gold = golden - GOLDEN_LEAD, part = dayPart(start);
  const ahead = (minute: number): number => now === undefined ? minute : ((minute - now) % 1440 + 1440) % 1440;
  const open = ahead(gold) <= ahead(start - 2) ? Math.min(gold, start - 2) : start - 2;
  const shots: (FilmShot | false)[] = [
    { id: "opening", kind: "aerial", subject: { type: "city" }, min: 9, max: 10, enter: "cut", title: city,
      caption: "The " + dayPart(open) + " sun is low over " + city + ".", at: { minute: open, label: city } },
    { id: "home-descent", kind: "descent", subject: { type: "place", id: home.id }, min: 7, max: 8, enter: "fly", title: "The " + family + " family",
      caption: "The " + family + " family lives in " + (home.district ?? city) + "." },
    { id: "home", kind: "window", subject: { type: "place", id: home.id, person: leaver.id }, min: 6, max: STORY_CAP, until: "leaves", enter: "cut",
      at: { minute: start, label: start - open > 30 ? "Later that " + part : city }, title: "At home", caption: leaver.first + " is at home" + (staying.length ? " with " + list(staying.map(s => s.first)) : "") + ", about to go out." },
    { id: "leave", kind: "street", subject: { type: "person", id: leaver.id }, min: 8, max: 10, enter: "cut", title: leaver.first + " sets out",
      caption: leaver.first + " heads for " + meet.name + ".", message: said.leave },
    // On the way straight after setting out: a short walk can end before a later shot, and this shot must show it.
    { id: "walk", kind: "shoulder", subject: { type: "person", id: leaver.id }, min: 8, max: 10, enter: "cut", title: "On the way",
      caption: leaver.first + " is on the way to " + meet.name + "." },
    { id: "waiting", kind: "window", subject: { type: "place", id: meet.id, person: waiting[0]?.id }, min: 8, max: 10, enter: "cut", title: meet.name,
      caption: there + (waiting.length > 1 ? " are" : " is") + " at " + meet.name + " already.", message: said.reply },
    transit && { id: "beat", kind: "aerial", subject: { type: "transit", near: meet.id }, min: 4, max: BEAT_CAP, enter: "cut", title: city,
      caption: "Trams keep the city moving." },
    { id: "arrive", kind: "descent", subject: { type: "place", id: meet.id, person: leaver.id }, min: 6, max: STORY_CAP, until: "arrives", enter: "fly",
      title: meet.name, caption: leaver.first + " reaches " + meet.name + ".", message: said.home },
    { id: "together", kind: "window", subject: { type: "place", id: meet.id, person: leaver.id }, min: 10, max: 12, enter: "fly", title: "Together",
      caption: list([leaver.first, ...waiting.map(w => w.first)]) + " are together at " + meet.name + ".", message: said.here },
    { id: "finale", kind: "rise", subject: { type: "city" }, min: 9, max: 10, enter: "fly", title: city,
      caption: part === "evening" ? "Evening settles over " + city + "." : "The " + part + " goes on over " + city + "." },
  ];
  return shots.filter((s): s is FilmShot => !!s);
}

/** The clock's pace (times real time) that brings a story moment `minutes` of the day away in `seconds` of film, kept
 *  between a slow walk the eye can follow and a fast run through a wait. */
export function filmPace(minutes: number, seconds: number, slow = 3, fast = 90): number {
  if (!(minutes > 0)) return slow;
  return Math.max(slow, Math.min(fast, (minutes * 60) / Math.max(1, seconds)));
}
