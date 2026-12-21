import assert from "node:assert/strict";
import { test } from "vitest";
import type { Team } from "@noopolis/model";
import { armCredits } from "../../simulation/live/index.ts";
import { changeFor, describe, hhmm } from "./branch-changes.ts";

const team = { id: "cafe", name: "Cafe" } as Team;

test("a clock minute shows the minute it is in, never the next", () => {
  assert.equal(hhmm(432.6), "07:12", "the review's saved moment at 07:12 and some seconds");
  assert.equal(hhmm(-0.5), "23:59");
});

test("a delayed credit limit is described at the very minute it starts", () => {
  const minute = 425.25, perTick = 1 / 12, input = { kind: "credit" as const, team, person: "", minute, until: "", credit: 200, after: 15, text: "", channel: "tv" as const, building: "", buildingName: "" };
  const [start] = armCredits({ at: 60, change: changeFor(input) }, "B", perTick);
  const starts = hhmm(minute + (start!.tick - 60) * perTick);
  assert.equal(starts, "07:20");
  assert.match(describe(input, "", null), new RegExp("from " + starts + ", once, 15 minutes after the moment"));
});

test("a change applied to arm A is said of arm A, with B running the run as it is", () => {
  const base = { team, person: "", minute: 420, until: "", credit: 200, after: 0, text: "", channel: "tv" as const, building: "", buildingName: "" };
  assert.equal(describe({ ...base, kind: "credit", changed: "A" }, "", null), "Arm A: every person's credit card limit is 200 from now on.");
  assert.match(describe({ ...base, kind: "withhold", withheldName: "07:20 · City TV · Hi", changed: "A" }, "", null), /^Arm A never sends the scheduled message \(07:20 · City TV · Hi\)\. Arm B sends it as scheduled\./);
  assert.match(describe({ ...base, kind: "weather", changed: "A" }, "", null), /^Arm A: it rains .* Arm B keeps the weather it had\./);
  assert.match(describe({ ...base, kind: "weather" }, "", null), /^Arm B: it rains .* Arm A keeps the weather it had\./);
});
