// The shapes a live session exchanges: what the Simfile and Spawnfile browser engines report each tick,
// the session input the builder prepares, and the frames the scene draws.
import type { BodyAct } from "./live-acts.ts";
import type { CivicDecision, Civics, CompiledCrowdGroup, CouncilHearing, ResolvedCorridorTable, RoadChange, Society,
  TransitLineSpec, WeatherReading } from "@noopolis/model";
import type {
  FlowSample, LinkLoadSample, LiveAgentSentiment, LiveAgentVitals, LiveCrowdSample, LiveEconomySummary,
  LiveFidelity, LiveSeekState, SessionTrafficCycleMeta, SessionTrafficPlaceMeta, SessionTrafficRoadMeta, SessionTrafficSignalMeta,
  SessionTransitHubMeta, SessionTransitLineMeta,
} from "../../worlds/contract/index.ts";
export type { FlowSample, LinkLoadSample, LiveFidelity, LiveSeekState };

// x, y, z and heading.
export type Pose = number[];

// The six levels every forecast writes, and the climate generator's fog, gusts, deck, front and shower cells.
export type LiveWeather = WeatherReading;
export interface LiveDaylight { minute: number; light: number; phase: string }

// How a walker is placed during one interval: corners reached at recorded times, or a queue at a door.
export interface FootObservation {
  at?: Pose | undefined;
  awaitingEntry?: boolean | undefined;
  awaitingPlace?: boolean | undefined;
  trail?: Pose[] | undefined;
  trailTimes?: number[] | undefined;
  navigation?: string | undefined;
  footStage?: string | undefined;
  footProgress?: number | undefined;
  footSegments?: FootSegment[] | undefined;
}
// A part of a walk between two fractions of the tick.
export interface FootSegment extends FootObservation {
  from: number;
  to: number;
  stage?: string;
  startProgress?: number;
  endProgress?: number;
}

// A traveller's journey fields, shared by agents and vehicles in a frame.
export interface Journey {
  id: string;
  place?: string | undefined;
  from?: string | undefined;
  to?: string | undefined;
  progress?: number | undefined;
  route?: string | undefined;
  departedAt?: number | undefined;
  motion?: number[] | undefined;
  arrivalMotion?: number[] | undefined;
  stage?: string | undefined;
  stageProgress?: number | undefined;
  service?: string | undefined;
  driver?: string | undefined;
  fromParking?: string | undefined;
  toParking?: string | undefined;
  offstage?: boolean | undefined;
  at?: Pose | undefined;
  navigation?: string | undefined;
}

export interface FrameAgent extends Journey, FootObservation {
  mode?: string | undefined;
  group?: string | undefined;
  guide?: true | undefined;
  board?: string | undefined;
  alight?: string | undefined;
  exitBody?: unknown;
  vehicleId?: string | undefined;
  arrivalFoot?: FootObservation | undefined;
  footMoving?: boolean | undefined;
}

export interface FrameVehicle extends Journey {
  mode?: string | undefined;
  parking?: string | undefined;
  trail?: Pose[] | undefined;
  waiting?: boolean | undefined;
  passengers?: string[] | undefined;
  stop?: string | undefined;
  lap?: number | undefined;
  /** Riders who stepped off and on at `stop`, and the tick the vehicle reached it. */
  alighting?: number | undefined;
  boarding?: number | undefined;
  platformRiders?: { alighting: string[]; boarding: string[] } | undefined;
  dwellSince?: number | undefined;
}

export type CrowdSample = LiveCrowdSample;

export interface SessionTrafficMeta {
  readonly driveSide: "left" | "right";
  readonly signals: readonly SessionTrafficSignalMeta[];
  readonly places: Readonly<Record<string, SessionTrafficPlaceMeta>>;
  readonly road?: SessionTrafficRoadMeta | undefined;
}

/** A network post as the network returned it on the step it was sent (LEDGER.md, "Message lookup"). */
export interface NetworkPost { id: string; status: "delivered" | "denied"; from: string; tick: number; text: string; network?: string; room?: string;
  /** The bulletin id the post names as its source, when the network gives one. */
  source?: string;
  /** The one bulletin it credits: its source, else the only one its poster was seen with at or before `tick`. */
  origin?: string;
  /** Two or more bulletins it could quote and no source: it credits none and stays unverified. */
  candidates?: string[] }

export interface LiveFrame {
  scene?: import("@noopolis/model").SceneObservation;
  /** Every transmission event the session has written so far (LEDGER.md). */
  transmissions?: SimEvent[];
  /** Every network post so far that quotes a bulletin, as the network returned it: what a share's messageId names. */
  transmissionMessages?: NetworkPost[];
  tick: number;
  loop: number;
  agents: FrameAgent[];
  crowd?: CrowdSample | undefined;
  flows?: FlowSample | undefined;
  /** Walkers per walk link: from x, from z, to x, to z, walkers. */
  walkLinks?: number[] | undefined;
  /** Riders per cycle link: from x, from z, to x, to z, riders, offset, held at the end, bridge. */
  cycleLinks?: number[] | undefined;
  fidelity?: LiveFidelity | undefined;
  seeking?: LiveSeekState | undefined;
  parkedAt?: Record<string, Record<string, number>> | undefined;
  traffic?: SessionTrafficMeta | undefined;
  weather?: LiveWeather | undefined;
  physicalWalk?: true;
  roadSections?: string[];
  closedRoads?: string[];
  daylight?: LiveDaylight;
  simTime?: number;
  vehicles?: FrameVehicle[];
  trafficDistance?: number | undefined;
  renderTick?: number;
  rainTime?: number;
  cloudSecPerTick?: number;
  tickSeconds?: number;
  skyEpoch?: number;
  weatherSnap?: boolean;
  cloudState?: { readonly driftX: number; readonly driftZ: number; readonly evolve: number };
  vitals?: Readonly<Record<string, LiveAgentVitals>> | undefined;
  sentiments?: Readonly<Record<string, LiveAgentSentiment>> | undefined;
  economy?: LiveEconomySummary | undefined;
}

// One Simfile observation.
export interface SimTrip extends FootObservation {
  agent: string;
  from: string;
  to: string;
  route?: string;
  mode?: string;
  profile?: string;
  ticksRemaining: number;
  progress?: number;
  departedAt?: number;
  motion?: number[];
  body?: string;
  driver?: string;
  service?: string;
  board?: string;
  alight?: string;
  stage?: string;
  stageProgress?: number;
  group?: string;
  exitBody?: unknown;
  footPlacement?: unknown;
}
export interface SimBody extends FrameVehicle { size?: number[] }
export interface SimSample {
  tick: number;
  sim_time: number;
  fidelity?: LiveFidelity;
  variables: Record<string, number>;
  occupancy: Record<string, string[]>;
  crowd?: CrowdSample;
  flows?: FlowSample;
  transit: SimTrip[];
  bodies?: SimBody[];
  closedSections?: string[];
}
export interface EventPayload extends FootObservation {
  tick?: number;
  place?: string;
  rule?: string;
  route?: string;
  mode?: string;
  body?: string;
  driver?: string;
  service?: unknown;
  motion?: number[];
  footPlacement?: unknown;
  content?: string;
  value?: unknown;
}
export interface SimEvent {
  kind: string;
  actor?: string;
  target?: string;
  event_id?: string;
  cause_event_ids?: string[];
  payload: EventPayload;
}

// The commands the page sends the engine worker.
export type WorkerCommand =
  | { type: "record"; input: SessionInput; roadChanges?: RoadChange[]; acts?: AppliedActs[]; files?: RunFileText[] }
  | { type: "applied-acts" }
  | { type: "open"; input: SessionInput }
  | { type: "scene-record"; port: MessagePort; files: RunFileText[] }
  | { type: "road"; id: string; closed: boolean }
  | { type: "act"; acts: BodyAct[] }
  | { type: "seek"; tick: number; restart?: boolean; fidelity?: LiveFidelity; targetMinute?: number }
  | { type: "cancel-seek" }
  | { type: "transmissions"; list: import("./live-transmission-schedule.ts").CompiledTransmission[] }
  | { type: "restart" | "loop" | "step" };
export interface WorkerPort {
  onmessage: ((event: { data: WorkerCommand }) => void) | null;
  postMessage(message: unknown, transfer?: Transferable[]): void;
  __noopolisSeek?: boolean | "v2";
}

export interface BrowserWorldSeekResult {
  tick: number;
  stepped: number;
  fidelity: LiveFidelity;
  currentFidelity: LiveFidelity;
  sample: SimSample;
  samples?: SimSample[];
  events: SimEvent[];
}
export interface BrowserWorld {
  readonly wasmCoreActive?: boolean;
  readonly tick: number;
  readonly done: boolean;
  readonly warnings: string[];
  step(actions: unknown[], observation?: "full" | "summary"): { sample: SimSample; events: SimEvent[]; actResults: unknown[] };
  seek?(targetTick: number, options?: { fidelity?: LiveFidelity; handoff?: boolean; sampleEvery?: number; onSample?: (sample: SimSample) => void }): BrowserWorldSeekResult;
  finish(): SimEvent[];
  scheduleNavigation(changes: RoadChange[]): string[];
  record?(options: { sourcePath: string; engine?: SimfileEngine }): RecordFile[];
  /** On a world opened with `record`, after `finish`: each file `simfile run --local` writes for the same run, as text and the sink's spools. */
  recordParts?(options: { sourcePath: string; engine?: SimfileEngine }): RecordFileParts[];
}
/** The Simfile engine build bundled here, as `simfile run --local` from that build pins it. */
export interface SimfileEngine { version: string; build_sha256: string }
/** Where a recorded world writes its record as it steps, read back once, in order, when the record is saved. */
export interface RecordSpool { write(text: string): void }
export interface RecordSink { spool(): RecordSpool }
export interface RecordFile { path: string; chunks: readonly string[] }
/** A record file as literal text and spools: a long run's world record exceeds what any one string or heap holds. */
export interface RecordFileParts { path: string; parts: readonly (string | RecordSpool)[] }
/** A file the run's agents wrote, at the path a local run exports it. */
export interface RunFileText { path: string; text: string }
/** The Simfile body acts a mind run had a step submit, by the tick on the session's count it was stepped with. */
export interface AppliedActs { tick: number; acts: unknown[] }
export interface BrowserOrganization {
  agentIds: string[];
  step(tick: number, observed: Record<string, number | undefined>): { actions: unknown[]; messages: unknown[] };
}
// The public browser exports of Simfile and Spawnfile, bundled into the engine worker.
export interface BrowserEngines {
  createBrowserWorld(source: string, options: { runId: string; seed: string | undefined; ticks: number; files?: Readonly<Record<string, string>>; wasmCore?: boolean; inputTape?: readonly unknown[]; flowDetail?: "v1"; record?: boolean | RecordSink }): BrowserWorld;
  createBrowserOrganization(manifests: Record<string, string>, options: { seed: string | undefined; root: string }): BrowserOrganization;
  simfileEngine?: SimfileEngine;
}

// A private car, cart or bicycle: the moves that drive it and where it is parked before its first drive.
export interface VehicleMove {
  rule: string;
  route: string;
  from: string;
  to: string;
  driver: string;
  companions: string[];
  mode: VehicleMode;
  id: string;
}
export type VehicleMode = "car" | "cart" | "bicycle";
export interface VehicleOwner { driver: string; mode: VehicleMode; id: string }
export interface ParkedVehicle extends VehicleOwner { place: string | undefined }
export interface VehiclePlan { moves: VehicleMove[]; parked: ParkedVehicle[] }

// The public transport a session runs: a list of real lines, or legacy bus fleet and rail line.
export interface SessionTransport {
  lines?: TransitLineSpec[];
  buses?: { count?: number };
  rail?: { mode: "bus" | "train" | "tram" };
}

// The society and civics a council hearing reads.
export interface HearingInput extends Pick<Society, "people" | "teams"> {
  civics: Civics & { hearing: CouncilHearing };
  decisions: CivicDecision[];
}

// live-session.json as the builder writes it.
export interface SessionSettings {
  hearing?: HearingInput;
  transmissions?: import("./live-transmission-schedule.ts").CompiledTransmission[];
  sceneDesign?: string;
  version: number;
  world: string;
  /** The session's length when the design sets one; otherwise how long its first pass plays at least. */
  ticks: number;
  /**
   * Present on an open-ended session (no length set): it plays until paused or reset. Simfile bounds one world to a
   * fixed number of ticks, so the world starts over every `passTicks` ticks (whole days where the clock allows), and
   * the clock and the tick keep counting across passes.
   */
  passTicks?: number;
  speed?: number;
  startMinute: number;
  warnings: string[];
  publicTransport?: SessionTransport;
  environment?: { weather?: unknown; daylight?: boolean };
  worldOnly?: boolean;
  // The Spawnfile the session seats every person in, from the project root, when it is not the world's own link.
  organization?: string;
  capabilities?: string[];
  anchors?: Record<string, string>;
  unmapped?: string[];
  checks?: unknown[];
  parking?: Record<string, Record<string, string>>;
  roadLabels?: Record<string, string>;
  // Each corridor class of the navigation graph: the modes that fit it and their rule (navigationCorridorClasses).
  corridors?: ResolvedCorridorTable;
  transitStopLabels?: Record<string, Record<string, string>>;
  transitLines?: Record<string, SessionTransitLineMeta>;
  transitHubs?: Record<string, SessionTransitHubMeta>;
  transitStopPoses?: Record<string, Record<string, [number, number, number]>>;
  flowDetail?: "v1";
  populationDay?: { seed: string; roles: Record<string, string>; purposes?: Record<string, string>; uses: Record<string, string>; offset: number };
  crowdGroups?: CompiledCrowdGroup[];
  /** The homes (places marked as homes) the crowd's cohorts start from, sorted: where a City TV bulletin reaches the crowd. */
  crowdHomes?: string[];
  trafficPlaces?: Record<string, SessionTrafficPlaceMeta>;
  trafficSignals?: SessionTrafficSignalMeta[];
  trafficRoad?: SessionTrafficRoadMeta;
  trafficCycle?: SessionTrafficCycleMeta;
  trafficDriveSide?: "left" | "right";
  [key: string]: unknown;
}

export interface SessionGroupMeta {
  namedLeaders: Record<string, string>;
  tourCohorts: string[];
  crowdGroupRate: number;
}

// What the worker needs to open one session.
export interface SessionInput {
  inputTape?: readonly unknown[];
  settings: SessionSettings;
  world: string;
  worldFiles?: Record<string, string>;
  manifests: Record<string, string>;
  seed: string | undefined;
  organizationRoot: string;
  publicVariables: string[];
  places: Record<string, unknown>;
  physicalWalk?: true;
  pedestrianClearance?: { minimum: number; starts: Record<string, unknown>; spots?: Record<string, unknown[]> };
  roadSections?: string[];
  roadChanges?: unknown[];
  /** Navigation node ground positions (x, z per node) to place each frame's walk links. */
  walkNodes?: number[];
  /** Each navigation node's height (y, metres), in `walkNodes` order: where a door stands above the street. */
  walkHeights?: number[];
  bodySizes?: Record<string, unknown>;
  transitStops?: Record<string, Record<string, string>>;
  minutesPerTick?: number;
  terminals?: Record<string, { stop: string; dwell: unknown }>;
  cohortIds?: string[];
  /** The bulletin event ids earlier days' worlds wrote, so a day's world plays on what carried over midnight. */
  transmissionsBefore?: string[];
  groupMeta?: SessionGroupMeta;
  privateVehicles?: VehiclePlan | null;
}

// One step of a live session: the frame the scene draws and what the engines reported for it.
export interface LiveStep {
  frame: LiveFrame;
  sample: SimSample;
  events: SimEvent[];
  actions: unknown[];
  messages: unknown[];
  actResults: unknown[];
  /** The body acts a mind run asked for that this step submitted, when there were any. */
  bodyActs?: unknown[];
  done: boolean;
}
export interface LiveSession {
  step(loop?: number): LiveStep;
  seekCoarse?(targetTick: number, loop?: number, onSample?: (step: LiveStep) => void, sampleEvery?: number, handoff?: boolean,
    onEvents?: (events: readonly SimEvent[]) => void): LiveStep;
  readonly wasmCoreActive: boolean;
  readonly supportsCoarseSeek: boolean;
  warnings: string[];
  organization: BrowserOrganization | null;
  readonly tick: number;
  readonly done: boolean;
  scheduleNavigation(changes: RoadChange[]): string[];
  /** Moves a mind run asked for, applied on the next step. */
  act(acts: readonly BodyAct[]): void;
  /** Every body act a mind run had applied so far, at the tick it was stepped with: what a replay submits again. */
  appliedActs(): readonly AppliedActs[];
  /** Replaces the schedule items not yet due; returns the ids refused for being due already. */
  transmit?(list: readonly import("./live-transmission-schedule.ts").CompiledTransmission[]): string[];
  /** On a session opened to record, after its last step: the Simfile run record, as `simfile run --local` writes it. */
  runRecord(): RecordFileParts[];
  sceneRecord?(): RecordFile[];
}
