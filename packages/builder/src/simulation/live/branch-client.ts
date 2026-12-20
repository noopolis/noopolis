// Runs a What if branch in the browser: each arm in a worker of its own (two at a time), then the comparison. The
// live session, its worker and its recording are never touched, so the original run stays exactly as it was. The page
// hands in the arm worker (scripts/branch-arm-worker.ts) and, to measure money, each arm design's money spec.
import type { Society } from "@noopolis/model";
import { armJobs, branchResult, type ArmJob, type BranchProgress, type BranchResult } from "./branch-arms.ts";
import { branchDesign, branchRoads, placeStaff, momentMinute, type BranchPlan } from "./branch-plan.ts";
import type { ArmTrace } from "./branch-trace.ts";
import { compileSession } from "./session-compiler.ts";

type ArmReply = { type: "progress"; tick: number } | { type: "trace"; trace: ArmTrace } | { type: "error"; message: string };

export interface BranchRun { result: Promise<BranchResult>; cancel(): void }

const PARALLEL = 2;

export interface BranchOptions {
  /** Starts one arm worker. */
  worker(arm: string): Worker;
  /** The people arm B adds to the watched place's staff. */
  extraStaff?: readonly string[];
  /** How long after the moment the arms run, in clock minutes; the compiled clock turns it into ticks. */
  windowMinutes?: number;
  /** An arm's money spec for the arm worker, from the saved design and, for arm B, its changed design; absent, money
   *  is not measured. */
  salesOf?(saved: Society, changed?: Society): unknown;
}

function runArmInWorker(job: ArmJob, plan: BranchPlan, progress: (tick: number) => void, workers: Map<Worker, (error: Error) => void>, spawn: (arm: string) => Worker): Promise<ArmTrace> {
  return new Promise((resolve, reject) => {
    const worker = spawn(job.arm);
    workers.set(worker, (error) => { worker.terminate(); reject(error); });
    const done = (): void => { worker.terminate(); workers.delete(worker); };
    worker.onerror = (event) => { done(); reject(new Error(event.message || "An arm could not run.")); };
    worker.onmessage = ({ data }: MessageEvent<ArmReply>) => {
      if (data.type === "progress") progress(data.tick);
      else if (data.type === "trace") { done(); resolve(data.trace); }
      else { done(); reject(new Error(data.message)); }
    };
    worker.postMessage({ type: "arm", job, plan });
  });
}

/** Compiles both arms from `society` (the design as saved) and runs them. */
export function startBranch(society: Society, asked: BranchPlan, onProgress: (progress: BranchProgress) => void, options: BranchOptions): BranchRun {
  const { extraStaff = [], windowMinutes, salesOf } = options;
  const workers = new Map<Worker, (error: Error) => void>();
  let cancelled = false;
  const result = (async (): Promise<BranchResult> => {
    const started = performance.now();
    const a = await compileSession(society);
    if (!a.input) throw Error(a.error || "This design has no session to run.");
    const perTick = a.input.minutesPerTick ?? 1 / 60;
    const plan: BranchPlan = windowMinutes === undefined ? asked : { ...asked, window: Math.max(1, Math.round(windowMinutes / perTick)) };
    const until = momentMinute(a.input.settings.startMinute ?? 0, perTick, plan.at);
    const design = branchDesign(society, plan.change, until);
    const b = await compileSession(design);
    if (!b.input) throw Error(b.error || "Arm B's design does not compile.");
    const staff = [...placeStaff(society, plan.place)];
    const jobs = armJobs({ a: a.input, b: b.input, roads: branchRoads(plan.change, plan.at), staffA: staff, staffB: [...staff, ...extraStaff],
      ...(salesOf && { salesA: salesOf(society), salesB: salesOf(society, design) }) }, plan);
    const traces: ArmTrace[] = new Array<ArmTrace>(jobs.length);
    let next = 0;
    const lane = async (): Promise<void> => {
      while (next < jobs.length) {
        if (cancelled) throw Error("Cancelled");
        const index = next++, job = jobs[index]!;
        traces[index] = await runArmInWorker(job, plan, (tick) => onProgress({ arm: job.arm, trial: job.trial, tick, of: plan.at + plan.window }), workers, options.worker);
      }
    };
    await Promise.all(Array.from({ length: Math.min(PARALLEL, jobs.length) }, lane));
    return branchResult(plan, jobs, traces, Math.round(performance.now() - started));
  })();
  return { result, cancel: () => {
    cancelled = true;
    for (const stop of workers.values()) stop(new Error("Cancelled"));
    workers.clear();
  } };
}
