// Decoupled, data-driven behavioral evaluation engine (`noopolis.behavior-eval.v1`).
// Evaluates arbitrary YAML/JSON rule packs over the 5 canonical streams (`state`, `sense`, `action`, `mind`, `speech`)
// using 4 declarative primitives (`invariant`, `distribution`, `sequence`, `rubric`) — zero code edits per rule.
import { parse as parseYaml } from "yaml";
import { buildBehaviorTrace, renderScreenplay, type BehaviorTrace, type BehaviorTraceInput, type ScreenplaySlice } from "./behavior-trace.ts";

export type StreamName = "state" | "sense" | "action" | "mind" | "speech";
export type RuleCategory = "spatial" | "temporal" | "epistemic" | "action" | "speech" | "mind";
export type RuleSeverity = "critical" | "major" | "minor";

export type FieldMatcher =
  | string | number | boolean
  | readonly (string | number | boolean)[]
  | {
    eq?: string | number | boolean;
    ne?: string | number | boolean;
    lt?: number; lte?: number; gt?: number; gte?: number;
    in?: readonly (string | number | boolean)[];
    notIn?: readonly (string | number | boolean)[];
    matches?: string;
    notMatches?: string;
    contains?: string;
    exists?: boolean;
  };

export type WhereClause = Readonly<Record<string, FieldMatcher>>;

interface BaseRule {
  id: string;
  name: string;
  category: RuleCategory;
  severity?: RuleSeverity;
  weight?: number;
  gate?: boolean;
  source?: string;
  description?: string;
}

export interface InvariantRule extends BaseRule {
  kind: "invariant";
  stream: StreamName;
  when?: WhereClause;
  forbid?: boolean;
  require?: WhereClause;
  maxCount?: number;
  maxRate?: number;
}

export interface DistributionRule extends BaseRule {
  kind: "distribution";
  stream: StreamName;
  where?: WhereClause;
  field?: string;
  metric: "p50" | "p90" | "p95" | "mean" | "min" | "max" | "count" | "rate";
  min?: number;
  max?: number;
  minSamples?: number;
}

export interface SequenceRule extends BaseRule {
  kind: "sequence";
  trigger: { stream: StreamName; where?: WhereClause };
  expect: { stream: StreamName; where?: WhereClause };
  withinSec: number;
  direction?: "after" | "before";
  sameAgent?: boolean;
  samePlace?: boolean;
  minPassRate?: number;
  minTriggers?: number;
}

export interface RubricCriterion { id: string; name: string; weight?: number; description: string }
export interface RubricRule extends BaseRule {
  kind: "rubric";
  slice?: ScreenplaySlice;
  prompt: string;
  criteria: readonly RubricCriterion[];
  minimum?: number;
}

export type BehaviorRule = InvariantRule | DistributionRule | SequenceRule | RubricRule;

export interface BehaviorEvalPack {
  schema: "noopolis.behavior-eval.v1";
  id: string;
  name: string;
  passScore?: number;
  rules: readonly BehaviorRule[];
}

export interface RuleEvidence { clock: string; agent: string; place: string; summary: string }
export interface RuleResult {
  id: string;
  name: string;
  kind: BehaviorRule["kind"];
  category: RuleCategory;
  severity: RuleSeverity;
  gate: boolean;
  weight: number;
  status: "pass" | "fail" | "skipped";
  score: number;
  measured?: number;
  samples: number;
  violations: number;
  reason: string;
  source?: string;
  evidence: RuleEvidence[];
}

export interface PreparedRubric {
  id: string;
  name: string;
  category: RuleCategory;
  weight: number;
  minimum: number;
  prompt: string;
  criteria: readonly RubricCriterion[];
  screenplay: string;
}

export interface BehaviorEvalReport {
  packId: string;
  packName: string;
  score: number;
  grade: "A" | "B" | "C" | "D" | "F";
  passed: boolean;
  failedGates: string[];
  durationSec: number;
  counts: Record<StreamName, number>;
  byCategory: Record<string, { score: number; passed: number; failed: number; skipped: number }>;
  results: RuleResult[];
  rubrics: PreparedRubric[];
  failingMoments: { ruleId: string; category: RuleCategory; clock: string; agent: string; place: string; reason: string }[];
}

const STREAMS = new Set<StreamName>(["state", "sense", "action", "mind", "speech"]);
const CATEGORIES = new Set<RuleCategory>(["spatial", "temporal", "epistemic", "action", "speech", "mind"]);
const KINDS = new Set<BehaviorRule["kind"]>(["invariant", "distribution", "sequence", "rubric"]);

/** Parses and validates a YAML or JSON `noopolis.behavior-eval.v1` rule pack. */
export function parseBehaviorPack(text: string): BehaviorEvalPack {
  const raw: unknown = parseYaml(text);
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) throw Error("Eval pack must be a YAML/JSON object.");
  const doc = raw as Record<string, unknown>;
  if (doc.schema !== "noopolis.behavior-eval.v1") throw Error("Expected schema: noopolis.behavior-eval.v1.");
  if (typeof doc.id !== "string" || !doc.id.trim()) throw Error("Eval pack requires a non-empty id.");
  if (typeof doc.name !== "string" || !doc.name.trim()) throw Error("Eval pack requires a non-empty name.");
  if (!Array.isArray(doc.rules) || !doc.rules.length) throw Error("Eval pack requires a non-empty rules array.");
  const seen = new Set<string>();
  const rules = doc.rules.map((item, i) => {
    if (!item || typeof item !== "object" || Array.isArray(item)) throw Error(`Rule[${i}] must be an object.`);
    const r = item as Record<string, unknown>;
    if (typeof r.id !== "string" || !r.id.trim()) throw Error(`Rule[${i}] requires id.`);
    if (seen.has(r.id)) throw Error(`Duplicate rule id: ${r.id}`);
    seen.add(r.id);
    if (!KINDS.has(r.kind as BehaviorRule["kind"])) throw Error(`Rule ${r.id} has invalid kind.`);
    if (!CATEGORIES.has(r.category as RuleCategory)) throw Error(`Rule ${r.id} has invalid category.`);
    if ((r.kind === "invariant" || r.kind === "distribution") && !STREAMS.has(r.stream as StreamName)) {
      throw Error(`Rule ${r.id} has invalid stream.`);
    }
    return item as BehaviorRule;
  });
  return {
    schema: "noopolis.behavior-eval.v1",
    id: doc.id.trim(),
    name: doc.name.trim(),
    ...(typeof doc.passScore === "number" ? { passScore: doc.passScore } : {}),
    rules,
  };
}

/** Evaluates a declarative `WhereClause` against a typed stream event record. */
export function matchesWhere(row: object, where: WhereClause | undefined): boolean {
  if (!where) return true;
  const rec = row as Record<string, unknown>;
  for (const [key, cond] of Object.entries(where)) {
    const val = rec[key];
    if (Array.isArray(cond)) {
      if (!cond.includes(val as never)) return false;
      continue;
    }
    if (cond === null || typeof cond !== "object") {
      if (val !== cond) return false;
      continue;
    }
    const op = cond as Exclude<FieldMatcher, string | number | boolean | readonly unknown[]>;
    if (op.exists !== undefined && (val !== undefined && val !== "") !== op.exists) return false;
    if (op.eq !== undefined && val !== op.eq) return false;
    if (op.ne !== undefined && val === op.ne) return false;
    if (op.in !== undefined && !op.in.includes(val as never)) return false;
    if (op.notIn !== undefined && op.notIn.includes(val as never)) return false;
    if (op.lt !== undefined && !(typeof val === "number" && val < op.lt)) return false;
    if (op.lte !== undefined && !(typeof val === "number" && val <= op.lte)) return false;
    if (op.gt !== undefined && !(typeof val === "number" && val > op.gt)) return false;
    if (op.gte !== undefined && !(typeof val === "number" && val >= op.gte)) return false;
    if (op.contains !== undefined && !(typeof val === "string" && val.toLowerCase().includes(op.contains.toLowerCase()))) return false;
    if (op.matches !== undefined && !(typeof val === "string" && new RegExp(op.matches, "i").test(val))) return false;
    if (op.notMatches !== undefined && (typeof val === "string" && new RegExp(op.notMatches, "i").test(val))) return false;
  }
  return true;
}

const evidenceOf = (row: object, extra = ""): RuleEvidence => {
  const r = row as Record<string, unknown>;
  const detail = extra || String(r.text ?? r.result ?? r.activity ?? r.verb ?? "").slice(0, 140);
  return { clock: String(r.clock ?? ""), agent: String(r.agent ?? ""), place: String(r.place ?? ""), summary: detail };
};

const quantile = (sorted: readonly number[], q: number): number => {
  if (!sorted.length) return 0;
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil(sorted.length * q) - 1));
  return sorted[idx] ?? 0;
};

function evalInvariant(rule: InvariantRule, trace: BehaviorTrace): RuleResult {
  const rows = trace[rule.stream].filter((row) => matchesWhere(row, rule.when));
  const bad = rule.forbid ? rows : rule.require ? rows.filter((row) => !matchesWhere(row, rule.require)) : [];
  const total = rule.forbid ? trace[rule.stream].length : rows.length;
  const rate = total ? bad.length / total : 0;
  const maxCount = rule.maxCount ?? (rule.maxRate !== undefined ? Infinity : 0);
  const maxRate = rule.maxRate ?? (rule.maxCount !== undefined ? 1 : 0);
  const ok = bad.length <= maxCount && rate <= maxRate;
  const penalty = ok ? 0 : Math.min(100, Math.round((bad.length / Math.max(1, total)) * 200 + bad.length * 15));
  return {
    id: rule.id, name: rule.name, kind: rule.kind, category: rule.category,
    severity: rule.severity ?? "major", gate: rule.gate === true, weight: rule.weight ?? 1,
    status: ok ? "pass" : "fail", score: ok ? 100 : Math.max(0, 100 - penalty),
    measured: bad.length, samples: total, violations: bad.length,
    reason: ok ? `0 violations (${total} checked)` : `${bad.length} violation(s) (${(rate * 100).toFixed(1)}%)`,
    ...(rule.source && { source: rule.source }),
    evidence: bad.slice(0, 5).map((r) => evidenceOf(r)),
  };
}

const fieldOf = (row: object, key: string): unknown => (row as Record<string, unknown>)[key];

function evalDistribution(rule: DistributionRule, trace: BehaviorTrace): RuleResult {
  const rows = trace[rule.stream].filter((row) => matchesWhere(row, rule.where));
  const minSamples = rule.minSamples ?? 1;
  if (rule.metric !== "count" && rule.metric !== "rate" && rows.length < minSamples) {
    return {
      id: rule.id, name: rule.name, kind: rule.kind, category: rule.category,
      severity: rule.severity ?? "minor", gate: rule.gate === true, weight: rule.weight ?? 1,
      status: "skipped", score: 100, samples: rows.length, violations: 0,
      reason: `Skipped (${rows.length} < ${minSamples} samples)`, ...(rule.source && { source: rule.source }), evidence: [],
    };
  }
  const vals = rule.field ? rows.map((r) => fieldOf(r, rule.field!)).filter((v): v is number => typeof v === "number" && Number.isFinite(v) && v >= 0) : [];
  const sorted = [...vals].sort((a, b) => a - b);
  let measured = 0;
  if (rule.metric === "count") measured = rows.length;
  else if (rule.metric === "rate") measured = trace[rule.stream].length ? rows.length / trace[rule.stream].length : 0;
  else if (!sorted.length) {
    return {
      id: rule.id, name: rule.name, kind: rule.kind, category: rule.category,
      severity: rule.severity ?? "minor", gate: rule.gate === true, weight: rule.weight ?? 1,
      status: "skipped", score: 100, samples: 0, violations: 0,
      reason: "Skipped (no numeric samples)", ...(rule.source && { source: rule.source }), evidence: [],
    };
  } else if (rule.metric === "mean") measured = sorted.reduce((s, n) => s + n, 0) / sorted.length;
  else if (rule.metric === "min") measured = sorted[0]!;
  else if (rule.metric === "max") measured = sorted[sorted.length - 1]!;
  else if (rule.metric === "p50") measured = quantile(sorted, 0.5);
  else if (rule.metric === "p90") measured = quantile(sorted, 0.9);
  else measured = quantile(sorted, 0.95);

  const lowFail = rule.min !== undefined && measured < rule.min;
  const highFail = rule.max !== undefined && measured > rule.max;
  const ok = !lowFail && !highFail;
  const rounded = Math.round(measured * 100) / 100;
  const bounds = [rule.min !== undefined ? `>=${rule.min}` : "", rule.max !== undefined ? `<=${rule.max}` : ""].filter(Boolean).join(" & ");
  return {
    id: rule.id, name: rule.name, kind: rule.kind, category: rule.category,
    severity: rule.severity ?? "major", gate: rule.gate === true, weight: rule.weight ?? 1,
    status: ok ? "pass" : "fail", score: ok ? 100 : 35, measured: rounded, samples: rule.metric === "count" || rule.metric === "rate" ? rows.length : sorted.length,
    violations: ok ? 0 : 1,
    reason: `${rule.metric}=${rounded} (expected ${bounds})`,
    ...(rule.source && { source: rule.source }),
    evidence: ok ? [] : rows.slice(0, 3).map((r) => evidenceOf(r, `${rule.field ?? rule.metric}=${String(fieldOf(r, rule.field ?? "") ?? rounded)}`)),
  };
}

function evalSequence(rule: SequenceRule, trace: BehaviorTrace): RuleResult {
  const triggers = trace[rule.trigger.stream].filter((row) => matchesWhere(row, rule.trigger.where));
  const minTriggers = rule.minTriggers ?? 1;
  if (triggers.length < minTriggers) {
    return {
      id: rule.id, name: rule.name, kind: rule.kind, category: rule.category,
      severity: rule.severity ?? "major", gate: rule.gate === true, weight: rule.weight ?? 1,
      status: "skipped", score: 100, samples: triggers.length, violations: 0,
      reason: `Skipped (${triggers.length} trigger(s) observed)`, ...(rule.source && { source: rule.source }), evidence: [],
    };
  }
  const expects = trace[rule.expect.stream].filter((row) => matchesWhere(row, rule.expect.where));
  const dir = rule.direction ?? "after";
  const failed: object[] = [];
  for (const trig of triggers) {
    const tr = trig as { t: number; agent: string; place: string };
    const hit = expects.some((exp) => {
      const er = exp as { t: number; agent: string; place: string };
      if (rule.sameAgent !== false && er.agent !== tr.agent) return false;
      if (rule.samePlace && er.place !== tr.place) return false;
      const dt = dir === "after" ? er.t - tr.t : tr.t - er.t;
      return dt >= 0 && dt <= rule.withinSec;
    });
    if (!hit) failed.push(trig);
  }
  const passRate = (triggers.length - failed.length) / triggers.length;
  const target = rule.minPassRate ?? 0.8;
  const ok = passRate >= target;
  return {
    id: rule.id, name: rule.name, kind: rule.kind, category: rule.category,
    severity: rule.severity ?? "major", gate: rule.gate === true, weight: rule.weight ?? 1,
    status: ok ? "pass" : "fail", score: Math.round(passRate * 100),
    measured: Math.round(passRate * 100) / 100, samples: triggers.length, violations: failed.length,
    reason: `${triggers.length - failed.length}/${triggers.length} matched within ${rule.withinSec}s (min ${(target * 100).toFixed(0)}%)`,
    ...(rule.source && { source: rule.source }),
    evidence: failed.slice(0, 5).map((r) => evidenceOf(r)),
  };
}

/** Evaluates a declarative `BehaviorEvalPack` over a `BehaviorTrace` (or raw `BehaviorTraceInput`). */
export function evaluateBehaviorPack(pack: BehaviorEvalPack, input: BehaviorTrace | BehaviorTraceInput): BehaviorEvalReport {
  const trace = "state" in input && "speech" in input ? input : buildBehaviorTrace(input);
  const results: RuleResult[] = [];
  const rubrics: PreparedRubric[] = [];

  for (const rule of pack.rules) {
    if (rule.kind === "invariant") results.push(evalInvariant(rule, trace));
    else if (rule.kind === "distribution") results.push(evalDistribution(rule, trace));
    else if (rule.kind === "sequence") results.push(evalSequence(rule, trace));
    else {
      rubrics.push({
        id: rule.id, name: rule.name, category: rule.category,
        weight: rule.weight ?? 1, minimum: rule.minimum ?? 70,
        prompt: rule.prompt, criteria: rule.criteria,
        screenplay: renderScreenplay(trace, rule.slice),
      });
    }
  }

  let wSum = 0, wTotal = 0;
  const byCategory: BehaviorEvalReport["byCategory"] = {};
  const failedGates: string[] = [];
  const failingMoments: BehaviorEvalReport["failingMoments"] = [];

  for (const res of results) {
    const cat = byCategory[res.category] ?? { score: 0, passed: 0, failed: 0, skipped: 0 };
    if (res.status === "pass") cat.passed += 1;
    else if (res.status === "fail") cat.failed += 1;
    else cat.skipped += 1;
    byCategory[res.category] = cat;
    if (res.status !== "skipped") {
      wSum += res.score * res.weight;
      wTotal += res.weight;
    }
    if (res.gate && res.status === "fail") failedGates.push(res.id);
    if (res.status === "fail") {
      for (const ev of res.evidence.slice(0, 3)) {
        failingMoments.push({ ruleId: res.id, category: res.category, clock: ev.clock, agent: ev.agent, place: ev.place, reason: `${res.name}: ${ev.summary}` });
      }
    }
  }
  for (const [cat, stats] of Object.entries(byCategory)) {
    const catRes = results.filter((r) => r.category === cat && r.status !== "skipped");
    const cw = catRes.reduce((s, r) => s + r.weight, 0);
    stats.score = cw ? Math.round(catRes.reduce((s, r) => s + r.score * r.weight, 0) / cw) : 100;
  }

  const score = wTotal ? Math.round(wSum / wTotal) : 100;
  const grade: BehaviorEvalReport["grade"] = score >= 90 ? "A" : score >= 80 ? "B" : score >= 70 ? "C" : score >= 60 ? "D" : "F";
  const passed = failedGates.length === 0 && score >= (pack.passScore ?? 75);
  return {
    packId: pack.id, packName: pack.name, score, grade, passed, failedGates,
    durationSec: trace.durationSec,
    counts: { state: trace.state.length, sense: trace.sense.length, action: trace.action.length, mind: trace.mind.length, speech: trace.speech.length },
    byCategory, results, rubrics, failingMoments,
  };
}
