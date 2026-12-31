import { pantryPickups, storageEvidence } from "./storage-evidence.ts";
import { audienceContext, normalSpeechHearing, speakerObservation } from "./audience-context.ts";
import { requiresBothHands } from "../bundles/home-equipment.ts";
import { handlingEvidence } from "./handling-time.ts";
import { cashEvidence } from "./cash-evidence.ts";
import { deliveryEvidence } from "./delivery-evidence.ts";
import type { BehaviorTrace, SpeechEvent, TransferEvent } from "./behavior-types.ts";
import { portableEvidence } from "./portable-evidence.ts";
import { traceStart } from "./activity-evidence.ts";

/** Direct offers are held by the giver. Both participants must stay put.
 * The simulation expires these on clock-minute changes, not elapsed seconds.
 * A deposited object has neither restriction. */
function staleOffer(trace: BehaviorTrace, source: TransferEvent, take: TransferEvent) {
  if (source.kind !== "hand") return false;
  if (source.agent === take.agent || take.t < source.t || Math.floor(take.t / 60) - Math.floor(source.t / 60) > 2) return true;
  // The giver stops holding out the item when starting a two-handed
  // activity. Finishing that work cannot revive an earlier offer.
  if (trace.tasks?.some(t => t.kind === "start" && t.agent === source.agent && t.seq > source.seq && t.seq < take.seq
    && (requiresBothHands(t.prop ?? "", t.action ?? "")
      || (t.label === "use laptop desk" && !!t.toolId && t.toolId === source.itemId)))) return true;
  const start = traceStart(trace), step = trace.simSecondsPerTick;
  if (step && trace.body?.spans.some(span =>
    (span.agent === source.agent || span.agent === take.agent)
    && start + span.end * step > source.t + step && start + span.begin * step < take.t
    && (span.sleeping || span.activity === "walking" || (span.place && source.place && source.place !== span.place)))) return true;
  return trace.state.some(move => (move.agent === source.agent || move.agent === take.agent)
    && ["spot", "go", "arrive", "sleep", "wake-up"].includes(move.kind)
    && (move.t > source.t || move.t === source.t && move.seq !== undefined && move.seq > source.seq)
    && (move.t < take.t || move.t === take.t && move.seq !== undefined && move.seq < take.seq));
}

/** An item leaving someone's hands is not proof another person received it.
 * Earlier recordings have no transfer ids. Pair those only when there is a unique compatible source. */
export function transferEvidence(trace: BehaviorTrace, retrieved = pantryPickups(storageEvidence(trace))) {
  const end = traceStart(trace) + trace.durationSec;
  const sources: TransferEvent[] = [], receipts = new Map<TransferEvent, TransferEvent>();
  const unmatched: TransferEvent[] = [], inconsistent: TransferEvent[] = [];
  const ids = new Set<string>();
  const opening = new Map<string, TransferEvent>();
  for (const row of trace.transfers ?? []) {
    if (row.pantryTask) {
      if (!retrieved.has(row.seq)) inconsistent.push(row);
      continue;
    }
    if (row.openingItem) {
      if (row.kind !== "take" || row.transferId || row.from || (row.count ?? 1) !== 1 || opening.has(row.openingItem)) inconsistent.push(row);
      else opening.set(row.openingItem, row);
      continue;
    }
    if (row.kind !== "take") {
      if (row.transferId && ids.has(row.transferId)) inconsistent.push(row);
      if (row.transferId) ids.add(row.transferId);
      sources.push(row);
      continue;
    }
    const possible = sources.filter(s => !receipts.has(s) && (row.transferId ? row.transferId === s.transferId : !s.transferId)
      && s.forAgent === row.forAgent && s.itemId === row.itemId && (s.count ?? 1) === (row.count ?? 1) && s.item === row.item && (!row.place || !s.place || row.place === s.place)
      && (row.from ? s.kind === "hand" && s.agent === row.from && s.to === row.agent
        : s.kind === "leave-item" && s.spot === row.spot) && !staleOffer(trace, s, row));
    const match = possible.length === 1 ? possible[0] : undefined;
    if (match) receipts.set(match, row);
    else if (row.transferId) inconsistent.push(row);
    else unmatched.push(row);
  }
  const { invalid, ...deliveries } = deliveryEvidence(trace, receipts, retrieved);
  for (const event of invalid) if (!inconsistent.includes(event)) inconsistent.push(event);
  for (const [source, take] of receipts) if (invalid.has(source) || invalid.has(take)) receipts.delete(source);
  const records = sources.map(s => {
    const receipt = receipts.get(s);
    return { ...s, status: receipt ? "received" : "no-recorded-receipt",
      receivedBy: receipt?.agent ?? null, receiptSeq: receipt?.seq ?? null, afterSec: receipt ? receipt.t - s.t : null, observedForSec: end - s.t };
  });
  const repeatedDeposits = records.filter((s, i) => s.kind === "leave-item" && records.slice(0, i)
    .some(p => p.kind === s.kind && p.item === s.item && p.agent === s.agent && p.place === s.place && p.t < s.t));
  const repeatedOffers = records.flatMap((s, i) => {
    if (s.kind !== "hand") return [];
    const earlier = records.slice(0, i).findLast(p => p.kind === s.kind && p.item === s.item && p.to === s.to
      && p.agent === s.agent && p.place === s.place && (p.afterSec === null || p.t + p.afterSec > s.t));
    return earlier ? [{ ...s, firstClock: earlier.clock, renewalSec: s.t - earlier.t }] : [];
  });
  const failedAttempts = trace.action.filter(a => !a.ok && (a.verb === "hand" || a.verb === "take")).map(a => ({
    agent: a.agent, clock: a.clock, place: a.place, item: a.item, verb: a.verb, result: a.result,
  }));
  return { records, deliveries, handling: handlingEvidence(trace), cash: cashEvidence(trace), portable: portableEvidence(trace), openingPickups: [...opening.values()], unmatched, inconsistent, repeatedDeposits, repeatedOffers, failedAttempts };
}

/** Candidate moments to inspect. Exact repetition and rapid interjections can be intentional. */
export function speechContinuity(trace: BehaviorTrace, links: ReadonlyMap<string, readonly string[]>) {
  const last = new Map<string, SpeechEvent>(), prior = new Map<string, SpeechEvent>();
  const repetitions = [], simultaneous = [], unintelligible = [], sameSpeakerIntervals = [];
  const normalHearing = { clear: 0, partialOnly: 0, voiceOnly: 0, unheard: 0, unknown: 0 };
  const speakerRange = { nearby: { ...normalHearing }, none: { ...normalHearing }, unknown: { ...normalHearing } };
  const noWords = [], unfinished = [], afterUnheard = [];
  for (const line of trace.speech) {
    if (line.kind !== "say") continue;
    const { agent, clock, place, t, words, to } = line;
    const band = normalSpeechHearing(line);
    if (band === "unfinished") unfinished.push({ agent, clock, t, place });
    else if (band) {
      normalHearing[band]++;
      const notice = speakerObservation(trace, line);
      speakerRange[notice][band]++;
      if (band === "voiceOnly" || band === "unheard") noWords.push({ agent, clock, t, place, band, to: to ?? null,
        faint: line.heardGist, line: line.line, notice, ...audienceContext(trace, line, links, notice) });
    }
    const previous = last.get(agent);
    if (previous) {
      if (normalSpeechHearing(previous) === "unheard" && t >= previous.t && t - previous.t <= 180
        && (t > previous.t || (line.seq ?? 0) > (previous.seq ?? 0))) {
        afterUnheard.push({ earlier: previous.t, t, agent, clock, gap: t - previous.t, band,
          sameWords: line.text.trim() === previous.text.trim(), samePlace: place && previous.place ? previous.place === place : null,
          previousLine: previous.line, line: line.line, sameTarget: to && previous.to ? previous.to === to : null });
      }
      const timing = { agent, clock: previous.clock, place: previous.place, words: previous.words, untilNextSec: t - previous.t };
      if (t === previous.t) simultaneous.push(timing);
      sameSpeakerIntervals.push({ ...timing, earlier: previous.t, t });
    }
    last.set(agent, line);
    const key = [agent, line.text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim()].join("|");
    const match = prior.get(key);
    if (match) repetitions.push({ agent, clock, place, earlier: match.clock, afterSec: t - match.t, words });
    prior.set(key, line);
    if (!to || !line.line) continue;
    const heard = line.heardBy?.[to];
    if (heard !== "clear" && heard !== "partial" && heard !== "pending") unintelligible.push({ agent, clock, place, to, heard: heard ?? null });
  }
  return { repetitions, simultaneous, unintelligible, sameSpeakerIntervals, normalHearing, speakerRange, noWords, unfinished, afterUnheard };
}


/** Reviewers flagged dense back-and-forth. These are screening observations, not measured rates or expected replies. */
export function reciprocalTurns(trace: BehaviorTrace) {
  const previous = new Map<string, SpeechEvent>();
  const pairs = [];
  for (const line of trace.speech) {
    if (line.kind !== "say" || !line.place) continue;
    const prior = previous.get(line.place);
    previous.set(line.place, line);
    if (!prior || prior.agent === line.agent || line.to !== prior.agent || prior.to !== line.agent || line.t - prior.t > 30) continue;
    const seconds = line.t - prior.t;
    pairs.push({ clock: prior.clock, agent: prior.agent, to: line.agent, place: line.place, words: prior.words, seconds,
      requiredWpm: seconds > 0 ? Math.round(60 * prior.words / seconds) : null,
      wouldExceed240: prior.words > 4 * seconds, received: prior.heardBy?.[line.agent] ?? null });
  }
  return { samples: pairs.length, wouldExceed240: pairs.filter(p => p.wouldExceed240), tied: pairs.filter(p => p.seconds === 0).length };
}
