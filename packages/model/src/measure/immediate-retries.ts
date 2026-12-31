import type { ActionEvent, BehaviorTrace } from "./behavior-types.ts";
import type { HandlingStep } from "./handling-rounds.ts";

// A later response can read the very same display after the clock advances.
// Compare consecutive commands from one decision. Keep the amounts private.
function balanceDisplays(trace: BehaviorTrace) {
  const steps = new Map(trace.handlingSteps?.steps.filter(s => s.kind === "balance").map(s => [s.command, s]));
  const last = new Map<string, { step: HandlingStep; result: string }>();
  const rows = [];
  let confirmed = 0, consecutive = 0, laterTick = 0;
  for (const e of trace.action) {
    const prior = last.get(e.agent);
    last.delete(e.agent);
    const step = e.seq === undefined ? undefined : steps.get(e.seq);
    if (!step || step.wake === null || step.round === null || step.round < 1 || !step.item || step.item !== e.item
      || step.agent !== e.agent || step.t !== e.t || e.outcomeSource !== "explicit" || !e.ok || e.verb !== "use"
      || !/^Your account holds -?\d+(?:\.\d+)?\.(?: Your credit card owes \d+(?:\.\d+)? of its \d+(?:\.\d+)? limit\.)?$/u.test(e.result)) continue;
    confirmed++;
    last.set(e.agent, { step, result: e.result });
    const prev = prior?.step;
    if (!prev || prev.item !== step.item || prev.session !== step.session || prev.wake !== step.wake
      || prev.round === null || prev.round + 1 !== step.round || prev.command >= step.seq || prev.tick > step.tick || prev.t > step.t) continue;
    consecutive++;
    if (prior.result !== e.result) continue;
    if (prev.tick !== step.tick) laterTick++;
    rows.push({ earlier: prev.t, t: step.t, clock: e.clock, agent: e.agent,
      first: prev.command, next: step.command, laterTick: prev.tick !== step.tick });
  }
  return { rows, summary: { confirmed, consecutive, same: rows.length, laterTick, changed: consecutive - rows.length } };
}

/** Only explicit verb records. A turn may contain several useful commands,
 * including repeated deposits of identical packages. Compare actions by the
 * same actor at one recorded time, not every pair of equal arguments. */
export function immediateRetries(trace: BehaviorTrace) {
  const last = new Map<string, ActionEvent>();
  const rows = [], refusals = [], moves = [];
  let acceptedMoves = 0, comparableMoves = 0;
  let refused = 0, comparable = 0;
  let commands = 0, hands = 0, balances = 0, open = 0, unchanged = 0;
  for (const e of trace.action) {
    if (e.outcomeSource !== "explicit") continue;
    commands++;
    if (!e.ok) {
      refused++;
      if (e.priorRefusal !== undefined) comparable++;
      if (e.priorRefusal != null && e.seq !== undefined && e.priorRefusal < e.seq)
        refusals.push({ earlier: e.t, t: e.t, clock: e.clock, agent: e.agent, verb: e.verb, first: e.priorRefusal, next: e.seq });
    }
    if (e.ok && (e.verb === "go" || e.verb === "leave")) {
      acceptedMoves++;
      if (e.priorMove !== undefined) comparableMoves++;
      if (e.priorMove != null && e.seq !== undefined && e.priorMove < e.seq)
        moves.push({ earlier: e.t, t: e.t, clock: e.clock, agent: e.agent, verb: e.verb, first: e.priorMove, next: e.seq });
    }
    const hand = e.verb === "hand";
    if (!hand && (e.verb !== "use" || e.requestedAction?.trim().toLowerCase() !== "check balance")) continue;
    if (hand) hands++;
    else balances++;
    if (!e.agent || !e.item || (hand && !e.to) || e.seq === undefined) continue;
    const key = JSON.stringify([e.agent, e.verb, e.item, e.to]);
    const previous = last.get(key);
    if (e.ok) last.set(key, e);
    if (!previous || previous.t !== e.t || previous.seq === undefined || previous.seq >= e.seq) continue;
    if (hand) {
      if (e.ok || !previous.result.startsWith("You hold out ") || !e.result.startsWith("You are already holding that out.")) continue;
      open++;
    } else {
      if (!e.ok || !e.result.startsWith("Your account holds ") || previous.result !== e.result) continue;
      unchanged++;
    }
    rows.push({ earlier: previous.t, t: e.t, clock: e.clock, agent: e.agent, first: previous.seq, next: e.seq,
      kind: hand ? "open offer" as const : "unchanged balance" as const });
  }
  const priorOffers = new Set(rows.filter(r => r.kind === "open offer").map(r => r.next));
  const alsoOpen = refusals.filter(r => priorOffers.has(r.next)).length;
  const displays = balanceDisplays(trace);
  return { rows, refusals, moves, displays: displays.rows, summary: { commands, hands, balances, open, unchanged, displays: displays.summary,
    acceptedMoves, comparableMoves, additionalMoves: moves.length,
    refused, comparable, repeatedRefusals: refusals.length, alsoOpen, resolutionSec: trace.simSecondsPerTick ?? null } };
}
