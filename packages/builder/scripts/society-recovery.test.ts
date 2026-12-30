import { expect, it } from "vitest";
import { turnRecorder } from "./society-turn-evidence.ts";
import { reactionSeconds } from "./society-wake-policy.ts";
import type { WorldEntry } from "./society-world.ts";

function attempt(verb: string, ok: boolean, result = ""): WorldEntry {
  return { time: "09:30", minute: 570, tick: 1, kind: "verb", verb, ok, result };
}

const blocked = attempt("hand", false, "You do not hold tea.");
const spoke = { ...attempt("say", true), kind: "say" };

function recorder(busy = false) {
  const alarms: string[] = [], activity: string[] = [];
  const record = turnRecorder((id, _at, speech, act) => activity.push([id, speech, act].join("/")),
    (id, reason, at) => alarms.push([id, reason, at].join("/")), at => at, () => busy);
  return { alarms, activity, record };
}

it("keeps a spoken reply and a blocked handoff independent, with one bounded opportunity to reconsider", () => {
  const { record, alarms, activity } = recorder();
  record("p", 1, [blocked, spoke, attempt("say", true)]);
  expect(activity).toEqual(["p/true/false"]);
  expect(alarms).toEqual(["p/blocked action/1"]);
  for (let t = 2; t <= 61; t++) record("p", t, [blocked]);
  record("q", 3, [blocked]);
  expect(alarms).toEqual(["p/blocked action/1", "p/blocked action/61", "q/blocked action/3"]);
  for (let h = 0; h < 20; h++) {
    const lag = reactionSeconds("blocked action", 2, false, h);
    expect(lag).toBeGreaterThanOrEqual(2);
    expect(lag).toBeLessThanOrEqual(6);
  }
});

it("does not wake on explicit rest, recovery in the same turn, an active task, travel or redundant attempts", () => {
  const { record, alarms } = recorder();
  record("p", 0, [blocked, attempt("wait", true)]);
  record("p", 1, [blocked], "my friend");
  record("p", 2, [blocked, attempt("use", true)]);
  record("p", 3, [attempt("use", false, "You are already doing that.")]);
  record("p", 4, [attempt("say", false)]);
  expect(alarms).toEqual([]);
  const busy = recorder(true);
  busy.record("q", 1, [blocked]);
  expect(busy.alarms).toEqual([]);
  record("p", 5, [attempt("take", true), blocked]);
  expect(alarms).toHaveLength(1);
});

it("lets a failed exit through after a failed pickup without permitting a rapid cycle of different refusals", () => {
  const { record, alarms } = recorder();
  record("p", 34, [attempt("take", false)]);
  record("p", 38, [attempt("go", false)]);
  record("p", 42, [attempt("go", false)]);
  record("p", 46, [attempt("use", false)]);
  record("p", 94, [attempt("go", false)]);
  record("p", 95, [attempt("use", false)]);
  expect(alarms).toEqual(["p/blocked action/34", "p/blocked action/38", "p/blocked action/95"]);
});
