// The full record behind one console row, read again from where the row came from: the Simfile recording's tick, the
// mind run's world record, the ledger line itself or the storyteller's call.
import { askMind, tourCalls } from "../../shared/index.ts";
import type { ConsoleEvent } from "./console-event.ts";
import { simfileRecord } from "./simfile-events.ts";
import type { Scan } from "./use-event-feed.ts";

export type Loaded = { record: Readonly<Record<string, unknown>> } | { missing: string };

const asRecord = (value: unknown): Readonly<Record<string, unknown>> | null =>
  value && typeof value === "object" && !Array.isArray(value) ? value as Readonly<Record<string, unknown>> : null;

/** Reads the record behind `row`; `missing` says why it is gone (thinned from the recording, an earlier mind run). */
export async function loadRecord(row: ConsoleEvent, projectId: string, scan: Scan): Promise<Loaded> {
  const ref = row.ref;
  switch (ref.source) {
    case "simfile": {
      const [tick] = await scan(ref.tick - 1, 1);
      const found = tick && tick.tick === ref.tick ? asRecord(simfileRecord(tick, ref.list, ref.index)) : null;
      return found ? { record: found } : { missing: "This tick is no longer in the recording: a long run keeps every other older tick." };
    }
    case "world": {
      const reply = asRecord(await askMind(projectId, { op: "record", at: ref.at, list: ref.list }).catch(() => null));
      const entry = reply && reply["run"] === ref.run ? asRecord(reply["entry"]) : null;
      return entry ? { record: entry } : { missing: "This entry belongs to an earlier mind run, which is no longer open." };
    }
    case "mneme": case "causal": return { record: ref.raw };
    case "tour": {
      const call = tourCalls(ref.at).calls[0];
      return call && call.n === ref.at ? { record: { ...call.call } } : { missing: "Only the latest storyteller calls are kept." };
    }
  }
}
