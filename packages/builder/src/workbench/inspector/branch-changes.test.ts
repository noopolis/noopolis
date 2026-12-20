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
