// The shapes of a personal choice. Types only, so that every part can read them without a circle.
import type { InUse, Verb } from "./society-world-types.ts";

export type Drive = "hunger" | "tiredness" | "company" | "duty" | "curiosity" | "comfort";
export type Needs = Record<Drive, number>;
export type SpeechAct = "greet" | "answer" | "ask" | "tell" | "decline" | "offer" | "part";
export type Topic = "hello" | "wellbeing" | "food" | "time" | "request" | "thanks" | "leaving" | "payment" | "work" | "stock";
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
  morning?: boolean;
  eager?: boolean;
}
export interface SessionLength {
  action: string;
  durationSec: number;
  elapsedSec: number;
}
export interface Nearby {
  jobs: readonly { thing:string; action:string; item:string; have:number; seconds:number }[];
  aisles: readonly string[];
  guests: readonly { at:string }[];
  servings: readonly { kind:string; item:string; portions:number }[];
  seats: readonly { thing:string; free:number; takenBy?: readonly string[] }[];
}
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
  nearby?: Nearby; // visible equipment, shelf gaps, people and food, plus known aisle signs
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
