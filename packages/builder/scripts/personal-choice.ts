import type { Expression } from "./personal-expression.ts";
import type { InUse } from "./society-servings.ts";
import { sha256Hex } from "@noopolis/model";
import { hash } from "./society-bodies.ts";
import type { Verb } from "./society-verbs.ts";

export const PERSONAL_CHOICE_VERSION = "personal-v2";
export type Drive = "hunger" | "tiredness" | "company" | "duty" | "curiosity" | "comfort";
export type Needs = Record<Drive, number>;
export type SpeechAct = "greet" | "answer" | "ask" | "tell" | "decline" | "offer" | "part";
export type Topic = "hello" | "wellbeing" | "food" | "time" | "request" | "thanks" | "leaving" | "payment" | "work" | "stock";
export interface PersonalSettings {
  mode: "plain" | "words";
  expression?: "personal";
  weights?: number;
  temperature?: number;
  patience?: number;
  boredom?: number;
}
export interface Speech {
  act: SpeechAct;
  expression?: Expression;
  listener: string;
  topic: Topic;
  fact?: string;
  source?: string;
}
export interface Option {
  session?: import("./personal-pace.ts").SessionLength;
  verb: Verb;
  params: Record<string, string>;
  goal: string;
  drive: Drive;
  /** A final step, or a means such as entering the kitchen. */
  finish: boolean;
  speech?: Speech;
  basis?: "request" | "return" | "delivery" | "offer";
  target?: string;
  requiresSec?: number;
  motive?: string;
}
export interface Intention {
  goal: string;
  since: number;
  until: number;
  source: string;
}
export interface Persona {
  sociability: number;
  diligence: number;
  openness: number;
  tastes: Record<string, number>;
  habit: string;
}
export interface PersonalFacts {
  now: number; // own clock
  actor: string; // own identity
  role: string; // own profile
  room: string; // sight and own position
  needs: Needs; // body readings and own activity history
  persona: Persona; // own profile and remembered preferences
  busy: boolean; // own current physical task
  departing: boolean; // own schedule, route signs and clock
  waitingForReply: boolean; // memory of asking and elapsed time
  waitingReason?: string; // own activity, duty and memory
  options?: number; // count of locally available alternatives
  nearby?: import("./personal-surroundings.ts").Nearby; // visible equipment, shelf gaps, people and food, plus known aisle signs
  /** Acts the world refused, left out of the options until this person learns something new about the reason. */
  refused?: readonly { act: string; why: string; inUse?: Omit<InUse,"untilSec"> }[]; // remembered refusal and what was visible then
  rates?: Needs; // own habits and temperament
  projects?: readonly string[]; // own profile, goals and initial possessions
  missingTool?: string; // own project compared to items held or within reach
  searched?: readonly string[]; // memory of rooms personally checked
  inEarshot: readonly { id: string; warmth: number; greeted: boolean; familiar: boolean }[]; // visible and audible contacts, own relationships and past encounters
  intention?: Intention; // memory of a step taken and its purpose
  due?: { goal: string; seconds: number }; // own calendar and elapsed time
  cue?: { delay?: number; source: string; speaker: string; topic: Topic; request?: string }; // words personally heard clearly and completely
  recent: readonly { key: string; goal: string; at: number; ok: boolean }[]; // own actions and results
  legal: readonly Option[]; // local menu, visible offers, personal plans, public routes and room layout
}
export interface Reason { fact: string; points: number; share: number }
export interface Ranked { option: Option; score: number; reasons: Reason[] }
export const actKey = (o: Option) => [o.verb, ...Object.keys(o.params).sort().map(k => o.params[k]), o.speech?.act, o.speech?.topic, o.speech?.fact].join("/");
const bounded = (x: number) => Math.min(1, Math.max(0, x));

/** Recovery is continuous, independent of how often the person wakes. */
export function advanceNeeds(n: Needs, seconds: number, active?: Drive, rates?: Needs): Needs {
  const next = { ...n };
  const periods: Needs = { hunger: 10800, tiredness: 43200, company: 1700, duty: 3200, curiosity: 900, comfort: 2100 };
  for (const k of Object.keys(periods) as Drive[]) {
    const t = Math.max(0, seconds) * (rates?.[k] ?? 1);
    next[k] = bounded(k === active ? n[k] * Math.exp(-t / 100) : 1 - (1 - n[k]) * Math.exp(-t / periods[k]));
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
  const p = f.persona, age = f.now, s = o.speech;
  const repeats = f.recent.filter(a => a.ok && a.key === actKey(o));
  const recent = repeats.at(-1);
  const same = f.recent.filter(a => a.goal === o.goal && a.ok && age - a.at < 360);
  const intent = f.intention && f.intention.until > age ? f.intention : undefined;
  const due = f.due, imminent = due && due.seconds <= 0;
  const wait = o.verb === "wait";
  if (wait) {
    add(f.busy ? "finish current work" : f.waitingForReply ? "listen for reply" : f.waitingReason ?? "rest",
      f.busy ? settings.expression ? 3.8 + 1.8 * p.diligence : 9 : f.waitingForReply ? 8 : 1.65 - Math.min(1.6, repeats.length * .8));
  }
  else {
    add(o.drive, 3.8 * f.needs[o.drive]);
    add("preference", (p.tastes[o.goal] ?? 0) * (settings.weights ?? 1));
    if (o.motive) add(o.motive, 2.4 + p.diligence);
    if (o.goal === "tools" && f.missingTool) add("missing " + f.missingTool, 2);
    if (o.goal === p.habit && !same.length) add("habit", 1.65);
    if (intent?.goal === o.goal && !s) add("intention", 4 + p.diligence);
    if (o.finish && !s) add("within reach", .55);
    if (o.verb === "go" && !o.finish && !intent && o.goal !== p.habit) add("effort", -.55);
    if (due && o.goal === due.goal && !s) add("time to leave", imminent || f.departing ? 14 : due.seconds <= 90 ? 5 : -8);
    if (due && o.requiresSec && due.seconds < o.requiresSec) add("not enough time", -6);
    if (o.basis && !s?.expression) add(o.basis, o.basis === "request" ? 11 : 6);
    if (o.verb === "hand" && !o.basis) add("no reason to give", -30);
    if (recent && age - recent.at < 420) add("recent repetition", -(settings.boredom ?? 4) * Math.max(.4, 1 - (age - recent.at) / 480) * repeats.length);
    if (same.length && !intent && !s && !o.motive) add("already done", -2.6);
  }
  if (o.params.action === "nod" && o.target) {
    add("visible acknowledgement", (o.goal === "thanks" ? 7 : 12) + (f.busy ? 3 : 0) + (1 - p.sociability) * 2);
  }
  if (f.nearby && o.goal.startsWith("work/")) add("supplies needed here", 3);
  if (f.nearby && o.params.action === "eat" && o.motive?.startsWith("prepared ")) add("appetite for the prepared meal", 10 * (f.needs.hunger - .25));
  if (o.verb === "hand" && o.basis === "request" && o.target === f.cue?.speaker && o.target) {
    add("give what was just requested", 8);
  }
  if (s) {
    const person = f.inEarshot.find(x => x.id === s.listener);
    if (!person) add("out of reach", -40);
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
export function personalChoice(f: PersonalFacts, seed: number, settings: PersonalSettings) {
  const ranked = f.legal.map(o => score(f, o, settings)).sort((a, b) => b.score - a.score
    || hash(seed + actKey(a.option)) - hash(seed + actKey(b.option)));
  const first = ranked[0];
  if (!first) throw Error("Personal choice needs a legal action");
  const temperature = settings.temperature ?? 0;
  if (!Number.isFinite(temperature) || temperature < 0 || temperature > 1) throw Error("Invalid personal temperature");
  let chosen = first;
  if (temperature > 0) {
    const weights = ranked.map(r => Math.exp((r.score - first.score) / temperature));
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
