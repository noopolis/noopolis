import assert from "node:assert/strict";
import { test } from "vitest";
import { demo } from "@noopolis/model";
import { formatSimClock, getSessionStats, recordSessionFrame, subscribeSessionStats } from "./live-session-stats.ts";

test("recordSessionFrame tracks tick rate, awake agents, and sim clock while ignoring duplicate ticks", () => {
  const project = demo();
  let notifications = 0;
  const off = subscribeSessionStats(() => { notifications += 1; });
  try {
    recordSessionFrame(project, {
      tick: 1,
      loop: 0,
      daylight: { minute: 545, phase: "morning" },
      agents: project.people.map((p) => ({ id: p.id, stage: "working" })),
    }, 1000);
    assert.equal(notifications, 1);

    // Same tick animation frame does not notify.
    recordSessionFrame(project, {
      tick: 1,
      loop: 0,
      daylight: { minute: 545, phase: "morning" },
      agents: project.people.map((p) => ({ id: p.id, stage: "working" })),
    }, 1016);
    assert.equal(notifications, 1);

    // Next tick 500ms later -> 2.0 ticks/sec; sleeping and offstage agents are excluded from awake count.
    recordSessionFrame(project, {
      tick: 2,
      loop: 0,
      daylight: { minute: 546, phase: "morning" },
      agents: project.people.map((p, idx) => ({
        id: p.id,
        stage: idx === 0 ? "sleeping" : "walking",
        ...(idx === 1 ? { offstage: true } : {}),
      })),
    }, 1500);
    const stats = getSessionStats(project);
    assert.equal(stats.active, true);
    assert.equal(stats.tick, 2);
    assert.equal(stats.tickRate, 2);
    assert.equal(stats.agentsAwake, project.people.length - 2);
    assert.equal(stats.agentsTotal, project.people.length);
    assert.equal(stats.simTime, "09:06");
    assert.equal(formatSimClock(302), "05:02");
  } finally {
    off();
  }
});
