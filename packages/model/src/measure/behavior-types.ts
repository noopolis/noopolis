import type { BedRise } from "./bed-rises.ts";
import type { TripRow } from "./trip-results.ts";
import type { CounterNotice } from "../bundles/counter-notice.ts";
import type { MeasureCouncilSummary, MeasureWorldEvent } from "./measure-types.ts";

export type HandlingMoment = { seq: number; t: number; clock: string; agent: string };
type HandlingKind = "take" | "hand" | "leave-item" | "pick" | "return-item" | "balance" | "transfer";

export type HandlingStep = HandlingMoment & {
  kind: HandlingKind; tick: number; session: number; wake: number | null;
  round: number | null; command: number; item: string;
};

export interface WalkingPair {
  agent: string; peer: string;
  /** Event numbers of the two submitted requests, in actor order. */
  first: number; next: number;
  firstTick: number; lastTick: number; firstOutsideTick: number | null;
  overlap: number; measured: number; outside: number;
  minM: number | null; maxM: number | null; longestOutsideFrames: number;
}

export interface BodySpan {
  zone?: string;
  agent: string;
  place: string;
  room: string;
  activity: string;
  advancing?: boolean;
  progressObserved?: boolean;
  stationary?: boolean;
  navigation?: string;
  sleeping: boolean;
  taskId: string;
  /** Half-open tick interval. A frame missing from the recording always breaks a span. */
  begin: number;
  end: number;
}

export interface PassingDistance {
  line: string; speaker: string; listener: string; since: number;
  horizontal: number; vertical: number; metres: number;
}

export interface BodyRecord {
  passingDistances?: PassingDistance[];
  walkingPairs?: WalkingPair[];
  frames: number;
  spans: BodySpan[];
}

export interface TaskEvent {
  /** Original tick, before the observer normalizes a restarted clock. */
  recordedTick?: number;
  action?: string;
  prop?: string;
  ingredient?: string;
  toolId?: string;
  materialId?: string;
  zone?: string;
  timing?: "choice" | "remaining" | "default";
  resumedFrom?: string;
  expectsUnpack?: boolean;
  agent: string;
  place: string;
  room: string;
  clock: string;
  t: number;
  seq: number;
  taskId: string;
  label: string;
  kind: "start" | "completed" | "interrupted";
  durationSec?: number;
  reason?: string;
}

export interface BehaviorTraceInput {
  body?: BodyRecord;
  durationSec?: number;
  worldEvents: string | Iterable<MeasureWorldEvent | string>;
  councils?: string | Iterable<MeasureCouncilSummary | string>;
  simSecondsPerTick?: number;
}

export interface StateEvent {
  t: number; seq?: number; clock: string; agent: string;
  kind: "dwell" | "arrive" | "spot" | "go" | "encounter" | "wake-up" | "sleep";
  place: string; room: string; spot: string; activity: string; dwellSec: number;
  withAgent?: string; where?: string; relation?: string; reason?: string;
  /** Declared time to cross into this spot. */
  travelSec?: number;
  aisleTo?: string;
  aisleSec?: number;
  recordedTick?: number;
  /** Where a `go` set out from, when known. */
  from?: string;
  /** Where or how the run found the agent, not something they did. */
  initial?: boolean;
  sight?: { id: string; by: string[]; note: string };
}

export type WakeTiming = { source: "signal"; lateSec: number } |
  { source: "initial" | "routine" | "waiting" | "visitor" | "checkout" | "pause" | "handling"; delaySec: number; lateSec: number };

export interface SenseEvent {
  timing?: WakeTiming;
  promptRecorded?: boolean;
  waitClock?: string;
  waitTomorrow?: boolean;
  tillNotices?: string[];
  heardLines?: string[];
  visibleTasks?: string[];
  speakingLines?: string[];
  heardApplause?: string;
  sightIds?: string[];
  beat?: number;
  t: number; seq?: number; clock: string; agent: string; place: string; room: string;
  seenPeopleCount: number; sameRoomAwake: number; sleepersPresent: number;
  seenThingsCount: number; hasRecall: boolean; recalledText: string; hasHeard: boolean; text: string;
}

export interface ActionEvent {
  /** Same tick, actor, arguments and refusal. Null is checked with no match. */
  priorRefusal?: number | null;
  /** Earlier accepted move in this decision and tick. Null means checked, with no match. */
  priorMove?: number | null;
  /** A companion request may result in waiting at the door instead of moving. */
  requestedVerb?: "go";
  withdrawnOffer?: string;
  sight?: NonNullable<StateEvent["sight"]>;
  reservation?: { note: string; forAgent: string };
  reserved?: boolean;
  checkout?: { counter?: CounterNotice; marks?: boolean; id: string; method: string; party: string; structured: boolean; priced: boolean };
  /** Recorded position before a pickup. The source of the object may be elsewhere. */
  pickupPosition?: string;
  requestedAction?: string;
  transfer?: { party: string; device: string };
  read?: { from: string; status: string; id?: string };
  outcomeSource?: "explicit" | "inferred";
  t: number; seq?: number; clock: string; agent: string; verb: string; place: string; room: string; spot: string;
  ok: boolean; result: string; item: string; section: string; to: string; amount: number;
  inspectedBeforePick: boolean;
  /** What a `wait` is for, in the agent's words. */
  reason?: string;
}

export interface MindEvent {
  portion?: { taskId: string; item: string; remaining: number | null; count?: number };
  /** A physical attempt failed before a simultaneous say. Counts decisions, not retries or corrections. */
  reconsidered?: boolean;
  addition?: { staple: string; count: number; taskId: string; sourceLabel: string; remaining?: number | null };
  withdrawal?: { staple: string; sourceLabel: string; taskId: string; removed: number; remaining: number | null; forAgent?: string };
  beat?: number;
  outcome?: string;
  stance?: string;
  t: number; seq?: number; clock: string; agent: string;
  kind:
    | "council"
    | "decision"
    | "recall"
    | "dream"
    | "deliberation"
    | "surprise"
    | "belief_update"
    | "plan_update"
    | "interoception"
    | "pantry";
  place: string; winner: string; pushesCount: number; text: string;
  surpriseScore?: number;
  mode?: string;
  /** From an explicit deliberation gate result. Absence means unknown. */
  reflection?: "skipped" | "completed" | "fallback";
}

export interface InputWording {
  words: number;
  peak: number;
  system: number;
  conversation: number;
  full: number;
}

export interface SpeechEvent {
  declaredMinute?: number;
  recordedTick?: number;
  inputWording?: InputWording;
  zone?: string;
  messageId?: string;
  composed?: boolean;
  line?: string;
  to?: string;
  hearingUnknown?: boolean;
  receipts?: Record<string, { toward?: string; towardName?: string; words?: string; as?: string; invalid?: boolean; masked?: boolean; interruptedAfterSec?: number; receivedSeq?: number; receivedAfterSec?: number }>;
  heardBy?: Record<string, string>;
  called?: string[];
  endSec?: number;
  estimatedSpeechSec?: number;
  t: number; seq?: number; clock: string; agent: string; kind: "say" | "phone" | "post";
  place: string; room: string; spot: string; volume: string; text: string; words: number;
  /** Legacy name for a normal-volume line with no word-level listener. Someone might hear a voice or be present. */
  isSolo: boolean;
  sameRoomAwake: number; sleepersPresent: number; heardClear: number; heardPartial: number; heardGist: number;
  replyLagSec: number; sinceFirstWakeSec: number;
  isConflict: boolean; isRobotic: boolean; isSeedDump: boolean; hasThoughtLeak: boolean;
}

export interface GoodsChange {
  forAgent?: string;
  unitPrice?: number;
  reserved?: boolean;
  taskId?: string;
  tracksStock?: boolean;
  t: number; seq: number; clock: string; agent: string; place: string;
  kind: "purchased" | "unpacked"; source: "ledger" | "printed"; item: string; note: string; count: number;
}

export interface PortableItem {
  id: string; item: string; owner: string; place: string; spot: string;
}

export interface TransferEvent {
  pantryTask?: string;
  forAgent?: string;
  itemId?: string;
  count?: number; openingItem?: string;
  kind: "hand" | "take" | "leave-item";
  t: number; seq: number; clock: string; agent: string; place: string; spot: string;
  item: string; from: string; to: string; transferId: string;
}

export interface TextDraft {
  t: number; seq: number; clock: string; agent: string; place: string; to: string; messageId: string;
  kind: "phone-draft" | "phone-cancel"; characters: number; typingWpm: number; durationSec: number;
}

export interface TextPresentation {
  readId?: string;
  sender?: string;
  t: number; seq: number; clock: string; agent: string; from: string; text: string; messageId: string; via: "read" | "prompt";
}

export interface PublicSound {
  t: number; seq: number; clock: string; phase: string; key: string; agent: string; place: string;
}

export interface BehaviorTrace {
  /** Event numbers beginning a new session or a rewound clock. */
  sessionStarts?: number[];
  trips?: TripRow[];
  bedRises?: BedRise[];
  /** Optional matched roles supplied alongside a recording for review. */
  households?: { home: string; members: string[]; children: string[] }[];
  publicSounds?: PublicSound[];
  drafts?: TextDraft[];
  textPresentations?: TextPresentation[];
  openingAccountIds?: string[];
  openingDeliveries?: { owner: string; item: string; count: number; forAgent: string }[];
  transfers?: TransferEvent[];
  handlingSteps?: { recorded: number; steps: HandlingStep[]; withdrawn: Pick<HandlingStep, "agent" | "session" | "tick">[] };
  portableStock?: PortableItem[];
  laptopStock?: boolean;
  sofaBooks?: boolean;
  stockChanges?: GoodsChange[];
  startSec?: number;
  tasks?: TaskEvent[];
  body?: BodyRecord;
  durationSec: number;
  startClock: string;
  endClock: string;
  simSecondsPerTick?: number;
  /** Agents the record shows asleep before their first sign of activity. */
  asleepAtStart?: string[];
  state: StateEvent[];
  sense: SenseEvent[];
  action: ActionEvent[];
  mind: MindEvent[];
  /** Empty output events are auditable but do not create turns or reply opportunities. */
  blankOutputs?: (Pick<SpeechEvent, "agent" | "kind" | "clock" | "t" | "seq"> & { missing: boolean })[];
  speech: SpeechEvent[];
}

export interface ScreenplaySlice {
  fromMinute?: number;
  toMinute?: number;
  places?: readonly string[];
  maxLines?: number;
  observableOnly?: boolean;
}
