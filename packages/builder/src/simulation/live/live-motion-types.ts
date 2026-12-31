// Motion and actor pose shapes shared by live simulation frames and observations.

// x, y, z and heading.
export type Pose = number[];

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
  nextStop?: string;
  lap?: number | undefined;
  /** Riders who stepped off and on at `stop`, and the tick the vehicle reached it. */
  alighting?: number | undefined;
  boarding?: number | undefined;
  platformRiders?: { alighting: string[]; boarding: string[] } | undefined;
  dwellUntil?: number | undefined;
  railSeats?: (string | null)[] | undefined;
  priorRailSeats?: (string | null)[] | undefined;
  priorPassengers?: string[] | undefined;
  recentExchanges?: FrameVehicle[] | undefined;
  upcomingExchange?: FrameVehicle | undefined;
  dwellSince?: number | undefined;
}

interface OpeningStop { id: string; travel_ticks: number; dwell_ticks: number }
interface OpeningLine { stops: OpeningStop[]; capacity?: number }
/** What a session file holds of its opening. `walks`: by the place they reach, the people under way and the ticks from
 *  which and until which they are. `rides`: the people sitting in the vehicles of a line, or at the stop from tick `at`, who are still
 *  under way to a place after they were `due` there while no vehicle has room for them. */
export interface UnderWay {
  walks: Record<string, [from: number, until: number, people: number][]>;
  rides: { cohort: string; line: string; board: string; alight: string; people: number; at?: number; due?: { place: string; until: number } }[];
  lines: Record<string, OpeningLine>;
  counts: Record<string, number>;
  /** A crowd that comes in after the session's start: the tick its day opens on, the tick it is first seen at and its
   *  cohorts, which no frame shows before. */
  late?: { opens: number; shown: number; cohorts: string[] };
}
