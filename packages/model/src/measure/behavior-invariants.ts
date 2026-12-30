import { checkoutEvidence } from "./checkout-evidence.ts";
// Whole-run measures a single-row filter cannot express: failure rates, stillness, room hops and System 2 share.
// Eval packs name them as a distribution rule's `metric`.
import { promptEvidence } from "./hearing-evidence.ts";
import { textEvidence } from "./text-evidence.ts";
import type { BehaviorTrace } from "./behavior-types.ts";
import { activityEvidence, ATTEMPT_VERBS, awakeIdleGaps } from "./activity-evidence.ts";

import { portionEvidence } from "./portion-evidence.ts";
import { storageEvidence } from "./storage-evidence.ts";
import { embodimentAudit } from "./embodiment-audit.ts";
import { transferEvidence } from "./interaction-continuity.ts";
import { addressedDelivery, decisionEvidence, questionDelivery } from "./behavior-audit.ts";

/** Unknown hearing cannot pass or fail a rule about whether anyone caught words.
 * A confirmed word-level receipt from another listener still resolves that question. */
export function observedForInvariant(rule: { when?: object; require?: object }, row: object) {
  if (!(rule.require && "isSolo" in rule.require) && !(rule.when && "isSolo" in rule.when)) return true;
  return !("hearingUnknown" in row && row.hearingUnknown && "heardClear" in row && !row.heardClear
    && "heardPartial" in row && !row.heardPartial);
}

export interface MetricOptions {
  min?: number;
  max?: number;
  /** `no-ultrafast-room-teleport`: the shortest believable time between two room changes. */
  windowSec?: number;
  /** `max-awake-idle-gap`: runs shorter than this say nothing about stillness. */
  minDurationSec?: number;
  /** `s2-rate-healthy`: the least share of System 2 among deliberations, once there are `minShareSamples`. */
  minShare?: number;
  minShareSamples?: number;
}

export interface MetricReading {
  ok: boolean;
  measured: number;
  samples: number;
  violations: number;
  reason: string;
  evidence: { clock: string; agent: string; place: string; summary: string }[];
  /** Score of a passing reading that still found something; 100 when absent. */
  score?: number;
  /** Set when the run holds nothing to judge. */
  noEvidence?: string;
}

const round = (n: number, digits = 2): number => Number(n.toFixed(digits));
const none = (why: string): MetricReading => ({ ok: true, measured: 0, samples: 0, violations: 0, reason: why, evidence: [], noEvidence: why });

function verbFailureRate(trace: BehaviorTrace, { max = 0.12 }: MetricOptions): MetricReading {
  const tried = trace.action.filter((a) => ATTEMPT_VERBS.has(a.verb)), failed = tried.filter((a) => !a.ok);
  if (!tried.length) return none("no verbs attempted");
  const rate = failed.length / tried.length;
  return {
    ok: rate <= max, measured: round(rate, 4), samples: tried.length, violations: failed.length, score: Math.round(100 * (1 - rate)),
    reason: `${failed.length}/${tried.length} verbs failed (${(rate * 100).toFixed(1)}%, max ${(max * 100).toFixed(0)}%)`,
    evidence: failed.map((a) => ({ clock: a.clock, agent: a.agent, place: a.place, summary: `${a.verb} ${a.item || a.to}: ${a.result}`.slice(0, 140) })),
  };
}

const ROOMS: readonly [RegExp, string][] = [[/^bed/, "bedroom"], [/^(?:bath|toilet)/, "bathroom"], [/^(?:kitchen|dining table)/, "kitchen"],
  [/^(?:living|sofa|balcony|window|sewing)/, "living room"]];
/** Furniture counts as the room it stands in, so walking from the kitchen to its table is no room change. */
const roomNamed = (spot: string): string => {
  const clean = spot.trim().toLowerCase().replace(/^the\s+/, "");
  return ROOMS.find(([pattern]) => pattern.test(clean))?.[1] ?? clean;
};

function ultrafastRoomChanges(trace: BehaviorTrace, { max = 0, windowSec = 10 }: MetricOptions): MetricReading {
  const last = new Map<string, { t: number; place: string; room: string }>();
  const evidence: MetricReading["evidence"] = [];
  let samples = 0;
  for (const s of trace.state) {
    if (s.kind === "go" || s.kind === "arrive") last.delete(s.agent);
    if (s.kind !== "spot" || s.initial || s.place.startsWith("passing:")) continue;
    samples += 1;
    const room = roomNamed(s.spot), prev = last.get(s.agent);
    if (prev && prev.place === s.place && prev.room !== room && s.t - prev.t <= windowSec) {
      evidence.push({ clock: s.clock, agent: s.agent, place: s.place, summary: `${prev.room} to ${room} in ${s.t - prev.t}s` });
    }
    last.set(s.agent, { t: s.t, place: s.place, room });
  }
  if (!samples) return none("no indoor moves");
  return {
    ok: evidence.length <= max, measured: evidence.length, samples, violations: evidence.length, evidence,
    reason: `${evidence.length} room change(s) within ${windowSec}s of the last (${samples} moves checked, max ${max})`,
  };
}

function maxAwakeIdleGap(trace: BehaviorTrace, { max = 660, minDurationSec = 720 }: MetricOptions): MetricReading {
  if (trace.durationSec < minDurationSec) return none(`run of ${trace.durationSec}s is shorter than ${minDurationSec}s`);
  const gaps = awakeIdleGaps(trace), over = gaps.filter((gap) => gap.seconds > max);
  if (!gaps.length) return none("nobody seen awake");
  const worst = gaps[0]?.seconds ?? 0;
  return {
    ok: !over.length, measured: worst, samples: gaps.length, violations: over.length,
    reason: `longest awake gap without observed activity ${worst}s (max ${max}s)${over.length ? `, ${over.length} agent(s) over: ${over.map((gap) => `${gap.agent} ${gap.seconds}s`).join(", ")}` : ""}`,
    evidence: over.map((gap) => ({ clock: gap.clock, agent: gap.agent, place: gap.place, summary: `awake without observed activity for ${gap.seconds}s` })),
  };
}

function s2RateHealthy(trace: BehaviorTrace, { min = 1, max = Infinity, minShare = 0.04, minShareSamples = 20 }: MetricOptions): MetricReading {
  const all = trace.mind.filter((m) => m.kind === "deliberation"), deep = all.filter((m) => (m.mode || "s2") === "s2").length;
  if (!all.length) return none("no deliberations recorded");
  const share = all.length ? deep / all.length : 0, judged = all.length >= minShareSamples;
  const problems = [
    ...(deep < min ? [`fewer than ${min}`] : []), ...(deep > max ? [`more than ${max}`] : []),
    ...(judged && share < minShare ? [`share under ${(minShare * 100).toFixed(0)}%`] : []),
  ];
  return {
    ok: !problems.length, measured: round(share, 4), samples: all.length, violations: problems.length, evidence: [],
    reason: `${deep}/${all.length} deliberations in System 2 (${(share * 100).toFixed(2)}%)${problems.length ? ": " + problems.join(", ") : ""}`,
  };
}

function integrity(samples: number, evidence: MetricReading["evidence"], label: string): MetricReading {
  if (!samples) return none("no " + label + " with sufficient evidence");
  return { ok: !evidence.length, measured: evidence.length, samples, violations: evidence.length, evidence,
    reason: `${evidence.length} violation(s) in ${samples} ${label}` };
}

function taskIntegrity(trace: BehaviorTrace): MetricReading {
  const { records, errors } = activityEvidence(trace);
  const samples = records.filter(t => t.taskId && (t.status === "completed" || t.status === "interrupted")).length;
  const issues = errors.map(t => ({ clock: t.clock, agent: t.agent, place: t.place, summary: `${t.taskId} ${t.kind} ${t.label} — ${t.issue}` }));
  issues.push(...storageEvidence(trace).errors, ...portionEvidence(trace).errors);
  return integrity(Math.max(samples, issues.length), issues, "tracked tasks");
}

function turnIntegrity(trace: BehaviorTrace): MetricReading {
  const turns = decisionEvidence(trace).filter(t => t.explicit || t.outcome === "empty" ||
    (t.outcome === "missing" && trace.mind.some(m => m.outcome)));
  const failures = turns.filter(t => ["empty", "missing", "no-action", "error", "inconsistent"].includes(t.outcome));
  return integrity(turns.length, failures.map(t => ({ ...t, summary: t.outcome })), "recorded decisions");
}

function deliveryIntegrity(trace: BehaviorTrace, onlyQuestions: boolean): MetricReading {
  const prompts = promptEvidence(trace);
  const asked = (onlyQuestions ? questionDelivery(trace) : addressedDelivery(trace, prompts)).filter(t =>
    t.status === "omitted" || t.status === "presented" || t.status === "wrong-content");
  const absent = asked.filter(t => t.status === "omitted").map(t => ({ ...t,
    summary: `${t.line} heard by ${t.to} but absent from their prompts` }));
  const errors = onlyQuestions ? prompts.errors.filter(e => asked.some(a => e.agent === a.to && e.summary.startsWith(a.line + " "))) : prompts.errors;
  const checks = onlyQuestions ? asked.length : Math.max(asked.length, prompts.verified + errors.length + absent.length);
  return integrity(Math.max(checks, errors.length + absent.length), [...absent, ...errors],
    onlyQuestions ? "audible addressed questions with a later prompt" : "speech deliveries checked against prompt wording");
}

function transferIntegrity(trace: BehaviorTrace): MetricReading {
  const { records, inconsistent, portable, deliveries, cash } = transferEvidence(trace);
  const receipts = records.filter(r => r.transferId && r.status === "received");
  const violations = inconsistent.map(r => ({ ...r,
    summary: `${r.transferId} — duplicate, mismatched or unavailable transfer` }));
  const errors = [...violations, ...portable.errors, ...deliveries.errors, ...cash.errors];
  return integrity(Math.max(receipts.length + inconsistent.length + portable.checked + deliveries.checked + cash.checked, errors.length), errors, "identified transfers and custody checks");
}

export const TRACE_METRICS = {
  "text-integrity": (trace: BehaviorTrace) => {
    const { checked, errors, timing } = textEvidence(trace);
    return integrity(Math.max(checked + timing.checked, errors.length), errors, "matched texts with drafts or first presentations");
  },
  "checkout-integrity": (trace: BehaviorTrace) => {
    const { attempts, errors } = checkoutEvidence(trace);
    return integrity(Math.max(attempts.length, errors.length), errors, "recorded checkouts");
  },
  "transfer-integrity": transferIntegrity,
  "task-integrity": taskIntegrity,
  "turn-integrity": turnIntegrity,
  "question-delivery": (trace: BehaviorTrace) => deliveryIntegrity(trace, true),
  "addressed-delivery": (trace: BehaviorTrace) => deliveryIntegrity(trace, false),
  "body-consistency": (trace: BehaviorTrace) => {
    const { checked, errors } = embodimentAudit(trace);
    return integrity(Math.max(checked, errors.length), errors, "body and modeled timing observations");
  },
  "verb-failure-rate": verbFailureRate,
  "no-ultrafast-room-teleport": ultrafastRoomChanges,
  "max-awake-idle-gap": maxAwakeIdleGap,
  "s2-rate-healthy": s2RateHealthy,
} as const;
export type TraceMetric = keyof typeof TRACE_METRICS;
export const isTraceMetric = (metric: unknown): metric is TraceMetric => typeof metric === "string" && Object.hasOwn(TRACE_METRICS, metric);
