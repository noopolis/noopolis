import assert from "node:assert/strict";
import { describe, test } from "vitest";
import { PlaceReadingStore, readout, windowAverage, type ReadingAgent } from "./instrument-readings.ts";
import { scopeReadings, type Scope } from "./instrument-scopes.ts";
import { summarizeRun } from "./instrument-summary.ts";
import { MIN_GROUP, type ReadingVitals } from "./instrument-vitals.ts";
import { readingFrame } from "./use-instrument-readings.ts";
import { emptyReason } from "./MeasureReadout.tsx";

type V = Record<string, ReadingVitals>;
const at = (place: string, ...ids: string[]): ReadingAgent[] => ids.map((id) => ({ id, place, moving: false }));
const frame = (tick: number, agents: ReadingAgent[], vitals?: V, tickMinutes?: number) => ({ tick, time: `10:${String(tick).padStart(2, "0")}`, agents, ...(vitals && { vitals }), ...(tickMinutes && { tickMinutes }) });
const v = (mood: number, energy: number): ReadingVitals => ({ mood, energy });
const district: Scope = { value: "s", label: "s", ids: ["a", "b"], kind: "district" };

describe("mood", () => {
  test("averages the people there, weighted by people when places are combined", () => {
    const store = new PlaceReadingStore();
    store.ingest(frame(0, [...at("a", "p1", "p2"), ...at("b", "p3", "p4", "p5", "p6")], { p1: v(40, 60), p2: v(60, 80), p3: v(10, 20), p4: v(10, 20), p5: v(10, 20), p6: v(30, 40) }));
    assert.equal(store.of("a")?.mood[0]?.value, 50);
    const both = scopeReadings(store, district);
    assert.equal(both?.mood[0]?.value, (100 + 60) / 6, "by people, not an average of two averages");
    assert.equal(both?.mood[0]?.weight, 6);
    assert.equal(both?.sampled.size, 6, "six distinct people stand behind it");
  });

  test("a 24 hour average divides by the person readings inside the window and counts people once", () => {
    const store = new PlaceReadingStore();
    // 10 minute ticks: the window is 144 ticks. Tick 0 falls outside it by tick 150.
    store.ingest(frame(0, at("a", "p1", "p2"), { p1: v(100, 50), p2: v(100, 50) }, 10));
    store.ingest(frame(100, at("a", "p1", "p2", "p3"), { p1: v(40, 50), p2: v(40, 50), p3: v(40, 50) }, 10));
    store.ingest(frame(150, at("a", "p1", "p2"), { p1: v(20, 50), p2: v(20, 50) }, 10));
    const day = windowAverage(store.of("a")!.mood, store.tickMinutes);
    assert.deepEqual(day, { value: (40 * 3 + 20 * 2) / 5, samples: 5, ticks: 2 });
    assert.equal(store.of("a")?.sampled.size, 3, "p1 and p2 repeat and count once");
    assert.equal(windowAverage([], 10), null);
    assert.equal(windowAverage(store.of("a")!.mood, undefined), null, "no known tick length, no window");
  });

  test("fewer than the smallest group reads nothing and says why, instead of showing one person", () => {
    assert.equal(MIN_GROUP, 2);
    const store = new PlaceReadingStore();
    store.ingest(frame(0, at("home", "solo"), { solo: v(12, 34) }));
    assert.equal(store.of("home")?.mood.length, 0);
    assert.equal(readout(store.of("home"), "mood"), null);
    assert.equal(emptyReason("mood", store.of("home")), "Shown for 2 or more people");
    assert.ok(![...store.of("home")!.mood, ...store.of("home")!.health, ...store.of("home")!.low[44]].some((r) => r.value === 12 || r.value === 34), "no private value is kept");
  });

  test("an empty place has no reading, and a place whose group left reads nothing now", () => {
    const store = new PlaceReadingStore();
    store.watch(["empty"]);
    store.ingest(frame(0, at("shop", "a", "b"), { a: v(50, 50), b: v(50, 50) }));
    assert.equal(store.of("empty")?.mood.length, 0);
    assert.equal(readout(store.of("empty"), "mood", store.tick), null);
    assert.equal(emptyReason("mood", store.of("empty")), "No readings yet");
    store.ingest(frame(1, at("shop", "a"), { a: v(50, 50) }));
    assert.equal(readout(store.of("shop"), "mood", store.tick), null, "one person left: the old average is not now");
    assert.equal(emptyReason("mood", store.of("shop")), "Nobody there now");
  });
});

describe("health", () => {
  test("counts each worn down person once per threshold, of the people there, never from a group too small", () => {
    const store = new PlaceReadingStore();
    store.ingest(frame(0, at("a", "p1", "p2", "p3", "p4"), { p1: v(50, 20), p2: v(50, 44), p3: v(50, 45), p4: v(50, 90) }));
    store.ingest(frame(1, at("a", "p1", "p2", "p3", "p4"), { p1: v(50, 20), p2: v(50, 70), p3: v(50, 45), p4: v(50, 90) }));
    const a = store.of("a")!;
    assert.deepEqual(a.low[44].map((r) => [r.value, r.weight]), [[2, 4], [1, 4]], "at or below 44: p1 and p2, then p1 only, of 4 each time");
    assert.equal(a.lowPeople[44].size, 2, "p1 repeated, counted once");
    assert.equal(a.lowPeople[30].size, 1);
    assert.equal(a.lowPeople[60].size, 3);
    const read = readout(a, "health", store.tick, 44);
    assert.deepEqual([read?.value, read?.of, read?.people], [1, 4, 2]);
    store.watch(["quiet"]);
    store.ingest(frame(2, [...at("a", "p1", "p2", "p3", "p4"), ...at("quiet", "q")], { p1: v(50, 20), p2: v(50, 70), p3: v(50, 45), p4: v(50, 90), q: v(50, 5) }));
    assert.equal(store.of("quiet")?.lowPeople[30].size, 0, "a lone person's low energy is not counted or shown");
  });

  test("zero below the threshold is a measurement for a real group, not missing", () => {
    const store = new PlaceReadingStore();
    store.ingest(frame(0, at("a", "p1", "p2"), { p1: v(50, 80), p2: v(50, 90) }));
    assert.equal(readout(store.of("a"), "health", store.tick, 44)?.value, 0);
    assert.equal(readout(store.of("a"), "health", store.tick, 44)?.of, 2);
  });
});

describe("per-arm measures", () => {
  test("two runs from the same start read apart, each equal to its own raw frames", () => {
    const scope: Scope = { value: "a", label: "a", ids: ["a"], kind: "place" };
    const run = (energy: number, leave: boolean): PlaceReadingStore => {
      const store = new PlaceReadingStore();
      store.ingest(frame(0, at("a", "p1", "p2"), { p1: v(60, energy), p2: v(40, energy) }, 5));
      if (leave) store.ingest(frame(1, [{ id: "p1", moving: false, place: "a" }, { id: "p2", moving: false, place: "b" }], { p1: v(60, energy), p2: v(40, energy) }, 5));
      return store;
    };
    const base = summarizeRun(run(80, false), scope);
    const changed = summarizeRun(run(30, false), scope);
    assert.deepEqual([base.health?.low, base.health?.of, changed.health?.low, changed.health?.of], [0, 2, 2, 2], "same start, one changed input, two outcomes");
    assert.deepEqual([base.mood?.now, base.mood?.day, base.mood?.samples], [50, 50, 2]);
    const gone = summarizeRun(run(80, true), scope);
    assert.equal(gone.health, null, "one person left, so nothing is read now");
    assert.equal(gone.visits, 0);
  });
});

test("the frame note carries vitals and the tick length and nothing from other projects", () => {
  const detail = { projectId: "p", tick: 3, time: "10:03", tickMinutes: 5, agents: [{ id: "a", place: "shop", moving: false }], vitals: { a: { mood: 60, energy: 70, budget: 12, name: "Ana" }, bad: { mood: "x" } } };
  const read = readingFrame(detail, "p");
  assert.deepEqual(read?.vitals, { a: { mood: 60, energy: 70 } }, "budgets and names are dropped");
  assert.equal(read?.tickMinutes, 5);
  assert.equal(readingFrame(detail, "other"), null);
});
