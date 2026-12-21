import assert from "node:assert/strict";
import { describe, test } from "vitest";
import { TimelineHistory, type TimelineSnapshot } from "./timeline-history.ts";
import { momentAt, momentSummary, playheadFraction } from "./whatif-moment.ts";

const people = (total: number) => ({ walk: total, bike: 0, transit: 0, car: 0, unclassified: 0, total, hasProfileSplit: false });

function snapshot(day = 1): TimelineSnapshot {
  const history = new TimelineHistory();
  history.reset(480);
  return {
    ...history.snapshot(), day, startMinute: 480, currentMinute: 720, horizonMinute: 720,
    buckets: [
      { minute: 540, tick: 10, fidelity: "full", people: people(7), vehicles: { transit: 2, cars: 1, total: 3 } },
      { minute: 700, tick: 30, fidelity: "full", people: people(1), vehicles: { transit: 0, cars: 0, total: 0 } },
    ],
    events: [{ id: "rain", minute: 541, tick: 11, kind: "world", title: "Rain starts", detail: "" }],
  };
}

describe("What if moment", () => {
  test("shows nothing before the timeline has a sample", () => {
    assert.equal(momentAt(undefined, 0.5), null);
    const empty = new TimelineHistory();
    empty.reset(480);
    assert.equal(momentAt(empty.snapshot(), 0.5), null);
  });

  test("reads the day like the playhead and reports only what was recorded", () => {
    const snap = snapshot();
    assert.equal(playheadFraction(snap), 0.5);
    const morning = momentAt(snap, 540 / 1440);
    assert.ok(morning);
    assert.equal(morning.minute, 540);
    assert.equal(morning.past, true);
    assert.equal(morning.people, 7);
    assert.equal(morning.vehicles, 3);
    assert.deepEqual(morning.events.map((mark) => mark.title), ["Rain starts"]);
    assert.equal(momentSummary(morning), "7 people moving · 3 vehicles");
    const noon = momentAt(snap, 700 / 1440);
    assert.equal(noon && momentSummary(noon), "1 person moving");
  });

  test("an unsampled moment says so instead of inventing numbers", () => {
    const snap = snapshot();
    const gap = momentAt(snap, 620 / 1440);
    assert.ok(gap);
    assert.equal(gap.people, undefined);
    assert.equal(momentSummary(gap), "No sample recorded here");
    const ahead = momentAt(snap, 1000 / 1440);
    assert.ok(ahead);
    assert.equal(ahead.past, false);
    assert.equal(momentSummary(ahead), "Not played yet");
    const early = momentAt(snap, 300 / 1440);
    assert.equal(early?.past, false, "before the session start on day one is not recorded");
  });

  test("past the first day every moment is behind the clock, and fractions clamp to the day", () => {
    assert.equal(momentAt(snapshot(2), 1000 / 1440)?.past, true);
    assert.equal(momentAt(snapshot(), -1)?.minute, 0);
    assert.equal(momentAt(snapshot(), 2)?.minute, 1439);
  });
});
