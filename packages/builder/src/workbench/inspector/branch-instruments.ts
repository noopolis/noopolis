// A What if trial through the Instruments' own summaries: each arm's readings at the place, its settled payments and
// its transmission ledger, over the ticks both arms reached from the moment on. The fork tick's receipts are the run's
// history, never an arm's sale, and an arm without a record of a measure is not measured, never zero.
import type { Team } from "@noopolis/model";
import { armsMatched, PlaceReadingStore, summarizeArms, summarizeArmSpending, summarizeArmSpread, type ArmMeasures, type SpendArm, type SpreadArm } from "../shared/index.ts";
import type { BranchTrial } from "../../simulation/live/index.ts";

export interface ArmInstruments { measures: ArmMeasures[]; matched: boolean; spending: SpendArm[]; spread: SpreadArm[]; to: number }

/** What each arm measured over the matched window: readings, spending and spread, A then B. */
export function armInstruments(trial: BranchTrial, team: Team, at: number): ArmInstruments {
  const to = at + trial.comparison.coverage.shared - 1;
  const store = (readings: BranchTrial["readings"]["a"]): PlaceReadingStore | undefined => {
    if (!readings.length) return undefined;
    const kept = new PlaceReadingStore();
    kept.watch([team.id]);
    for (const reading of readings) kept.ingest(reading);
    return kept;
  };
  const scope = { value: team.id, label: team.name, ids: [team.id], kind: "place" as const };
  const measures = summarizeArms([{ id: "A", store: store(trial.readings.a) }, { id: "B", store: store(trial.readings.b) }], scope);
  const window = { from: at, to };
  const spending = summarizeArmSpending([
    { id: "A", payments: trial.sales?.a.payments, banking: trial.sales?.a.banking },
    { id: "B", payments: trial.sales?.b.payments, banking: trial.sales?.b.banking },
  ], window);
  // Arms run no minds and send no message, so neither keeps a transmission ledger: Spread is not measured, never zero.
  const spread = summarizeArmSpread([{ id: "A", events: undefined }, { id: "B", events: undefined }], new Set(), window, [team.id]);
  // Matched means the very same ticks, interior ones included, not only the same first, last and count.
  const ticks = (readings: readonly { tick: number }[]): string => readings.map((reading) => reading.tick).join(",");
  const sameTicks = ticks(trial.readings.a) === ticks(trial.readings.b);
  return { measures, matched: sameTicks && armsMatched(measures), spending, spread, to };
}
