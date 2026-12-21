import assert from "node:assert/strict";
import { describe, test } from "vitest";
import { TimelineHistory } from "./timeline-history.ts";
import { notableTrackReadout } from "./TimelineDrawer.tsx";

describe("notableTrackReadout", () => {
  test("distinguishes normal playback with no notable moments from the full Events console", () => {
    const history = new TimelineHistory();
    const snap = history.record({ tick: 10, loop: 0, agents: [], fidelity: "full" }, 430, [], undefined);
    const readout = notableTrackReadout(snap, 430, "full");
    assert.equal(readout.value, "None");
    assert.equal(readout.unit, "notable");
    assert.match(readout.detail, /all recorded ticks live in Events/);
  });

  test("preserves missing-history indications across coarse seeks and after skipping", () => {
    const history = new TimelineHistory();
    history.record({ tick: 0, loop: 0, agents: [], fidelity: "full" }, 420, [], undefined);
    history.record({ tick: 200, loop: 0, agents: [], fidelity: "coarse" }, 620, [], undefined);
    const snap = history.record({ tick: 250, loop: 0, agents: [], fidelity: "full" }, 670, [], undefined);

    const skipped = notableTrackReadout(snap, 620, "coarse");
    assert.equal(skipped.value, "Skipped");
    assert.equal(skipped.unit, "not recorded");

    const afterSkip = notableTrackReadout(snap, 670, "full");
    assert.equal(afterSkip.value, "None");
    assert.equal(afterSkip.unit, "notable");
    assert.match(afterSkip.detail, /skipped intervals are not fully recorded/i);
  });

  test("respects exact replay cutoffs before and after reload", () => {
    const history = new TimelineHistory();
    history.record({ tick: 0, loop: 0, agents: [], fidelity: "full" }, 480, [], undefined);
    history.record({ tick: 150, loop: 0, agents: [], fidelity: "full" }, 630,
      [{ kind: "navigation.closed", target: "damrak", payload: {} }], undefined);
    const snap = history.record({ tick: 155, loop: 0, agents: [], fidelity: "full" }, 635, [], undefined);

    const beforeEvent = notableTrackReadout(snap, 480, "full", 480);
    assert.equal(beforeEvent.value, "None");
    assert.equal(beforeEvent.unit, "by 08:00");

    const afterEvent = notableTrackReadout(snap, 635, "full", 635);
    assert.equal(afterEvent.value, "10:30");
    assert.equal(afterEvent.unit, "damrak closed");
    assert.equal(afterEvent.active, true);

    const reloaded = new TimelineHistory();
    reloaded.restore(structuredClone(snap), 155, 0);
    const reloadedSnap = reloaded.snapshot();
    assert.deepEqual(notableTrackReadout(reloadedSnap, 480, "full", 480), beforeEvent);
    assert.deepEqual(notableTrackReadout(reloadedSnap, 635, "full", 635), afterEvent);
  });
});
