// The shapes of a personal choice. Types only, so that every part can read them without a circle.
import type { InUse, Verb } from "./society-world-types.ts";

export type Drive = "hunger" | "tiredness" | "company" | "duty" | "curiosity" | "comfort";
export type Needs = Record<Drive, number>;
export type SpeechAct = "greet" | "answer" | "ask" | "tell" | "decline" | "offer" | "part";
export type Topic = "washroom" | "hello" | "wellbeing" | "food" | "time" | "request" | "thanks" | "leaving" | "payment" | "work" | "stock" | "till" | "visit";
export type Subject = "drawing" | "playful" | "reading" | "cooking" | "follow" | "plans" | "thanksAgain" | "concern";
export interface SubjectEvidence {
  kind: Subject;
  key: string;
  source: string;
  item?: string;
}
export type Manner = "young" | "direct" | "warm" | "casual";
export type Relation = "parent" | "child" | "partner" | "friend" | "familiar" | "unfamiliar";
export type ReasonToTell = "draw" | "cut" | "missing" | "drawing" | "cutting" | "seenKitchen" | "requested"
  | "received" | "made" | "scheduled" | "tired" | "busy";
export interface Expression {
  item?: string;
  reason?: ReasonToTell;
  evidence?: "offered" | "gave";
  manner?: Manner;
  relation?: Relation;
  recent?: readonly string[];
  subject?: SubjectEvidence;
  title?: "Mom" | "Dad";
  brief?: boolean;
  shared?: boolean;
  mealSource?: string;
  /** Personal talk: the licensed line and the kinds of own facts behind it. */
  talk?: { line: string; sources: readonly string[]; replyTo?: string; newSubject?: boolean };
  morning?: boolean;
  eager?: boolean;
}
export interface SessionLength {
  action: string;
  durationSec: number;
  elapsedSec: number;
  sips?: number;
  /** Work in this person's own words, done at a station that has no such action. */
  open?: true;
  /** Somebody who has to be here for it. */
  with?: string;
  /** Time of one's own: anything real may end it. */
  easy?: true;
}
/** How strongly one aim of this person's record pulls now. Ids only. The words stay in the private record. */
export interface LifePull { aim: string; want: number; time?: number; worry?: string; weight?: number; seconds?: number }
export interface LifeFacts {
  pulls: readonly LifePull[];
  /** Aims that the ordinary acts already serve, by the goal of those acts. */
  known: Readonly<Record<string, LifePull>>;
  avoid: readonly string[];
  seek: readonly string[];
  /** Goals of ordinary acts that this person does not want to do. */
  refuses?: readonly string[];
  /** Nothing is planned. The time belongs to the pastimes. */
  free?: true;
  done: readonly string[];
  now?: string;
  mind?: string;
}
export interface Nearby {
  jobs: readonly { thing:string; action:string; item:string; have:number; seconds:number }[];
  aisles: readonly string[];
  guests: readonly { at:string }[];
  servings: readonly { kind:string; item:string; portions:number }[];
  seats: readonly { thing:string; free:number; takenBy?: readonly string[] }[];
}
export interface ProjectReceipt { agent: string; result: string; digest: string }
/** Switches of the talk screen. The default needs no model and no server. */
export interface TalkConfig {
  sources: "needs" | "near" | "all";
  novelty: "last" | "told" | "changed" | "vector";
  fade: "none" | "turns" | "supply";
  link: "typed" | "vector";
  /** Things on each person's mind, per person id. The life record fills this; without it talk uses goals and the day only. */
  subjects?: Readonly<Record<string, readonly TalkSubject[]>>;
}
/** One worry or thought, in the person's own words ("my sister", never "her sister"). `form` says how the words fit a sentence:
 * a thing ("the rent") or a whole clause ("my father forgets his pills"). `hidden` is never said to `about`, or to anybody when nobody is named. */
export type TalkNear = "close" | "known" | "stranger";
/** Ready ways of saying one thing, by how near the listener is. */
export type TalkWays = Partial<Record<TalkNear, string[]>>;
export interface TalkSubject {
  id: string; kind: "worry" | "mind" | "aim"; form: "thing" | "clause"; words: string; about?: string; hidden?: boolean; weight?: 1 | 2 | 3;
  /** From a voice sheet: who knows it already, from whom it is hidden, and this person's own ways of saying it. */
  knows?: readonly string[]; notTo?: readonly string[] | "anybody"; ways?: { first?: TalkWays; later?: TalkWays };
}
export interface PersonalSettings {
  talk?: TalkConfig;
  goals?: "local";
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
  /** Every licensed wording of a personal talk line. */
  lines?: readonly string[];
}
export interface Option {
  /** Personal talk: the speaker's own reasons with their points. Such an option is scored by these alone. */
  talk?: readonly { fact: string; points: number }[];
  /** An act that follows from the person's own words. */
  because?: { fact: string; points: number };
  /** More reasons of this person's own, beside the need behind the act. */
  why?: readonly (readonly [fact: string, points: number])[];
  pauseTask?: string;
  session?: SessionLength;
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
  life?: LifePull;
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
export interface PersonalCall {
  source: string;
  speaker: string;
  from?: string;
  urgency: "name" | "unclear" | "help" | "urgent";
  warmth: number;
  progress: number;
  secondsLeft?: number;
  arrived?: boolean;
  item?: string;
}

/** My own order at a counter, and how far it is. */
export interface OrderFacts { item: string; price: number; fact: string; stage: "choose" | "said" | "paid" | "got" }
export interface PersonalFacts {
  skipped?: {listener:string;why:string}[];
  order?: OrderFacts; // own order at a counter
  errand?: {list:readonly {food:string;forName?:string}[];total?:number;paid?:boolean;unavailable?:string[];inspection?:string};
  leisure?: {free:number;finished:string[];bored:boolean;away?:string[];breakSec?:number;had?:Readonly<Record<string,number>>};
  care?: {history?:import("./personal-history.ts").PriorDay;wantsCup?:boolean;thirst:number;hygiene:number;bladder:number;hands:boolean;rest:number;sleepy:boolean;bedtime:number};
  meal?: {appetite:boolean;full:boolean;soon?:boolean;hour?:number;signal?:boolean;request?:{speaker:string;source:string;at:number};pack?:boolean;portions:number};
  life?: LifeFacts; // own record from before the start, own acts since then
  stove?: {visible?:"pan"|"mess";smell?:"faint"|"strong";at?:number}; // local stove or a smell that reached me
  kitchenCue?: {strength:"clear"|"muffled"; at:number; personal:boolean}; // my own hearing and desire for water
  call?: PersonalCall; // delivered words and own closeness to the recognized voice
  cup?: {left:number; last:number}; // own drink in reach, last sip remembered
  competingWith?: string; // activity I could pause to eat
  sharedMeal?: {source:string; speaker:string; at:number}; // recent clear words from a familiar person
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
  nearby?: Nearby; // visible equipment, shelf gaps, people and food, plus known aisle signs
  /** Acts the world refused, left out of the options until this person learns something new about what stood in the way. */
  refused?: readonly { act: string; why: string; about?: readonly { object: string; place: string; state: string }[]; inUse?: Omit<InUse,"untilSec"> }[];
  rates?: Needs; // own habits and temperament
  projects?: readonly string[]; // own profile, goals and initial possessions
  /** What this person said aloud and has not done yet. */
  want?: { thing?: string; goal?: string; held?: boolean; since?: number; worth?: number; named?: string; waits?: boolean; leaving?: number } | undefined; // own words and own hands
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
