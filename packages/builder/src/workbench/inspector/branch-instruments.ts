// A What if trial through the Instruments' own summaries: each arm's readings at the place, its settled payments and
// its bulletin ledger, over the ticks both arms reached from the moment on. Each reading's vitals are worked out from the
// arm's own frame as the page works them out for a live frame (agent-needs.ts), so mood reads alike in both. The fork
// tick's receipts are the run's history, never an arm's sale; a measure an arm has no record of is not measured, never
// zero; and since arms run no minds, bulletins are delivered and seen but no repost is ever measured.
import type { Society, Team } from "@noopolis/model";
import { armsMatched, PlaceReadingStore, summarizeArms, summarizeArmSpending, summarizeArmSpread, type ArmMeasures, type LedgerEvent, type SpendArm,
  type SpreadArm } from "../shared/index.ts";
import type { ArmReading, BranchTrial, SimEvent } from "../../simulation/live/index.ts";
import { getAllAgentVitals, vitalsPayload } from "./agent-needs.ts";

export interface ArmInstruments { measures: ArmMeasures[]; matched: boolean; spending: SpendArm[]; spread: SpreadArm[]; to: number }

/** A reading with its vitals, worked out from its own frame when the engine sent none. */
function withVitals(society: Society, reading: ArmReading, anchors: Record<string, string> | undefined): ArmReading {
  if (reading.vitals) return reading;
  const { needs } = reading;
  const records = getAllAgentVitals(society, { tick: reading.tick, localMinute: needs.localMinute, daylight: needs.daylight, weather: needs.weather, agents: needs.agents }, anchors);
  const all = vitalsPayload(society, records).vitals;
  const vitals = Object.fromEntries(reading.agents.flatMap((agent) => { const v = all[agent.id]; return v ? [[agent.id, { mood: v.mood, energy: v.energy, hunger: v.hunger }]] : []; }));
  return { ...reading, vitals };
}

/** A transmission event as the Spread ledger reads it, or undefined when it lacks what one needs. */
function ledgerEvent(event: SimEvent): LedgerEvent | undefined {
  const value = event.payload.value, tick = event.payload.tick;
  if (!event.event_id || typeof tick !== "number" || !value || typeof value !== "object") return undefined;
  const v: Record<string, unknown> = { ...value };
  if (typeof v["id"] !== "string" || (v["channel"] !== "tv" && v["channel"] !== "chat") || typeof v["scheduledMinute"] !== "number" || typeof v["minute"] !== "number") return undefined;
  const content = event.payload.content;
  return { event_id: event.event_id, kind: event.kind, ...(event.actor !== undefined && { actor: event.actor }), ...(event.cause_event_ids && { cause_event_ids: event.cause_event_ids }),
    payload: { tick, ...(typeof content === "string" && { content }), value: {
      id: v["id"], channel: v["channel"], scheduledMinute: v["scheduledMinute"], minute: v["minute"],
      ...(Array.isArray(v["audience"]) && { audience: v["audience"].filter((each): each is string => typeof each === "string") }),
      ...(typeof v["sender"] === "string" && { sender: v["sender"] }), ...(typeof v["place"] === "string" && { place: v["place"] }),
      ...(typeof v["issuedMinute"] === "number" && { issuedMinute: v["issuedMinute"] }) } } };
}

/** What each arm measured over the matched window: readings, spending and spread, A then B. */
export function armInstruments(trial: BranchTrial, society: Society, team: Team, at: number, anchors?: Record<string, string>): ArmInstruments {
  const to = at + trial.comparison.coverage.shared - 1;
  const store = (readings: readonly ArmReading[]): PlaceReadingStore | undefined => {
    if (!readings.length) return undefined;
    const kept = new PlaceReadingStore();
    kept.watch([team.id]);
    for (const reading of readings) kept.ingest(withVitals(society, reading, anchors));
    return kept;
  };
  const scope = { value: team.id, label: team.name, ids: [team.id], kind: "place" as const };
  const measures = summarizeArms([{ id: "A", store: store(trial.readings.a) }, { id: "B", store: store(trial.readings.b) }], scope);
  const window = { from: at, to };
  const spending = summarizeArmSpending([
    { id: "A", payments: trial.sales?.a.payments, banking: trial.sales?.a.banking },
    { id: "B", payments: trial.sales?.b.payments, banking: trial.sales?.b.banking },
  ], window);
  // Each arm's own bulletin ledger, city-wide, over the people its bulletins name. No message record is handed in: an
  // arm has no network, so a share is never verified and Spread's reposts stay unmeasured.
  const ledger = (events: readonly SimEvent[]): LedgerEvent[] => events.flatMap((event) => ledgerEvent(event) ?? []);
  const a = ledger(trial.transmissions.a), b = ledger(trial.transmissions.b);
  const tracked = new Set([...a, ...b].flatMap((event) => event.payload.value.audience ?? []));
  const spread = summarizeArmSpread([{ id: "A", events: a }, { id: "B", events: b }], tracked, window);
  // Matched means the very same ticks, interior ones included, not only the same first, last and count.
  const ticks = (readings: readonly { tick: number }[]): string => readings.map((reading) => reading.tick).join(",");
  const sameTicks = ticks(trial.readings.a) === ticks(trial.readings.b);
  return { measures, matched: sameTicks && armsMatched(measures), spending, spread, to };
}
