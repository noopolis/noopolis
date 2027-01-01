import type { BehaviorTrace, HandlingMoment, HandlingStep } from "./behavior-types.ts";
import type { MeasureWorldEvent } from "./measure-types.ts";

type Kind = HandlingStep["kind"];

function effect(e: MeasureWorldEvent): Kind | undefined {
  if (e.kind === "hand" || e.kind === "take" || e.kind === "leave-item" || e.kind === "pick" || e.kind === "return-item"
    || e.kind === "balance") return e.kind;
  if (e.kind === "bank" && e.to === "person" && typeof e.action === "string" && /^transfer\s+\d+\s+to\s+\S/iu.test(e.action)) return "transfer";
}

// A reservation is picked up by using the till. Every other product comes off a shelf with take.
const useActions = { balance: /^check balance$/iu, transfer: /^transfer\s+\d+\s+to\s+\S/iu, pick: /collect|reserved|put by|set aside/iu };

function matches(kind: Kind, e: MeasureWorldEvent) {
  if (e.ok !== true) return false;
  if (kind === "take") return e.verb === "take";
  if (kind === "pick" && e.verb === "take") return true;
  if (kind === "hand" || kind === "leave-item" || kind === "return-item") return e.verb === "hand";
  if (e.verb !== "use" || !e.params || typeof e.params !== "object" || !("action" in e.params)) return false;
  const action = e.params.action;
  return typeof action === "string" && useActions[kind].test(action.trim());
}

/** Count the effects even when their commands are missing. Only pair a single
 * effect with the next successful matching receipt for that actor and tick.
 * A wake, decision boundary, reset or unrelated command breaks the link. */
export function handlingIndex() {
  const evidence: NonNullable<BehaviorTrace["handlingSteps"]> = { recorded: 0, steps: [], withdrawn: [] };
  const pending = new Map<string, Omit<HandlingStep, "round" | "command"> | null>();
  const wakes = new Map<string, number>();
  let session = 0, previous = -1;

  function observe(e: MeasureWorldEvent, m: HandlingMoment) {
    const { agent, seq } = m;
    const tick = typeof e.tick === "number" && Number.isSafeInteger(e.tick) && e.tick >= 0 ? e.tick : undefined;
    if (e.kind === "session" || (tick !== undefined && tick < previous)) {
      wakes.clear();
      pending.clear();
      previous = -1;
      session++;
    }
    if (tick !== undefined) {
      if (tick !== previous) pending.clear();
      previous = tick;
    }
    if (!agent) return;
    if (e.kind === "wake" || e.kind === "decided") {
      pending.delete(agent);
      if (e.kind === "wake") wakes.set(agent, seq);
      else wakes.delete(agent);
      return;
    }
    if (e.kind === "withdraw-offer" && tick !== undefined) evidence.withdrawn.push({ agent, session, tick });
    const kind = effect(e);
    if (kind) {
      evidence.recorded++;
      const item = kind === "balance" || kind === "transfer" ? e.thing : e.item;
      pending.set(agent, tick === undefined || pending.has(agent) ? null : {
        ...m, session, tick, kind, wake: wakes.get(agent) ?? null, item: typeof item === "string" ? item : "",
      });
    } else if (e.kind === "verb") {
      const step = pending.get(agent);
      pending.delete(agent);
      if (!step || step.tick !== tick || !matches(step.kind, e)) return;
      const round = typeof e.round === "number" && Number.isSafeInteger(e.round) && e.round >= 0 ? e.round : null;
      evidence.steps.push({ ...step, command: seq, round });
    }
  }
  return { observe, evidence };
}

function relation(previous: HandlingStep, next: HandlingStep) {
  if (previous.wake === null || next.wake === null) return "unknown";
  if (previous.wake !== next.wake) return "newWake";
  if (previous.round === null || next.round === null || previous.round > next.round) return "unknown";
  return next.round === previous.round ? "sameRound" : "newRound";
}

/** Human activity labels can overlap. A pile of items can move together.
 * Keep sequential feedback, same-response tools and separate decisions distinct.
 * One command can draw an offered object back and take another. That is one
 * action. Count the withdrawn object beside it. */
export function handlingRounds(trace: BehaviorTrace) {
  const { recorded, steps, withdrawn } = trace.handlingSteps ?? { recorded: 0, steps: [], withdrawn: [] };
  const resolutionSec = trace.simSecondsPerTick ?? null;
  const bins = new Map<string, HandlingStep[]>(), previous = new Map<string, HandlingStep>();
  const adjacent = [], second = (e: (typeof withdrawn)[number]) => JSON.stringify([e.session, e.agent, e.tick]);
  for (const step of steps) {
    const key = second(step);
    const bin = bins.get(key) ?? [];
    bin.push(step);
    bins.set(key, bin);
    const last = previous.get(step.agent);
    if (resolutionSec === 1 && last && last.session === step.session && step.tick === last.tick + 1 && step.t === last.t + 1)
      adjacent.push({ agent: step.agent, earlier: last.t, t: step.t, first: last.seq, next: step.seq, link: relation(last, step) });
    previous.set(step.agent, step);
  }
  const links = { newRound: 0, sameRound: 0, newWake: 0, unknown: 0 };
  const rows = [];
  for (const group of bins.values()) {
    const first = group[0];
    if (!first || group.length < 2) continue;
    const transitions = group.slice(1).map((step, i) => {
      const prior = group[i];
      const link = prior ? relation(prior, step) : "unknown";
      links[link]++;
      return link;
    });
    rows.push({ earlier: first.t, t: first.t, clock: first.clock, agent: first.agent, steps: group, transitions });
  }
  return { rows, adjacent, summary: { recorded, confirmed: steps.length, bins: bins.size, multiple: rows.length,
    extra: steps.length - bins.size, ...links, adjacent: adjacent.length,
    withdrawn: withdrawn.length, withdrawnBeside: withdrawn.filter(e => bins.has(second(e))).length, resolutionSec } };
}
