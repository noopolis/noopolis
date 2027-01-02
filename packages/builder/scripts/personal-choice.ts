import { personalExp } from "./personal-decay.ts";
import { errandScore } from "./personal-errands.ts";
import { careScore } from "./personal-care.ts";
import { mealScore } from "./personal-meals.ts";
import { lifeScore, nearScore } from "./personal-life.ts";
import { stoveScore } from "./personal-pan.ts";
import { wantScore } from "./personal-wants.ts";
import { kettleScore } from "./personal-kitchen.ts";
import { callScore } from "./personal-calls.ts";
import type { Drive, Needs, Option, PersonalFacts, PersonalSettings, Ranked, Reason } from "./personal-types.ts";
import { CURRENT_RULES } from "./society-rules.ts";
import { sha256Hex } from "@noopolis/model";
import { hash } from "./society-bodies.ts";
export type * from "./personal-types.ts";

export const PERSONAL_CHOICE_VERSION = "personal-v" + CURRENT_RULES;
export const actKey = (o: Option) => [o.verb, ...Object.keys(o.params).sort().map(k => o.params[k]), o.speech?.act, o.speech?.topic, o.speech?.fact].join("/");
const bounded = (x: number) => Math.min(1, Math.max(0, x));

/** Recovery is continuous, independent of how often the person wakes. */
export function advanceNeeds(n: Needs, seconds: number, active?: Drive, rates?: Needs, exact = true): Needs {
  const next = { ...n };
  const periods: Needs = { hunger: 10800, tiredness: 43200, company: 1700, duty: 3200, curiosity: 900, comfort: 2100 };
  for (const k of Object.keys(periods) as Drive[]) {
    const t = Math.max(0, seconds) * (rates?.[k] ?? 1);
    next[k] = bounded(k === active ? n[k] * personalExp(-t / 100, exact) : 1 - (1 - n[k]) * personalExp(-t / periods[k], exact));
  }
  return next;
}

function score(f: PersonalFacts, o: Option, settings: PersonalSettings): Ranked {
  const reasons: Reason[] = [];
  let total = 0, magnitude = 0;
  function add(fact: string, value: number) {
    const points = Math.round(value * 1000) / 1000;
    if (!points) return;
    total += points;
    magnitude += Math.abs(points);
    reasons.push({ fact, points, share: 0 });
  }
  if (o.talk) {
    // Personal talk brings its own reasons from the speaker's facts. Only the private life adds whom I seek and whom I avoid.
    for (const r of o.talk) add(r.fact, r.points);
    nearScore(f, o, add);
    for (const r of reasons) r.share = Math.abs(r.points) / magnitude;
    return { option: o, score: Math.round(total * 1000) / 1000, reasons };
  }
  const p = f.persona, age = f.now, s = o.speech;
  const repeats = f.recent.filter(a => a.ok && a.key === actKey(o));
  const recent = repeats.at(-1);
  const same = f.recent.filter(a => a.goal === o.goal && a.ok && age - a.at < 360);
  const intent = f.intention && f.intention.until > age ? f.intention : undefined;
  const due = f.due, imminent = due && due.seconds <= 0;
  const wait = o.verb === "wait";
  const responding = lifeScore(f,o,add) || callScore(f,o,add) || kettleScore(f,o,add) || stoveScore(f,o,add);
  if (wait) {
    if (o.params.for==="a quiet moment") add("time to myself",1.25);
    add(f.busy ? "finish current work" : f.waitingForReply ? "listen for reply" : f.waitingReason ?? "rest",
      f.busy ? settings.expression ? 3.8 + 1.8 * p.diligence : 9 : f.waitingForReply ? 8 : 1.65 - Math.min(1.6, repeats.length * .8));
    for (const [fact, points] of o.why ?? []) add(fact, points);
  }
  else if (!responding) {
    add(o.drive, 3.8 * f.needs[o.drive]);
    add("preference", (p.tastes[o.goal] ?? 0) * (settings.weights ?? 1));
    if (o.motive) add(o.motive, 2.4 + p.diligence);
    if (o.because) add(o.because.fact, o.because.points);
    for (const [fact, points] of o.why ?? []) add(fact, points);
    const had = f.leisure?.had?.[o.goal];
    if (had && !o.motive?.startsWith("resume my ")) add("had enough of it", -(o.motive ? 8 : 5) * had);
    if (f.leisure?.away?.includes(o.goal) && !intent) add("between work sessions",-4);
    if (o.goal === "tools" && f.missingTool) add("missing " + f.missingTool, 2);
    if (o.goal === p.habit && !same.length) add("habit", 1.65);
    if (intent?.goal === o.goal && !s) add("intention", 4 + p.diligence);
    if (o.finish && !s) add("within reach", .55);
    if (o.verb === "go" && !o.finish && !intent && o.goal !== p.habit) add("effort", -.55);
    if (due && o.goal === due.goal && !s) add("time to leave", imminent || f.departing ? 14 : due.seconds <= 90 ? 5 : -8);
    if (due && o.requiresSec && due.seconds < o.requiresSec) add("not enough time", -6);
    if (o.basis && !s?.expression) add(o.basis, o.basis === "request" ? 11 : 6);
    if (o.verb === "hand" && !o.basis) add("no reason to give", -30);
    if (o.goal === "eat" && f.competingWith) add("pause " + f.competingWith + " to eat", 5 * f.needs.hunger);
    if (o.goal === "sip" && f.cup) add("time since last sip",Math.min(5,(age-f.cup.last)/15));
    else if (o.motive?.startsWith("resume my ")) add("unfinished work here", 2);
    else if (recent && age - recent.at < 420) add("recent repetition", -(settings.boredom ?? 4) * Math.max(.4, 1 - (age - recent.at) / 480) * repeats.length);
    if (same.length && !intent && !s && !o.motive) add("already done", -2.6);
  }
  mealScore(f,o,add);
  careScore(f,o,add);
  if (o.goal==="return from break") add("back to my station",6);
  errandScore(f,o,add);
  wantScore(f,o,add);
  if (o.params.action === "nod" && o.target) {
    add("visible acknowledgement", (o.goal === "thanks" ? 7 : 12) + (f.busy ? 3 : 0) + (1 - p.sociability) * 2);
  }
  if (f.nearby && o.goal.startsWith("work/")) add("supplies needed here", 3);
  if (f.nearby && o.params.action === "eat" && o.motive?.startsWith("prepared ")) add("appetite for the prepared meal", 10 * (f.needs.hunger - .25));
  if (o.verb === "hand" && o.basis === "request" && o.target === (f.cue?.speaker ?? f.call?.speaker) && o.target) {
    add("give what was just requested", 8);
  }
  if (f.sharedMeal && !f.departing && f.needs.hunger>.3) {
    if (o.goal==="meal" || o.goal==="eat") add("hungry together",4+2*f.needs.hunger);
    if (s?.expression?.mealSource===f.sharedMeal.source) add("ask what they feel like eating",5);
  }
  if (s && !responding) {
    const person = f.inEarshot.find(x => x.id === s.listener);
    if (!person) add(o.params.volume==="shout" ? "call across rooms" : "out of reach", o.params.volume==="shout" ? -1 : -40);
    else {
      if (s.expression?.subject) {
        add("shared experience", 1.8);
        if (s.act === "ask" && f.busy) add("attention on my work", -1.5);
      }
      if (s.expression?.reason === "received") add("thank the giver", 7);
      add("relationship", person.warmth * 1.4);
      add("sociability", p.sociability * 1.5);
      if (s.source && s.source === f.cue?.source && s.listener === f.cue.speaker) add("addressed", 12);
      else {
        if (person.greeted && s.act === "greet") add("already greeted", -20);
        if (s.act === "part" && !f.departing) add("no departure", -20);
        if (s.act === "part" && f.departing) add("say goodbye", 15);
        if (s.act === "ask" && f.waitingForReply) add("already asked", -20);
        if (s.act === "tell" && s.fact) add("news", 1.9);
        if (s.act === "ask") add("curiosity", p.openness);
        if (s.topic === "request" && s.fact && f.missingTool === s.fact) add("need for my work", 4.5);
        if (s.act === "offer" && !o.basis) add("unmotivated", -20);
      }
    }
  }
  for (const r of reasons) r.share = Math.abs(r.points) / magnitude;
  return { option: o, score: Math.round(total * 1000) / 1000, reasons };
}

/** One bounded observation, no clock, transport, world or mutable random source. */
export function personalChoice(f: PersonalFacts, seed: number, settings: PersonalSettings, exact = true) {
  const ranked = f.legal.map(o => score(f, o, settings)).sort((a, b) => b.score - a.score
    || hash(seed + actKey(a.option)) - hash(seed + actKey(b.option)));
  const first = ranked[0];
  if (!first) throw Error("Personal choice needs a legal action");
  const temperature = settings.temperature ?? 0;
  if (!Number.isFinite(temperature) || temperature < 0 || temperature > 1) throw Error("Invalid personal temperature");
  let chosen = first;
  if (temperature > 0) {
    const weights = ranked.map(r => personalExp((r.score - first.score) / temperature, exact));
    let ticket = (hash("draw/" + seed) / 2 ** 32) * weights.reduce((sum, w) => sum + w, 0);
    for (const [i, r] of ranked.entries()) {
      ticket -= weights[i] ?? 0;
      if (ticket < 0) { chosen = r; break; }
    }
  }
  return { version: PERSONAL_CHOICE_VERSION, seed, ranked, chosen };
}

export function legalDigest(legal: readonly Option[]) {
  return sha256Hex(JSON.stringify(legal)).slice(0, 16);
}
