// Runs a What if branch on the simulation engine: arm A (the design as it is), arm B (one changed input) and, for the
// first trial, a control arm that repeats A unchanged, which must match A tick for tick. Every arm steps from tick 0
// with the same seed on an engine of its own (in browsers its own worker), so no arm sees another's state and the
// history before the moment is replayed, never assumed. The live run is not touched.
import type { RoadChange } from "@noopolis/model";
import { compareArms, type BranchComparison } from "./branch-compare.ts";
import { rainFrom } from "./branch-input.ts";
import { armCredits, MAX_TRIALS, trialSeed, type ArmCredit, type BranchPlan } from "./branch-plan.ts";
import { clipSales, compareSales, type ArmSales, type LiveMoney, type SalesComparison } from "./branch-sales.ts";
import { passingRecord, type ArmPassingRecord } from "./branch-passing.ts";
import { layoutDoor, traceArm, type ArmReading, type ArmTrace } from "./branch-trace.ts";
import type { LiveSession, LiveStep, SessionInput, SimEvent } from "./live-types.ts";

export interface BranchEngine { createSession(input: SessionInput): LiveSession }

export interface BranchArms {
  a: SessionInput;
  b: SessionInput;
  /** Arm B's engine changes at the moment. */
  roads: readonly RoadChange[];
  staffA: readonly string[];
  staffB: readonly string[];
  /** Each arm's money spec, for a runner that settles sales (opaque here); absent: money is not measured. */
  salesA?: unknown;
  salesB?: unknown;
  /** The paused run's money at the moment, which every arm opens on; money is measured only with it. */
  money?: LiveMoney;
}

export interface BranchTrial {
  seed: string | undefined;
  comparison: BranchComparison;
  sales?: { a: ArmSales; b: ArmSales; comparison: SalesComparison };
  /** Each arm's observations at the watched place over the ticks both arms reached, for the Instruments to read. */
  readings: { a: ArmReading[]; b: ArmReading[] };
  /** Each arm's bulletin events up to the last tick both reached, earlier ones included, so a bulletin sent before the
   *  moment is known as inherited. */
  transmissions: { a: SimEvent[]; b: SimEvent[] };
  /** Each arm's door and who came near it, for passers-by (branch-passing.ts); absent in fixtures that predate it. */
  passing?: { a: ArmPassingRecord; b: ArmPassingRecord };
}

export interface BranchResult {
  plan: BranchPlan;
  trials: BranchTrial[];
  /** The control arm repeated arm A of the first trial: whether every tick matched, and over how many ticks. */
  control: { identical: boolean; ticks: number; sameSales?: boolean };
  /** Ticks stepped over all arms and the time they took. */
  ticks: number;
  ms: number;
  /** Whether arm A rebuilt the paused run's exact frame at the moment; unchecked when the page had no frame to hold. */
  moment: "same" | "differs" | "unchecked";
  /** Why the branch cannot stand for the paused run, so no result is shown; absent when it can. */
  refused?: string;
}

/** What the paused run shows at the moment, to check arm A against: its tick and its frame's `momentDigest`. */
export interface LiveMoment { tick: number; digest: string }

export interface BranchProgress { arm: string; trial: number; tick: number; of: number }

export function runArm(engine: BranchEngine, input: SessionInput, plan: BranchPlan, staff: readonly string[], roads: readonly RoadChange[],
  progress: (tick: number) => void, observe?: (step: LiveStep) => void): ArmTrace {
  const session = engine.createSession(input);
  if (roads.length) session.scheduleNavigation([...roads]);
  const door = layoutDoor(input, plan.place);
  const trace = traceArm({ place: plan.place, staff: new Set(staff), from: plan.at, ...(input.minutesPerTick !== undefined && { tickMinutes: input.minutesPerTick }), ...(door && { door }) });
  const end = plan.at + plan.window;
  while (!session.done && session.tick < end) {
    const step = session.step();
    trace.add(step);
    observe?.(step);
    if (step.frame.tick % 200 === 0) progress(step.frame.tick);
  }
  return trace.trace();
}

const sameDigests = (a: ArmTrace, b: ArmTrace): boolean => a.digests.length === b.digests.length && a.digests.every((digest, i) => digest === b.digests[i]);

/** One arm to run: which trial, which arm, its seeded input, staff and engine changes. */
export interface ArmJob { trial: number; arm: "A" | "control" | "B"; input: SessionInput; staff: readonly string[]; roads: readonly RoadChange[]; sales?: unknown; money?: LiveMoney; credits?: ArmCredit[] }

/** Every arm a branch runs, in order: per trial A then B, and the control after the first trial's A. */
export function armJobs(arms: BranchArms, plan: BranchPlan): ArmJob[] {
  const jobs: ArmJob[] = [];
  const b = withWeather(arms, plan);
  for (let trial = 0; trial < Math.min(MAX_TRIALS, Math.max(1, plan.trials)); trial++) {
    const seed = trialSeed(arms.a.seed, trial);
    const seeded = (input: SessionInput): SessionInput => (seed === undefined ? input : { ...input, seed });
    const money = arms.money && { money: arms.money };
    const credit = (arm: ArmJob["arm"]): { credits?: ArmCredit[] } => {
      const credits = armCredits(plan, arm, arms.a.minutesPerTick ?? 1 / 60);
      return credits.length ? { credits } : {};
    };
    const asIs = { input: seeded(arms.a), staff: arms.staffA, roads: [] as RoadChange[], ...(arms.salesA !== undefined && money && { sales: arms.salesA, ...money }) };
    const changed = { input: seeded(b), staff: arms.staffB, roads: arms.roads, ...(arms.salesB !== undefined && money && { sales: arms.salesB, ...money }) };
    // The change goes to the arm the plan names; the control repeats arm A, whichever that is.
    const [a, other] = plan.changed === "A" ? [changed, asIs] : [asIs, changed];
    const withCredits = (job: typeof a, arm: ArmJob["arm"]) => ({ ...job, ...(job.sales !== undefined && credit(arm)) });
    jobs.push({ trial, arm: "A", ...withCredits(a, "A") });
    if (trial === 0) jobs.push({ trial, arm: "control", ...withCredits(a, "control") });
    jobs.push({ trial, arm: "B", ...withCredits(other, "B") });
  }
  return jobs;
}

/** Arm B's input with its weather change, from the first tick after the moment plus its delay. */
function withWeather(arms: BranchArms, plan: BranchPlan): SessionInput {
  if (plan.change.kind !== "weather") return arms.b;
  const tick = plan.at + 1 + Math.round(plan.change.after / (arms.a.minutesPerTick ?? 1 / 60));
  const world = rainFrom(arms.b.world, tick);
  if (world === undefined) throw Error("This design's weather is not the climate model, so a branch cannot make it rain. Set the weather to a climate in the session settings.");
  return { ...arms.b, world };
}

/** The branch's result from its jobs' traces, in `armJobs` order, checked against the paused run's `live` moment. */
export function branchResult(plan: BranchPlan, jobs: readonly ArmJob[], traces: readonly ArmTrace[], ms: number, live?: LiveMoment): BranchResult {
  const find = (trial: number, arm: ArmJob["arm"]): ArmTrace | undefined => traces[jobs.findIndex((job) => job.trial === trial && job.arm === arm)];
  const trials: BranchTrial[] = [];
  for (let trial = 0; trial < Math.min(MAX_TRIALS, Math.max(1, plan.trials)); trial++) {
    const a = find(trial, "A"), b = find(trial, "B");
    if (!a || !b) continue;
    const comparison = compareArms(a, b, plan.at, plan.window), end = plan.at + comparison.coverage.shared;
    const sales = a.sales && b.sales && { a: clipSales(a.sales, end), b: clipSales(b.sales, end) };
    const matched = (trace: ArmTrace): ArmReading[] => trace.readings.filter((reading) => reading.tick >= plan.at && reading.tick < end);
    const sent = (trace: ArmTrace): SimEvent[] => trace.transmissions.filter((event) => (event.payload.tick ?? 0) < end);
    trials.push({ seed: jobs.find((job) => job.trial === trial)?.input.seed, comparison, readings: { a: matched(a), b: matched(b) }, transmissions: { a: sent(a), b: sent(b) },
      passing: { a: passingRecord(a, end), b: passingRecord(b, end) },
      ...(sales && { sales: { ...sales, comparison: compareSales(sales.a, sales.b, plan.place) } }) });
  }
  const a = find(0, "A"), again = find(0, "control");
  const sameSales = a?.sales && again?.sales && JSON.stringify(a.sales) === JSON.stringify(again.sales);
  // The control holds only when it ran the whole window and repeated A on every tick of it.
  const covered = !!again && again.digests.length >= plan.at + plan.window;
  const moment = !live ? "unchecked" : a?.moment === live.digest && live.tick === plan.at ? "same" : "differs";
  const reached = trials.find((t) => !t.comparison.sameHistory);
  const refused = moment === "differs" ? "Arm A did not rebuild the paused run at tick " + plan.at + ": someone stands elsewhere in it, so neither arm stands for this run."
    : reached ? "Arm B's change reached before the moment (tick " + (reached.comparison.divergedBefore ?? plan.at) + "), so the arms do not share the run's history."
    : undefined;
  return { plan, trials, control: { identical: covered && !!a && !!again && sameDigests(a, again), ticks: again?.digests.length ?? 0, ...(sameSales !== undefined && { sameSales }) },
    ticks: traces.reduce((sum, trace) => sum + trace.digests.length, 0), ms, moment, ...(refused && { refused }) };
}

/** Runs every arm in turn, each on a fresh engine from `engine()`. */
export function runBranch(engine: () => BranchEngine, arms: BranchArms, plan: BranchPlan, onProgress: (progress: BranchProgress) => void = () => undefined,
  clock: () => number = () => Date.now()): BranchResult {
  const started = clock(), jobs = armJobs(arms, plan), of = plan.at + plan.window;
  const traces = jobs.map((job) => runArm(engine(), job.input, plan, job.staff, job.roads, (tick) => onProgress({ arm: job.arm, trial: job.trial, tick, of })));
  return branchResult(plan, jobs, traces, clock() - started);
}
