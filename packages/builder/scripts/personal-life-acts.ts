// From an aim to something a body can do. One general form for every kind of work: an act in plain words,
// a room, a station and a believable time.
import { bareAct, generic, giving, calling, kin, roomFor, saying, thinking } from "./personal-life-lexicon.ts";
import { lifeText } from "./personal-life-record.ts";
import type { Aim, Life, LifeProfile, Words, Zone } from "./personal-life-types.ts";
import { clock, sentences } from "./personal-life-words.ts";

export interface Step {
  aim: Aim;
  /** What others can see. Never the worry or the reason. */
  label: string;
  zone?: Zone;
  /** Needs this person beside them. */
  beside?: string;
  /** Needs somebody, no matter who. */
  receiver?: true;
  phone?: true;
  /** Only at a post away from home. */
  post?: true;
  seconds: number;
  rounds: number;
}

const inside = (w: Words, cut: Words | undefined) => !!cut && cut[0] === w[0] && cut[1] >= w[1] && cut[2] <= w[2];
/** The visible part of a clause: the act, its object and its person, without time and reason. */
function visible(p: LifeProfile, a: Aim, hide: (Words | undefined)[], name?: string): string {
  const from = a.act?.[1] ?? a.words[1];
  let text = "", at = from;
  const cuts = hide.filter((c): c is Words => inside(a.words, c) && c![1] > from).sort((x, y) => x[1] - y[1]);
  for (const c of cuts) { if (c[1] >= at) text += lifeText(p, ["goal", at, c[1]]) + " "; at = Math.max(at, c[2]); }
  text += lifeText(p, ["goal", at, a.words[2]]);
  text = text.replace(/\s+/g, " ").replace(/\b[Mm]y\b/g, "the").replace(/\b(?:somehow|again|maybe|also)\b ?/g, "")
    .replace(/[\s,;:\u2014–-]+$/u, "").replace(/(?:[\s,]+(?:and|so|but|then|to|for|the|a|at|in|on|by|with|or))+$/u, "").trim();
  if (name) text = text.replace(/\b(?:him|them)\b/, name).replace(/\bher\b(?=$| (?:with|to|for|about|up|in)\b)/, name);
  if (text.length > 64) text = text.slice(0, 64).replace(/\s+\S*$/, "");
  return text.charAt(0).toLowerCase() + text.slice(1);
}

/** The first form, kept for recordings of rule 20. Later it only drafts the words of an act for a saved record.
 * Undefined when no body could do it here: it stays on the mind and can be talked about. */
export function stepFor(p: LifeProfile, life: Life, a: Aim, draw: (key: string) => number): Step | undefined {
  const verb = a.act ? lifeText(p, a.act).toLowerCase().split(" ")[0]! : "";
  const low = sentences(lifeText(p, a.words)).flat().map(t => t.low), name = a.person?.id ? p.names?.[a.person.id]?.split(" ")[0] : undefined;
  // "Melt it": the thing of the aim before.
  const before = life.aims[life.aims.indexOf(a) - 1]?.thing, it = before && /^(?:it|them)$/.test(low[1] ?? "") ? lifeText(p, before).replace(/^[Mm]y\b/, "the").replace(/ (?:off|from|for|in|on|with|at)\b.*/, "") : undefined;
  const size = draw("length/" + a.id), base = { aim: a, rounds: draw("rounds/" + a.id) < .35 ? 2 : 1 };
  const thing = a.thing && lifeText(p, a.thing).toLowerCase(), away = a.place?.at === "other" || a.place?.at === "work" || a.place?.at === "shop";
  const zone = a.place?.zone ?? roomFor(low);
  const label = visible(p, a, [a.time?.words, a.worry, away ? a.place?.words : undefined], name).replace(/ (?:it|them)\b/, w => it ? " " + it : w);
  if (a.how === "work") {
    if (away || bareAct.has(verb) && !zone || !thing && !/ /.test(label)) return;
    const person = a.person && !a.person.id && generic.has(lifeText(p, a.person.words).toLowerCase().split(" ").at(-1)!);
    return { ...base, label, ...(zone && { zone }), ...((giving.has(verb) || person && a.person!.role === "with") && { receiver: true as const }), seconds: Math.round(110 + 290 * size) };
  }
  if (a.how === "see" && a.person) {
    const secret = a.hidden || thinking.has(verb) || saying.has(verb);
    if (a.person.id) {
      if (away && !calling.has(verb)) return;
      return { ...base, label: secret ? "keep " + name + " company" : label, beside: a.person.id, seconds: Math.round(70 + 170 * size) };
    }
    const who = lifeText(p, a.person.words).toLowerCase().split(" ");
    // "Dad" may be the person in the next room. Nobody phones somebody they live with.
    if (generic.has(who.at(-1)!) || who.length === 1 && kin.has(who[0]!)) return;
    return { ...base, label: "call " + lifeText(p, a.person.words).replace(/^[Mm]y /, "the "), phone: true, seconds: Math.round(80 + 200 * size) };
  }
  return;
}

/** When an aim is due, seen from this person's own clock. Undefined: not now. */
export function urgency(a: Aim, p: LifeProfile, minute: number): number | undefined {
  const t = a.time;
  if (!t) return 0;
  const words = lifeText(p, t.words).toLowerCase(), now = minute % 1440;
  if (t.minute !== undefined) {
    const left = t.minute - now;
    if (/^(?:from|until|till)/.test(words)) return 0;
    if (t.before) return left < -90 ? -2 : left < 0 ? .6 : Math.max(0, 1.8 - left / 80);
    return left > 4 ? undefined : left < -60 ? -1.5 : 1.8;
  }
  const ts = sentences(words).flat();
  if (clock(ts) === undefined && /\b(?:later|tonight|evening|dinner|supper|bedtime|night)\b/.test(words) && !/^(?:before|after|by)\b/.test(words) && now < 1050) return undefined;
  if (/^after\b.*\b(?:lunch|dinner|work|school)\b/.test(words) && now < 810) return undefined;
  if (/\b(?:mon|tues|wednes|thurs|fri|satur|sun)day\b|\btomorrow\b|\bweekend\b/.test(words)) return -.8;
  return t.before ? .8 : 0;
}
/** "Every hour" comes back. Other aims end when enough time went into them. */
export const again = (a: Aim, p: LifeProfile) => a.time?.daily && /\bhours?\b/.test(lifeText(p, a.time.words)) ? /half/.test(lifeText(p, a.time.words)) ? 1800 : 3600 : undefined;
