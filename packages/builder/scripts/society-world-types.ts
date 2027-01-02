// The records the world layer of a mind run keeps per agent (society-world.ts): what it heard and said, what it holds
// out and leaves, what it is making, and where it stands.
import type { ActionSetup, Clothes, Heard, Item } from "@noopolis/model";

export type WorldEntry = { minute: number; time: string; tick: number; kind: string; agent?: string } & Record<string, unknown>;

/** What a held item can do, by its bundles (a phone banks while Banking is installed). */
export interface HeldThing { label: string; item: Item; actions: ActionSetup[] }

/** A line one agent heard, kept until it reads. */
export interface HeardLine extends Heard { originRoom?: string; toward?: { id: string; name: string }; roomRemark?: boolean; startedSec?: number; untilSec?: number; line: string; minute: number; place: string; spot?: string; called: boolean; read: boolean }
/** A line an agent said aloud. */
export interface SaidLine { addressed?: string; untilSec?: number; line: string; minute: number; place: string; text: string }
export interface Offer { transferId?: string; from: string; to: string; item: Item; minute: number; place: string; spot?: string | undefined }
/** A `pile` is counted supplies: a hand takes as many as it asks for. */
export interface Left { pile?: boolean; openingItem?: string; transferId?: string; place: string; spot?: string | undefined; item: Item }
export interface Making { agent: string; place: string; spot?: string | undefined; item: Item; ready: number; action: string }

export interface AgentState {
  spot?: string | undefined;
  since?: string | undefined;
  outside: boolean;
  sitting: boolean;
  items: Item[];
  finished?: Map<string,number>;
  openCup?: import("./society-cup.ts").OpenCup;
  /** Ids of what they started with. It has its place in their pockets or their own bag. */
  own?: ReadonlySet<string>;
  /** What it wears, while the Clothing package is installed. */
  clothes: Clothes;
  heard: HeardLine[];
  /** The lines it said aloud itself, kept so its talk and history hold both sides. */
  said: SaidLine[];
  /** What happened to its money since it last woke ("Brewed paid your wage of 60."), for its next wake. */
  notes: string[];
  witnessedNods?: { from:string; toName:string; at:number }[];
  /** Gestures made toward this person that they saw. */
  gestures?: GestureSeen[];
  tillNotices?: { payment: string; notice: string }[];
  seenSigns: Set<string>;
  /** Stops the person already visited before the first displayed second. */
  reached?: [number,string][];
  waitingFor?: string | undefined;
  clockWait?: { time: string; signaled: boolean } & (
    { minute: number } | { seconds: number; dueSec: number; requested: string }
  );
  place?: string | undefined;
  /** One particular visit. Leaving and returning to the same stop starts a new visit. */
  stopSeen?: { vehicle: string; line: string; stop: string };
  stopWait?: { vehicle: string; line: string; name: string };
  /** The minute it chose a line, until the frames show it on it. */
  boarding?: number | undefined;
}

export const VERBS = ["read", "say", "go", "leave", "wait", "use", "hand", "take"] as const;
export type Verb = (typeof VERBS)[number];
/** Lines for the run log: "withdraws 20 at the cash machine". */
export type Acted = (agent: string, text: string) => void;
export const GESTURES = ["nod"] as const;
export type Gesture = (typeof GESTURES)[number];
/** What one person saw somebody do toward them. */
export interface GestureSeen { from: string; action: Gesture; at: number }
/** Who uses a thing that serves one person at a time, as somebody in the room sees it. */
export interface InUse { thing: string; by: string; taskId: string; untilSec: number }
