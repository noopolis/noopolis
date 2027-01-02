import { expect, it, vi } from "vitest";
import { observedSteps, type Pace } from "./observed-steps.ts";

const seen = (tick: number) => ({ tick, time: "07:00", minute: 420, agents: [] });
const person = () => {
  const log: string[] = [];
  return { log, observe: (next: { tick?: number }) => { log.push("sees " + next.tick); }, step: () => { log.push("thinks"); },
    idle: () => new Promise<void>((done) => { setTimeout(done, 1); }), edit: () => undefined };
};

it("lets people think once on each step they see, in order, also when steps come faster than they think", async () => {
  const who = person(), paces: Pace[] = [], steps = observedSteps(pace => paces.push(pace), error => { throw error; });
  steps.observe(seen(0));
  steps.observe(seen(1));
  steps.open(who);
  for (const tick of [1, 2, 2, 3]) steps.observe(seen(tick));
  await vi.waitFor(() => expect(paces.at(-1)?.tick).toBe(3));
  expect(who.log).toEqual(["sees 0", "sees 1", "thinks", "sees 2", "thinks", "sees 3", "thinks"]);
  expect(paces.at(-1)?.behind).toBe(0);
});

it("stops with the run", async () => {
  const who = person(), faults: unknown[] = [], steps = observedSteps(() => {}, error => faults.push(error));
  steps.open(who);
  steps.observe(seen(0));
  steps.observe(seen(1));
  steps.close();
  await new Promise(done => { setTimeout(done, 10); });
  expect(who.log).toEqual(["sees 0"]);
  expect(faults).toEqual([]);
});

it("keeps a step before it lets the world go on, and gives a thing to a person only between two thoughts", async () => {
  const log: string[] = [], who = { ...person(), edit: (agent: string) => { log.push("gives to " + agent); return "held"; } };
  const steps = observedSteps(pace => log.push("next after " + pace.tick), error => { throw error; });
  steps.open(who, { post() {}, relive: async () => -1, shown: () => undefined, edited: () => { log.push("keeps the gift"); },
    lived: async (next) => { await new Promise(done => { setTimeout(done, 2); }); log.push("keeps " + next.tick); } });
  steps.observe(seen(0));
  const given = steps.edit("ana", { op: "remove", item: "k" });
  await vi.waitFor(() => expect(log.at(-1)).toBe("next after 0"));
  expect(log).toEqual(["keeps 0", "gives to ana", "keeps the gift", "next after 0"]);
  expect(await given).toBe("held");
});
