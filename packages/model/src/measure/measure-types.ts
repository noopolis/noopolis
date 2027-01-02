// Pure TypeScript types for lossless incremental measure reducers (DOM-free, deterministic JSON).

export interface MeasureFrameAgent {
  id?: string | undefined;
  place?: string | undefined;
  from?: string | undefined;
  to?: string | undefined;
  awaitingEntry?: boolean | undefined;
  awaitingPlace?: boolean | undefined;
  waiting?: boolean | undefined;
  offstage?: boolean | undefined;
  [key: string]: unknown;
}

export interface MeasureFrame {
  tick?: number | undefined;
  agents?: readonly MeasureFrameAgent[] | undefined;
  daylight?: { minute?: number | undefined } | undefined;
  simTime?: number | undefined;
  [key: string]: unknown;
}

export interface MeasureFrameEnvelope {
  version?: string | undefined;
  tick?: number | undefined;
  frame: MeasureFrame;
  [key: string]: unknown;
}

export type MeasureFrameInput = MeasureFrame | MeasureFrameEnvelope | Readonly<Record<string, unknown>>;
export type MeasureWorldEvent = Readonly<Record<string, unknown>> & { kind?: string | undefined };

export interface MeasureCouncilSummary {
  agent?: string | undefined;
  place?: string | undefined;
  beat?: number | undefined;
  winner?: string | undefined;
  note?: string | undefined;
  breakthrough?: boolean | undefined;
  [key: string]: unknown;
}

export interface ReduceRunRecordsInput {
  frames?: string | Iterable<MeasureFrameInput | string> | undefined;
  worldEvents?: string | Iterable<MeasureWorldEvent | string> | undefined;
  councils?: string | Iterable<MeasureCouncilSummary | string> | undefined;
}

export interface PlaceMeasure {
  currentOccupancy: number;
  dwellTicksByAgent: Record<string, number>;
  peakOccupancy: number;
  queueWaitTicks: number;
  uniqueVisitors: number;
  visits: number;
}

export interface ClinicalStageCounts {
  dispatched: number;
  exposed: number;
  infected: number;
  infectious: number;
  recovered: number;
  seeded: number;
  severe: number;
  symptoms: number;
  treated: number;
}

export interface ClinicalMeasure {
  infectionsTotal: number;
  isolationActs: number;
  stages: ClinicalStageCounts;
  triageLatenciesMinutes: Record<string, number>;
  untreatedSevereAgents: string[];
}

export interface PlaceEconomyMeasure {
  paymentCount: number;
  paymentVolume: number;
  wageCount: number;
  wageVolume: number;
}

export interface EconomyMeasure {
  byPlace: Record<string, PlaceEconomyMeasure>;
  paymentCount: number;
  totalVolume: number;
  wageCount: number;
  wageVolume: number;
}

export interface HeardBandCounts {
  full: number;
  gist: number;
  partial: number;
}

export interface CommunicationMeasure {
  activitiesByKind: Record<string, number>;
  councilsTotal: number;
  heardByBand: HeardBandCounts;
  shadowBreakthroughs: number;
  utterancesByPlace: Record<string, number>;
  utterancesTotal: number;
}

export interface MeasureSummary {
  clinical: ClinicalMeasure;
  communication: CommunicationMeasure;
  economy: EconomyMeasure;
  firstTick: number | null;
  framesCount: number;
  lastTick: number | null;
  places: Record<string, PlaceMeasure>;
  worldEventsCount: number;
}

export interface LedgerMeasureReducer {
  ingestFrame: (input: MeasureFrameInput | string) => void;
  ingestWorldEvent: (input: MeasureWorldEvent | string) => void;
  ingestWorldEvents: (events: string | Iterable<MeasureWorldEvent | string>) => void;
  ingestCouncil: (input: MeasureCouncilSummary | string) => void;
  ingestCouncils: (councils: string | Iterable<MeasureCouncilSummary | string>) => void;
  snapshot: () => MeasureSummary;
}
