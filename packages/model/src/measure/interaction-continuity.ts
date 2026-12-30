import type { BehaviorTrace, SpeechEvent, TransferEvent } from "./behavior-types.ts";
import { traceStart } from "./activity-evidence.ts";

/** An item leaving someone's hands is not proof another person received it.
 * Earlier recordings have no transfer ids. Pair those only when there is a unique compatible source. */
export function transferEvidence(trace: BehaviorTrace) {
  const end = traceStart(trace) + trace.durationSec;
  const sources: TransferEvent[] = [], receipts = new Map<TransferEvent, TransferEvent>();
  const unmatched: TransferEvent[] = [], inconsistent: TransferEvent[] = [];
  const ids = new Set<string>();
  for (const row of trace.transfers ?? []) {
    if (row.kind !== "take") {
      if (row.transferId && ids.has(row.transferId)) inconsistent.push(row);
      if (row.transferId) ids.add(row.transferId);
      sources.push(row);
      continue;
    }
    const possible = sources.filter(s => !receipts.has(s) && (row.transferId ? row.transferId === s.transferId : !s.transferId)
      && s.item === row.item && (!row.place || !s.place || row.place === s.place)
      && (row.from ? s.kind === "hand" && s.agent === row.from && s.to === row.agent
        : s.kind === "leave-item" && s.spot === row.spot));
    const match = possible.length === 1 ? possible[0] : undefined;
    if (match) receipts.set(match, row);
    else if (row.transferId) inconsistent.push(row);
    else unmatched.push(row);
  }
  const records = sources.map(s => {
    const receipt = receipts.get(s);
    return { ...s, status: receipt ? "received" : "no-recorded-receipt",
      receivedBy: receipt?.agent ?? null, afterSec: receipt ? receipt.t - s.t : null, observedForSec: end - s.t };
  });
  const repeatedDeposits = records.filter((s, i) => s.kind === "leave-item" && records.slice(0, i)
    .some(p => p.kind === s.kind && p.item === s.item && p.agent === s.agent && p.place === s.place && p.t < s.t));
  const failedAttempts = trace.action.filter(a => !a.ok && (a.verb === "hand" || a.verb === "take")).map(a => ({
    agent: a.agent, clock: a.clock, place: a.place, item: a.item, verb: a.verb, result: a.result,
  }));
  return { records, unmatched, inconsistent, repeatedDeposits, failedAttempts };
}

/** Candidate moments to inspect. Exact repetition and rapid interjections can be intentional. */
export function speechContinuity(trace: BehaviorTrace) {
  const last = new Map<string, SpeechEvent>(), prior = new Map<string, SpeechEvent>();
  const repetitions = [], simultaneous = [], unintelligible = [], sameSpeakerIntervals = [];
  for (const line of trace.speech) {
    if (line.kind !== "say") continue;
    const { agent, clock, place, t, words, to } = line;
    const previous = last.get(agent);
    if (previous) {
      const timing = { agent, clock: previous.clock, place: previous.place, words: previous.words, untilNextSec: t - previous.t };
      if (t === previous.t) simultaneous.push(timing);
      sameSpeakerIntervals.push(timing);
    }
    last.set(agent, line);
    const key = [agent, line.text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim()].join("|");
    const match = prior.get(key);
    if (match) repetitions.push({ agent, clock, place, earlier: match.clock, afterSec: t - match.t, words });
    prior.set(key, line);
    if (!to || !line.line) continue;
    const heard = line.heardBy?.[to];
    if (heard !== "clear" && heard !== "partial") unintelligible.push({ agent, clock, place, to, heard: heard ?? null });
  }
  return { repetitions, simultaneous, unintelligible, sameSpeakerIntervals };
}
