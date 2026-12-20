import assert from "node:assert/strict";
import { test } from "vitest";
import type { LiveMoney } from "../../simulation/live/index.ts";
import { dropMoment, momentBlock, readMoments, saveMoment, type BranchMoment } from "./branch-moments.ts";

const memory = (): Pick<Storage, "getItem" | "setItem"> & { data: Map<string, string> } => {
  const data = new Map<string, string>();
  return { data, getItem: (key) => data.get(key) ?? null, setItem: (key, value) => void data.set(key, value) };
};
const money = (run: string, tick: number): LiveMoney => ({ run, banking: true, tick, session: 0, next: 1, payments: [], accounts: { gus: { balance: 597, owed: 0, limit: 200 } }, cash: { gus: 40 } });
const moment = (run: string, tick: number, withMoney = true): BranchMoment => ({ run, session: 0, tick, minute: 425 + tick / 12, digest: "d" + tick,
  present: { cafe: ["crema-12", "max-blackwood"] }, ...(withMoney && { money: money(run, tick) }) });

test("saved moments survive a reload as written, per project, newest first, one per run and tick", () => {
  const store = memory();
  saveMoment("cafe", moment("run-1", 60), store);
  saveMoment("cafe", moment("run-1", 138), store);
  saveMoment("other", moment("run-9", 10), store);
  saveMoment("cafe", { ...moment("run-1", 60), digest: "again" }, store);
  const read = readMoments("cafe", store);
  assert.deepEqual(read.map((m) => [m.tick, m.digest]), [[60, "again"], [138, "d138"]]);
  assert.deepEqual(read[1], moment("run-1", 138), "money, people and digest read back exactly");
  assert.deepEqual(readMoments("other", store).map((m) => m.run), ["run-9"], "another project's moments stay apart");
  assert.deepEqual(dropMoment("cafe", { run: "run-1", tick: 60 }, store).map((m) => m.tick), [138]);
});

test("a stored moment whose parts disagree or are missing is left out, never repaired", () => {
  const store = memory();
  store.setItem("noopolis.whatif.moments.v1.cafe", JSON.stringify([
    { ...moment("run-1", 60), money: money("run-2", 60) }, { ...moment("run-1", 61), money: money("run-1", 59) }, { ...moment("run-1", 62), digest: "" },
    { ...moment("run-1", 63), present: { cafe: [1] } }, moment("run-1", 64),
  ]));
  assert.deepEqual(readMoments("cafe", store).map((m) => m.tick), [64]);
  store.setItem("noopolis.whatif.moments.v1.cafe", "{not json");
  assert.deepEqual(readMoments("cafe", store), []);
});

test("a moment starts a branch only in the run it came from, and with Banking only with that run's money", () => {
  assert.equal(momentBlock(moment("run-1", 60), "run-1", true), undefined);
  assert.match(momentBlock(moment("run-1", 60), "run-2", true)!, /earlier run/);
  assert.match(momentBlock(moment("run-1", 60), undefined, true)!, /Play the run/);
  assert.match(momentBlock(moment("run-1", 60, false), "run-1", true)!, /without the run's money/);
  assert.equal(momentBlock(moment("run-1", 60, false), "run-1", false), undefined);
});
