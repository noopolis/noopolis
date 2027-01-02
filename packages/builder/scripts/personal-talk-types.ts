// The typed things of one person's talk: own facts, the people in reach, a candidate line with its reasons.
import type { Family, Move, Parsed, Slots, Voice } from "./personal-talk-lines.ts";
import type { OwnClause } from "./personal-talk-near.ts";
import type { Manner, Relation, TalkSubject } from "./personal-types.ts";

export type TalkSource = "seen" | "heard" | "done" | "planned" | "needed" | "remembered" | "goal" | "mind";
export type FactKind = "made.drink" | "made.food" | "doing" | "done" | "plan" | "hungry" | "tired" | "thirsty" | "couldMake" | "ate" | "back";
export interface TalkFact {
  /** Changes when the fact changes, so a changed fact is news again. */
  id: string;
  kind: FactKind;
  source: TalkSource;
  at: number;
  proof: string;
  item?: string;
  place?: string;
  /** The first name of the person whose home the place is. */
  whose?: string;
  time?: string;
  action?: string;
  /** The typed activity of an action, when the product knows one. */
  activity?: string;
  dueSec?: number;
  progress?: number;
  level?: number;
}
/** My own replies to one line that one person may say to me. Three by my mood (willing, short, not_now), and those that a typed fact of mine picks:
 * yes and no to an offer or a proposal; to a request for a thing: gives, using, place (I saw it in the {room}), none. */
export interface OwnReply { from: string; heard: string; willing?: string; short?: string; not_now?: string; yes?: string; no?: string; gives?: string; place?: string; none?: string; using?: string }
/** One person's written lines of the own voice sheet, ready to look up (rule "an answer answers"). */
export interface Written {
  replies: (from: string, heard: string) => OwnReply | undefined;
  /** My written next line after their reply to my own line, and which of their replies it was. `line` null: nothing more. Undefined: this reply was not written for that line of mine. */
  next: (to: string, own: string, reply: string) => { line: string | null; way: string } | undefined;
  /** May this subject line open a talk with this person now? */
  opens: (line: string, to: TalkOther) => boolean;
  /** My written openings for one move to one person, with the thing put in. */
  chain: (to: string, move: string, thing?: string) => string[];
  /** The move of a line of the general table, when it has one: `key` names the act that is asked about or finished. */
  moveOf: (id: string, key: string) => string | undefined;
}
/** One thing of mine that is fit for a listener's ears, and how I may say it. `why`: the own reasons of this line, when they are not "something to say". */
export interface Fit { kind: TalkSubject["kind"]; family: string; slots: Slots; key: string; points: number; lines?: string[]; why?: [string, number][] }
export interface TalkSelf {
  /** An answer answers: a reply fits the kind of the heard line, a written reply comes first, an opening needs a cause, and no sentence holds the name of a task. */
  fits?: boolean;
  written?: Written | undefined;
  /** My sheet holds written chains for the moves: then only a written line opens a talk or answers an opening. A move without a chain stays silent. */
  strict?: boolean;
  /** More to say: each act that I see or finish is an occasion of its own, not one kind of thing a day. */
  occasions?: boolean;
  /** More to say: my words for a quiet moment with this person. `since`: seconds since a word went between us. `unworn`: which of my lines I did not say today. */
  quiet?: (o: TalkOther, since: number, unworn: (lines: readonly string[]) => string[]) => Fit[];
  /** Talk in light acts: my act leaves my head free, so my attention is not on work. I stay where I am. */
  light?: boolean;
  /** Worries, aims and thoughts from the life record or from the voice sheet, when there is one. */
  subjects?: readonly TalkSubject[];
  /** I remember the whole day: what I said and asked, and to whom. A thing comes back only when it changed, and a worn line gives way to silence. */
  day?: boolean;
  /** Spoken forms: a child words things as a child, a plan names "the shop" and an hour to the quarter, and a question must fit what was said. */
  spoken?: boolean;
  /** Say less: a memory or an aim is told only in a ready way of my voice sheet, never in its written form. */
  sheetOnly?: boolean;
  own?: Voice["own"];
  back?: Voice["back"];
  now: number;
  manner: Manner;
  /** A stable name for this speaker's own wording choices. */
  voice?: string;
  playful: boolean;
  sociability: number;
  openness: number;
  company: number;
  hunger: number;
  tiredness: number;
  thirst: number;
  habit?: string;
  busy: boolean;
  facts: readonly TalkFact[];
  clauses: readonly OwnClause[];
  /** This person's own leaning toward one kind of line, from the seed. Between -1 and 1. */
  taste?: (line: string) => number;
  /** Typed activity of each goal part, from the product's list of known activities. */
  kinds?: readonly (string | undefined)[];
}
export interface TalkOther {
  id: string;
  name: string;
  relation: Relation;
  warmth: number;
  seen?: { action: string; taskId: string; activity?: string };
  returned?: boolean;
}
export interface HeardTalk { line: string; text: string; from: string; at: number }
export interface TalkReason { fact: string; points: number }
export interface Candidate {
  listener: string;
  family: string;
  move: Move;
  subject: string;
  slots: Slots;
  lines: string[];
  /** Distinguishes this choice from the others on the menu. */
  key: string;
  /** The fact behind the line. One fact is news to one listener once, in whatever form. */
  news?: string;
  sources: TalkSource[];
  reasons: TalkReason[];
  score: number;
  replyTo?: string;
  invites?: Family["invites"];
  bridge?: boolean;
  nod?: boolean;
}
export interface Remembered { parsed: Parsed; at: number; line: string }
export interface Commitment { goal: NonNullable<Family["invites"]>; with: string; at: number; item?: string; why: string }
