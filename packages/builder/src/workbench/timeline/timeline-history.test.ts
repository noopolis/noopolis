import assert from "node:assert/strict";
import { describe, test } from "vitest";
import type { LiveFrame, SessionInput } from "../../simulation/live/index.ts";
import {
  absoluteMinuteForDisplay,
  bucketAtMinute,
  classifyPeopleCounts,
  classifyVehicleCounts,
  dayAtAbsMinute,
  fidelityAtMinute,
  isEventFuture,
  nearestEventAt,
  TimelineHistory,
  weatherLabelAt,
} from "./timeline-history.ts";

describe("timeline-history", () => {
  test("classifies people from forwarded flows.byProfile when present", () => {
    const frame: LiveFrame = {
      tick: 10,
      loop: 0,
      agents: [],
      flows: {
        byProfile: { walker: 120, bike: 65, tram: 40, car: 15 },
        byCorridor: { damrak: 240 },
      },
    };
    const counts = classifyPeopleCounts(frame);
    assert.deepEqual(counts, { walk: 120, bike: 65, transit: 40, car: 15, unclassified: 0, total: 240, hasProfileSplit: true });
  });

  test("falls back to live agents + crowd totals without mislabelling unsplit crowd as walk", () => {
    const frame: LiveFrame = {
      tick: 10,
      loop: 0,
      agents: [
        { id: "a1", from: "p1", to: "p2", mode: "walk" },
        { id: "a2", from: "p1", to: "p2", mode: "cycle" },
        { id: "a3", from: "p1", to: "p2", mode: "drive" },
        { id: "a4", from: "p1", to: "p2", service: "line-1", stage: "riding" },
      ],
      crowd: { at: { p1: 50 }, travelling: 20 },
      vehicles: [
        { id: "tram-1", service: "line-1", mode: "tram", passengers: ["c.1", "c.2"] },
        { id: "car-1", mode: "car", driver: "a3", from: "p1", to: "p2" },
        { id: "car-2", mode: "car", driver: "a5", parking: "slot-1" },
      ],
    };
    const people = classifyPeopleCounts(frame);
    assert.equal(people.hasProfileSplit, false);
    assert.equal(people.total, 24);
    assert.equal(people.bike, 1);
    assert.equal(people.car, 1);
    assert.equal(people.transit, 3);
    assert.equal(people.walk, 1);
    assert.equal(people.unclassified, 18);

    const vehicles = classifyVehicleCounts(frame);
    assert.deepEqual(vehicles, { transit: 1, cars: 1, total: 2 });
  });

  test("weatherLabelAt reports only engine-provided values and units", () => {
    const noTemp = weatherLabelAt({ cloud: 0.2, rain: 0, wind: 0.3, sun: 0.9, wet: 0, phase: "day" });
    assert.equal(noTemp.headline, "Sunny");
    assert.equal(noTemp.detail, "Cloud 20% · Wind 30%");
    assert.equal(noTemp.headline.includes("C"), false);
    assert.equal(noTemp.detail.includes("km/h"), false);

    const withTemp = weatherLabelAt({ cloud: 0.7, rain: 0.4, wind: 0.5, sun: 0.2, wet: 0.6, phase: "day", tempC: 14.2 });
    assert.equal(withTemp.headline, "Rain · 14°C");
    assert.equal(withTemp.detail, "Cloud 70% · Wind 50% · Rain 40%");
  });

  test("tracks full vs coarse fidelity spans, weather, and events across a day", () => {
    const history = new TimelineHistory();
    history.record(
      { tick: 0, loop: 0, agents: [], fidelity: "full", weather: { cloud: 0.2, rain: 0, wind: 0.1, sun: 0.9, wet: 0, direction: 0 } },
      480,
      [],
      undefined,
    );
    history.record(
      { tick: 120, loop: 0, agents: [], fidelity: "coarse", weather: { cloud: 0.8, rain: 0.6, wind: 0.4, sun: 0.2, wet: 0.7, direction: 0 } },
      600,
      [{ kind: "navigation.closed", target: "damrak", payload: {} }],
      undefined,
    );
    const snap = history.record(
      { tick: 240, loop: 0, agents: [], fidelity: "full", weather: { cloud: 0.3, rain: 0, wind: 0.2, sun: 0.8, wet: 0.1, direction: 0 } },
      720,
      [],
      undefined,
    );

    assert.equal(snap.spans.length, 3);
    assert.equal(snap.spans[0]?.level, "full");
    assert.equal(snap.spans[1]?.level, "coarse");
    assert.equal(snap.spans[2]?.level, "full");
    assert.equal(snap.hasWeather, true);
    assert.ok(snap.events.some((e) => e.title.includes("damrak")));
    assert.ok(snap.events.some((e) => e.title === "Rain starts"));
    assert.equal(bucketAtMinute(snap, 602)?.fidelity, "coarse");
    assert.ok(nearestEventAt(snap, 600));
  });

  test("a session that runs past midnight counts its days and keeps the last 24 hours behind the clock", () => {
    const history = new TimelineHistory();
    const input: SessionInput = {
      settings: { version: 1, world: "Simfile", ticks: 30, passTicks: 1440, startMinute: 1380, warnings: [] }, minutesPerTick: 1,
      world: "", manifests: {}, seed: undefined, organizationRoot: ".", publicVariables: [], places: {},
    };
    const at = (tick: number) => history.record({ tick, loop: 0, agents: [] }, (1380 + tick) % 1440, [], input);
    at(0);
    assert.equal(at(50).day, 1);
    const next = at(70);
    assert.equal(next.day, 2);
    assert.equal(next.currentMinute, 10);
    assert.equal(next.horizonMinute, 1440, "nothing on the scale lies ahead of the clock");
    assert.equal(bucketAtMinute(next, 1430)?.tick, 50);
    assert.equal(at(1440 + 70).day, 3);
  });
  test("replay cutoff excludes future events past replayMinute and reload preserves them", () => {
    const live = new TimelineHistory();
    live.record({ tick: 0, loop: 0, agents: [], fidelity: "full" }, 480, [], undefined);
    live.record({ tick: 150, loop: 0, agents: [], fidelity: "full" }, 630,
      [{ kind: "navigation.closed", target: "damrak", payload: {} }], undefined);
    const snap = live.record({ tick: 155, loop: 0, agents: [], fidelity: "full" }, 635, [], undefined);

    // Replaying 08:00 must not leak the 10:30 closure from the future.
    assert.equal(nearestEventAt(snap, 480, 480), undefined);
    // Replaying 10:35 includes the 10:30 closure.
    assert.equal(nearestEventAt(snap, 635, 635)?.minute, 630);

    // Reloading the saved snapshot preserves the exact same cutoff behavior.
    const reloaded = new TimelineHistory();
    reloaded.restore(structuredClone(snap), 155, 0);
    const reloadedSnap = reloaded.snapshot();
    assert.equal(nearestEventAt(reloadedSnap, 480, 480), undefined);
    assert.equal(nearestEventAt(reloadedSnap, 635, 635)?.minute, 630);
  });

  test("midnight replay cutoff excludes day 2 events when replaying day 1 before midnight", () => {
    const history = new TimelineHistory();
    const input: SessionInput = {
      settings: {
        version: 1, world: "Simfile", ticks: 52, passTicks: 1440, startMinute: 1436,
        roadLabels: { "street/1/1": "Street 1 · block 1" }, warnings: [],
      },
      minutesPerTick: 0.25,
      world: "", manifests: {}, seed: undefined, organizationRoot: ".", publicVariables: [], places: {},
    };
    history.record({ tick: 0, loop: 0, agents: [], fidelity: "full" }, 1436, [], input);
    history.record({ tick: 12, loop: 0, agents: [], fidelity: "full" }, 1439, [], input);
    history.record({ tick: 20, loop: 0, agents: [], fidelity: "full" }, 1, [], input);
    history.record(
      { tick: 24, loop: 0, agents: [], fidelity: "full" },
      2,
      [{ kind: "navigation.closed", target: "street/1/1", payload: {} }],
      input,
    );
    const snap = history.record({ tick: 37, loop: 0, agents: [], fidelity: "full" }, 5.25, [], input);

    // Replaying 23:59 on Day 1 (tick 12) must exclude the 00:02 Day 2 closure (tick 24).
    const closure = snap.events[0]!;
    assert.equal(nearestEventAt(snap, 1439, 1439, { absMinute: 1439, tick: 12 }), undefined);
    assert.equal(nearestEventAt(snap, 1439, 1439), undefined);
    assert.equal(isEventFuture(snap, closure, 1439, { absMinute: 1439, tick: 12 }), true);
    assert.equal(dayAtAbsMinute(absoluteMinuteForDisplay(snap, 1439)), 1);
    // Replaying 00:01 on Day 2 (tick 20) must also exclude the 00:02 Day 2 closure.
    assert.equal(nearestEventAt(snap, 1, 1, { absMinute: 1441, tick: 20 }), undefined);
    assert.equal(isEventFuture(snap, closure, 1, { absMinute: 1441, tick: 20 }), true);
    assert.equal(dayAtAbsMinute(absoluteMinuteForDisplay(snap, 1)), 2);
    // Live at 00:05 on Day 2 includes the 00:02 closure.
    assert.equal(nearestEventAt(snap, 5.25)?.tick, 24);
    assert.equal(isEventFuture(snap, closure), false);
    assert.equal(dayAtAbsMinute(snap.currentAbsMinute!), 2);

    // Reloading preserves exact midnight cutoff.
    const reloaded = new TimelineHistory();
    reloaded.restore(structuredClone(snap), 37, 0);
    const reloadedSnap = reloaded.snapshot();
    assert.equal(nearestEventAt(reloadedSnap, 1439, 1439), undefined);
    assert.equal(nearestEventAt(reloadedSnap, 1, 1), undefined);
    assert.equal(nearestEventAt(reloadedSnap, 5.25)?.tick, 24);
  });

  test("fidelityAtMinute honors coarse spans and returns full at the landed tick", () => {
    const history = new TimelineHistory();
    history.record({ tick: 0, loop: 0, agents: [], fidelity: "full" }, 360, [], undefined);
    history.record({ tick: 100, loop: 0, agents: [], fidelity: "coarse" }, 380, [], undefined);
    const snap = history.record({ tick: 720, loop: 0, agents: [], fidelity: "full" }, 540, [], undefined);
    assert.equal(fidelityAtMinute(snap, 480), "coarse");
    assert.equal(fidelityAtMinute(snap, 540), "full");
  });
});

test("restoring a day retains its events and continues across midnight", () => {
  const live = new TimelineHistory(), reopened = new TimelineHistory();
  live.record({ tick: 0, loop: 0, agents: [] }, 1430, [], undefined);
  const snapshot = live.record({ tick: 4, loop: 0, agents: [] }, 1434,
    [{ kind: "navigation.closed", target: "station", payload: {} }], undefined);
  reopened.restore(structuredClone(snapshot), 4, 0);
  assert.deepEqual(reopened.snapshot(), snapshot);
  const frame = { tick: 12, loop: 0, agents: [] };
  assert.deepEqual(reopened.record(frame, 2, [], undefined), live.record(frame, 2, [], undefined));
  assert.equal(reopened.snapshot().day, 2);
});

test("an accident marks its time and street among the notable events", () => {
  const history = new TimelineHistory();
  const content = "Traffic accident on River Street";
  const snap = history.record({ tick: 42, loop: 0, agents: [] }, 608, [{ kind: "road.accident", payload: { content, tick: 34, value: { minute: 600 } } }], undefined);
  assert.equal(snap.events[0]?.title, content);
  assert.equal(snap.events[0]?.minute, 600);
  assert.equal(snap.events[0]?.tick, 34);
});
