// DOM-free, storage-free lossless incremental measure reducer over live ticks or JSONL replay records.
// Streams frames, world events, and optional council summaries into a deterministic, sorted-key JSON summary.
import { PAYMENT_RECORD, parsePayment, paymentOf } from "../bundles/payments.ts";
import type {
  HeardBandCounts,
  LedgerMeasureReducer,
  MeasureSummary,
  PlaceEconomyMeasure,
  PlaceMeasure,
  ReduceRunRecordsInput,
} from "./measure-types.ts";

export type {
  ClinicalMeasure,
  ClinicalStageCounts,
  CommunicationMeasure,
  EconomyMeasure,
  HeardBandCounts,
  LedgerMeasureReducer,
  MeasureCouncilSummary,
  MeasureFrame,
  MeasureFrameAgent,
  MeasureFrameEnvelope,
  MeasureFrameInput,
  MeasureSummary,
  MeasureWorldEvent,
  PlaceEconomyMeasure,
  PlaceMeasure,
  ReduceRunRecordsInput,
} from "./measure-types.ts";

interface PlaceState {
  currentOccupancy: number;
  dwellTicksByAgent: Map<string, number>;
  peakOccupancy: number;
  queueWaitTicks: number;
  visitors: Set<string>;
  visits: number;
}

const ISOLATION_RE = /isolat/i;
const SHADOW_RE = /shadow/i;
const BREAKTHROUGH_RE = /broke through|held back/i;
const CLOCK_RE = /^(\d{1,2}):(\d{2})$/u;
const PLACE_PREFIX = "place:";

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const str = (v: unknown): string | undefined => (typeof v === "string" && v.length > 0 ? v : undefined);
const lowerStr = (v: unknown): string | undefined => str(v)?.toLowerCase();
const num = (v: unknown): number | undefined => (typeof v === "number" && Number.isFinite(v) ? v : undefined);
const cleanZero = (v: number): number => (v === 0 ? 0 : v);
const stripPlace = (v: string | undefined): string | undefined =>
  v?.startsWith(PLACE_PREFIX) && v.length > PLACE_PREFIX.length ? v.slice(PLACE_PREFIX.length) : undefined;
const inc = (map: Map<string, number>, key: string, delta = 1): void => { map.set(key, (map.get(key) ?? 0) + delta); };

function parseRecord(input: unknown): Record<string, unknown> | undefined {
  if (typeof input === "string") {
    const trimmed = input.trim();
    if (!trimmed) return undefined;
    const parsed: unknown = JSON.parse(trimmed);
    return isRecord(parsed) ? parsed : undefined;
  }
  return isRecord(input) ? input : undefined;
}

function forEachRecord(input: string | Iterable<unknown> | undefined, visit: (row: Record<string, unknown>) => void): void {
  if (input === undefined) return;
  const emitLines = (text: string): void => {
    for (const line of text.split(/\r?\n/u)) {
      const record = parseRecord(line);
      if (record) visit(record);
    }
  };
  if (typeof input === "string") { emitLines(input); return; }
  for (const item of input) {
    if (typeof item === "string") emitLines(item);
    else { const record = parseRecord(item); if (record) visit(record); }
  }
}

function sortedNumbers(map: ReadonlyMap<string, number>): Record<string, number> {
  const out: Record<string, number> = {};
  for (const key of [...map.keys()].sort()) {
    const value = map.get(key);
    if (value !== undefined) out[key] = cleanZero(value);
  }
  return out;
}

/** Creates a lossless incremental reducer for simulation frames, world events, and council summaries. */
export function createLedgerMeasureReducer(): LedgerMeasureReducer {
  let framesCount = 0;
  let worldEventsCount = 0;
  let firstTick: number | null = null;
  let lastTick: number | null = null;

  // Spatial state (driven strictly by frames so streaming and batch replay are order-invariant).
  const places = new Map<string, PlaceState>();
  const prevPlaceByAgent = new Map<string, string | undefined>();

  // Clinical state (driven strictly by world events with its own monotonic day clock).
  let eventDayOffset = 0;
  let lastEventMinute: number | undefined;
  let lastEventTick: number | undefined;
  const seeded = new Set<string>();
  const exposed = new Set<string>();
  const infected = new Set<string>();
  const infectious = new Set<string>();
  const symptoms = new Set<string>();
  const severe = new Set<string>();
  const dispatched = new Set<string>();
  const treated = new Set<string>();
  const recovered = new Set<string>();
  const severeAt = new Map<string, number>();
  const treatedAt = new Map<string, number>();
  let isolationActs = 0;

  // Economic state.
  let paymentCount = 0;
  let totalVolume = 0;
  let wageCount = 0;
  let wageVolume = 0;
  const econByPlace = new Map<string, PlaceEconomyMeasure>();

  // Communication & psyche state.
  let utterancesTotal = 0;
  const utterancesByPlace = new Map<string, number>();
  const heardByBand: HeardBandCounts = { full: 0, gist: 0, partial: 0 };
  const activitiesByKind = new Map<string, number>();
  let councilsTotal = 0;
  let shadowBreakthroughs = 0;

  const placeState = (id: string): PlaceState => {
    let s = places.get(id);
    if (!s) {
      s = { currentOccupancy: 0, dwellTicksByAgent: new Map(), peakOccupancy: 0, queueWaitTicks: 0, visitors: new Set(), visits: 0 };
      places.set(id, s);
    }
    return s;
  };

  const placeEcon = (id: string): PlaceEconomyMeasure => {
    let s = econByPlace.get(id);
    if (!s) { s = { paymentCount: 0, paymentVolume: 0, wageCount: 0, wageVolume: 0 }; econByPlace.set(id, s); }
    return s;
  };

  const resolveEventMinutes = (entry: Record<string, unknown>): number | undefined => {
    const explicit = num(entry["elapsedMinutes"]);
    if (explicit !== undefined) return explicit;
    const rawMinute = num(entry["minute"]);
    const day = num(entry["day"]);
    if (rawMinute !== undefined && day !== undefined) return day * 1440 + rawMinute;
    let clockMin = rawMinute;
    if (clockMin === undefined) {
      const m = CLOCK_RE.exec(str(entry["time"]) ?? "");
      if (m) clockMin = Number(m[1]) * 60 + Number(m[2]);
    }
    if (clockMin !== undefined) {
      if (clockMin >= 1440) return clockMin;
      const tick = num(entry["tick"]);
      if (lastEventMinute !== undefined && clockMin < lastEventMinute
        && (tick === undefined || lastEventTick === undefined || tick >= lastEventTick)) eventDayOffset += 1440;
      lastEventMinute = clockMin;
      if (tick !== undefined) lastEventTick = tick;
      return eventDayOffset + clockMin;
    }
    const simTime = num(entry["simTime"]);
    return simTime !== undefined ? simTime / 60 : undefined;
  };

  const ingestCouncilRecord = (raw: Record<string, unknown>): void => {
    const c = isRecord(raw["council"]) ? raw["council"] : raw;
    councilsTotal += 1;
    const winner = str(c["winner"]) ?? "";
    const note = str(c["note"]) ?? "";
    if (c["breakthrough"] === true || (SHADOW_RE.test(winner) && BREAKTHROUGH_RE.test(note))) shadowBreakthroughs += 1;
  };

  const ingestHealth = (entry: Record<string, unknown>): void => {
    const ev = lowerStr(entry["event"]);
    const st = lowerStr(entry["stage"]);
    const agent = str(entry["agent"]);
    const patient = str(entry["to"]) ?? str(entry["patient"]) ?? agent;
    const atMin = resolveEventMinutes(entry);

    if (ev === "seeded" && agent) { seeded.add(agent); exposed.add(agent); }
    if (ev === "infected" && agent) { infected.add(agent); exposed.add(agent); }
    if ((ev === "exposed" || st === "exposed") && agent) exposed.add(agent);
    if ((ev === "infectious" || st === "infectious") && agent) infectious.add(agent);
    if ((ev === "prodrome" || st === "mild" || ev === "symptoms" || st === "symptomatic") && agent) {
      symptoms.add(agent);
      infectious.add(agent);
    }
    if ((ev === "severe" || st === "severe") && agent) {
      severe.add(agent);
      symptoms.add(agent);
      infectious.add(agent);
      if (atMin !== undefined && !severeAt.has(agent)) severeAt.set(agent, atMin);
    }
    if ((ev === "dispatch" || ev === "dispatched" || st === "dispatched") && patient) dispatched.add(patient);
    if ((ev === "triage" || ev === "treated" || st === "treated") && patient) {
      treated.add(patient);
      if (atMin !== undefined && !treatedAt.has(patient)) treatedAt.set(patient, atMin);
    }
    if ((ev === "recovered" || st === "recovered") && agent) recovered.add(agent);
    if (ev === "isolation" || ev === "isolate" || ev === "isolated" || st === "isolated" || entry["isolated"] === true) {
      isolationActs += 1;
    }
  };

  const ingestEconomy = (kind: string, entry: Record<string, unknown>): void => {
    if (kind === "payday" || (kind === "bank" && lowerStr(entry["action"]) === "wage")) {
      const amount = num(entry["amount"]) ?? num(entry["sum"]);
      if (amount !== undefined && amount > 0) {
        wageCount += 1;
        wageVolume += amount;
        const place = str(entry["place"]) ?? stripPlace(str(entry["agent"])) ?? stripPlace(str(entry["seller"]));
        if (place) { const e = placeEcon(place); e.wageCount += 1; e.wageVolume += amount; }
      }
      return;
    }
    const settled = kind === "bank" ? paymentOf({ kind, ...entry }) : parsePayment(entry);
    const tagged = settled !== undefined || kind === "payment" || entry["schema"] === PAYMENT_RECORD
      || entry["version"] === PAYMENT_RECORD || entry["record"] === PAYMENT_RECORD || (kind === "bank" && entry["to"] === "place");
    if (!tagged) return;
    const amount = settled?.amount ?? num(entry["amount"]) ?? num(entry["sum"]);
    if (amount === undefined || amount <= 0) return;
    const place = settled?.place ?? str(entry["place"]) ?? stripPlace(str(entry["party"])) ?? stripPlace(str(entry["seller"]));
    paymentCount += 1;
    totalVolume += amount;
    if (place) { const e = placeEcon(place); e.paymentCount += 1; e.paymentVolume += amount; }
  };

  const ingestFrameRecord = (raw: Record<string, unknown>): void => {
    const frame = isRecord(raw["frame"]) ? raw["frame"] : raw;
    const tick = num(frame["tick"]) ?? num(raw["tick"]);
    framesCount += 1;
    if (tick !== undefined) {
      if (firstTick === null) firstTick = tick;
      lastTick = tick;
    }
    for (const s of places.values()) s.currentOccupancy = 0;

    const seen = new Set<string>();
    for (const entry of Array.isArray(frame["agents"]) ? frame["agents"] : []) {
      if (!isRecord(entry)) continue;
      const id = str(entry["id"]);
      if (!id || seen.has(id)) continue;
      seen.add(id);
      const place = str(entry["place"]);
      const waiting = entry["awaitingEntry"] === true || entry["awaitingPlace"] === true || entry["waiting"] === true;
      if (place) {
        const s = placeState(place);
        inc(s.dwellTicksByAgent, id, 1);
        s.visitors.add(id);
        s.currentOccupancy += 1;
        if (s.currentOccupancy > s.peakOccupancy) s.peakOccupancy = s.currentOccupancy;
        if (prevPlaceByAgent.get(id) !== place) s.visits += 1;
        prevPlaceByAgent.set(id, place);
        if (waiting) s.queueWaitTicks += 1;
      } else {
        prevPlaceByAgent.set(id, undefined);
        if (waiting) {
          const waitPlace = str(entry["to"]) ?? str(entry["from"]);
          if (waitPlace) placeState(waitPlace).queueWaitTicks += 1;
        }
      }
    }
    for (const id of prevPlaceByAgent.keys()) if (!seen.has(id)) prevPlaceByAgent.set(id, undefined);
  };

  const ingestWorldEventRecord = (entry: Record<string, unknown>): void => {
    worldEventsCount += 1;
    const kind = lowerStr(entry["kind"]) ?? "";
    if (kind === "session") { lastEventMinute = undefined; lastEventTick = undefined; return; }
    if (kind === "health") { ingestHealth(entry); return; }
    resolveEventMinutes(entry);
    if (kind === "say") {
      utterancesTotal += 1;
      const place = str(entry["place"]);
      if (place) inc(utterancesByPlace, place, 1);
      return;
    }
    if (kind === "heard") {
      const band = lowerStr(entry["band"]);
      if (band === "clear" || band === "full") heardByBand.full += 1;
      else if (band === "partial") heardByBand.partial += 1;
      else if (band === "gist") heardByBand.gist += 1;
      return;
    }
    if (kind === "activity") {
      const activity = str(entry["activity"]) ?? str(entry["action"]);
      if (activity) inc(activitiesByKind, activity, 1);
      if (ISOLATION_RE.test(activity ?? "") || ISOLATION_RE.test(str(entry["reason"]) ?? "")) isolationActs += 1;
      return;
    }
    if (kind === "act" || kind === "go") {
      if (ISOLATION_RE.test(str(entry["reason"]) ?? "") || ISOLATION_RE.test(str(entry["event"]) ?? "")) isolationActs += 1;
      return;
    }
    if (kind === "council") { ingestCouncilRecord(entry); return; }
    ingestEconomy(kind, entry);
  };

  return {
    ingestFrame(input) { const r = parseRecord(input); if (r) ingestFrameRecord(r); },
    ingestWorldEvent(input) { const r = parseRecord(input); if (r) ingestWorldEventRecord(r); },
    ingestWorldEvents(events) { forEachRecord(events, ingestWorldEventRecord); },
    ingestCouncil(input) { const r = parseRecord(input); if (r) ingestCouncilRecord(r); },
    ingestCouncils(councils) { forEachRecord(councils, ingestCouncilRecord); },
    snapshot(): MeasureSummary {
      const placesOut: Record<string, PlaceMeasure> = {};
      for (const id of [...places.keys()].sort()) {
        const s = places.get(id);
        if (s) placesOut[id] = {
          currentOccupancy: s.currentOccupancy, dwellTicksByAgent: sortedNumbers(s.dwellTicksByAgent),
          peakOccupancy: s.peakOccupancy, queueWaitTicks: s.queueWaitTicks, uniqueVisitors: s.visitors.size, visits: s.visits,
        };
      }
      const triageLatenciesMinutes: Record<string, number> = {};
      const untreatedSevereAgents: string[] = [];
      for (const agent of [...severe].sort()) {
        const sAt = severeAt.get(agent), tAt = treatedAt.get(agent);
        if (treated.has(agent) && sAt !== undefined && tAt !== undefined) {
          triageLatenciesMinutes[agent] = cleanZero(Math.max(0, tAt - sAt));
        } else if (!treated.has(agent)) untreatedSevereAgents.push(agent);
      }
      const byPlace: Record<string, PlaceEconomyMeasure> = {};
      for (const id of [...econByPlace.keys()].sort()) {
        const e = econByPlace.get(id);
        if (e) byPlace[id] = { paymentCount: e.paymentCount, paymentVolume: cleanZero(e.paymentVolume), wageCount: e.wageCount, wageVolume: cleanZero(e.wageVolume) };
      }
      return {
        clinical: {
          infectionsTotal: exposed.size,
          isolationActs,
          stages: {
            dispatched: dispatched.size, exposed: exposed.size, infected: infected.size, infectious: infectious.size,
            recovered: recovered.size, seeded: seeded.size, severe: severe.size, symptoms: symptoms.size, treated: treated.size,
          },
          triageLatenciesMinutes,
          untreatedSevereAgents,
        },
        communication: {
          activitiesByKind: sortedNumbers(activitiesByKind),
          councilsTotal,
          heardByBand: { full: heardByBand.full, gist: heardByBand.gist, partial: heardByBand.partial },
          shadowBreakthroughs,
          utterancesByPlace: sortedNumbers(utterancesByPlace),
          utterancesTotal,
        },
        economy: { byPlace, paymentCount, totalVolume: cleanZero(totalVolume), wageCount, wageVolume: cleanZero(wageVolume) },
        firstTick, framesCount, lastTick, places: placesOut, worldEventsCount,
      };
    },
  };
}

/** Batch-folds frame, world-event, and optional council records (objects or JSONL text) into a MeasureSummary. */
export function reduceRunRecords(input: ReduceRunRecordsInput): MeasureSummary {
  const reducer = createLedgerMeasureReducer();
  forEachRecord(input.frames, (frame) => reducer.ingestFrame(frame));
  reducer.ingestWorldEvents(input.worldEvents ?? []);
  reducer.ingestCouncils(input.councils ?? []);
  return reducer.snapshot();
}
