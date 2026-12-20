// The What if arm worker: runs one arm of a branch on an engine of its own and posts its trace back, with progress on
// the way. When the job carries a money spec, the arm's own world layer settles its sales and wages as it steps
// (branch-arm-sales.ts). One worker runs one arm, so arms share no engine or money state with each other or the live run.
import { engineModule, loadEngine, runArm, type ArmJob, type BranchEngine, type BranchPlan } from "../src/simulation/live/index.ts";
import { armSales, type ArmSalesSpec } from "./branch-arm-sales.ts";

export interface ArmRequest { type: "arm"; job: ArmJob; plan: BranchPlan }

globalThis.addEventListener("message", (event: MessageEvent<ArmRequest>) => {
  const { job, plan } = event.data;
  void (async () => {
    await loadEngine();
    const url = URL.createObjectURL(new Blob([engineModule()], { type: "text/javascript" }));
    const engine = (await import(/* @vite-ignore */ url)) as BranchEngine;
    URL.revokeObjectURL(url);
    const money = job.sales === undefined ? undefined : armSales(job.sales as ArmSalesSpec, plan.at, plan.at + plan.window);
    const trace = runArm(engine, job.input, plan, job.staff, job.roads, (tick) => globalThis.postMessage({ type: "progress", tick }), money && ((step) => money.observe(step)));
    globalThis.postMessage({ type: "trace", trace: money ? { ...trace, sales: money.result() } : trace });
  })().catch((error: unknown) => globalThis.postMessage({ type: "error", message: error instanceof Error ? error.message : String(error) }));
});
