import { describe, expect, it } from "vitest";
import { actionRecovery } from "./action-recovery.ts";
import { buildBehaviorTrace } from "./behavior-trace.ts";

const at = (tick: number, kind: string, fields: Record<string, unknown> = {}) =>
  ({ tick, kind, agent: "p", place: "home", room: "kitchen", ...fields });
const wake = at(1, "wake");
const fail = at(1, "verb", { verb: "hand", ok: false, params: { item: "tea" } });
const say = at(1, "verb", { verb: "say", ok: true });
const done = at(1, "decided", { outcome: "acted" });
const run = (events: ReturnType<typeof at>[], durationSec = 300) =>
  actionRecovery(buildBehaviorTrace({ worldEvents: [at(0, "spot"), ...events], durationSec, simSecondsPerTick: 1 }));

describe("decision opportunities after a refusal", () => {
  it("finds a long delay even when the agent spoke and someone else was prompted", () => {
    const result = run([wake, fail, say, done, at(3, "wake", { agent: "someone" }), at(250, "wake")]);
    expect(result.delayed).toMatchObject([{ status: "prompted", nextPromptSec: 249, item: "tea" }]);
    expect(run([wake, fail, say, done, at(30, "wake")]).delayed).toEqual([]);
  });

  it("reports right censoring and missing evidence, without silently treating either as quick recovery", () => {
    expect(run([wake, fail, done], 10)).toMatchObject({ eligible: 1, censored: 1, evaluable: 0, unknownAtThreshold: 1, delayed: [] });
    expect(run([wake, fail, done], 31).evaluable).toBe(0);
    expect(run([wake, fail, done], 32)).toMatchObject({ evaluable: 1, censored: 1, unknownAtThreshold: 0 });
    expect(run([wake, fail, done, at(4, "wake")])).toMatchObject({ evaluable: 1, censored: 0, delayed: [] });
    expect(run([wake, fail, done]).delayed).toMatchObject([{ status: "censored", nextPromptSec: null }]);
    expect(run([wake, fail, at(60, "wake")]).rows).toMatchObject([{ status: "unverified" }]);
    expect(run([fail, done]).eligible).toBe(0);
  });

  it("separates a subsequent action or explicit wait in that turn from an earlier success", () => {
    const use = at(1, "verb", { verb: "use", ok: true });
    expect(run([wake, fail, use, done]).rows).toMatchObject([{ status: "physical-action" }]);
    expect(run([wake, use, fail, done]).eligible).toBe(1);
    expect(run([wake, fail, at(1, "verb", { verb: "wait", ok: true }), done]).rows).toMatchObject([{ status: "wait" }]);
    expect(run([wake, fail, done, at(1, "wake")]).rows).toMatchObject([{ nextPromptSec: 0 }]);
  });

  it("separates refusals during a task from those after it finished", () => {
    const task = { taskId: "a", prop: "stove", action: "cook", durationSec: 120 };
    const start = at(0, "used", task);
    expect(run([start, wake, fail, done]).rows).toMatchObject([{ status: "in-task" }]);
    expect(run([start, at(1, "task_end", { ...task, status: "interrupted" }), wake, fail, done]).eligible).toBe(1);
  });

  it("keeps confirmed consumption by the named recipient separate from the original actor's delay", () => {
    const blocked = { ...fail, params: { item: "tea", to: "@q" } };
    const drink = at(24, "verb", { agent: "q", verb: "use", params: { thing: "cup of tea", action: "drink" }, ok: true });
    const result = (d: typeof drink, end = 300) =>
      run([wake, blocked, say, done, at(4, "wake", { agent: "q" }), d], end).rows[0]?.recipientOutcome;
    expect(result(drink)).toEqual({ recipient: "q", kind: "consumed", afterSec: 23 });
    expect(result({ ...drink, place: "shop" })?.kind).toBe("unobserved");
    expect(result({ ...drink, agent: "p" }, 40)?.kind).toBe("censored");
    expect(result({ ...drink, tick: 92 })?.kind).toBe("unobserved");
  });
});
