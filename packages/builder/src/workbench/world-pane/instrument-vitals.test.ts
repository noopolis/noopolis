import assert from "node:assert/strict";
import { describe, test } from "vitest";
import { PlaceReadingStore, readout, type ReadingAgent } from "./instrument-readings.ts";
import { scopeReadings, type Scope } from "./instrument-scopes.ts";
import { summarizeRun } from "./instrument-summary.ts";
import { MIN_GROUP, type ReadingVitals } from "./instrument-vitals.ts";
import { readingFrame } from "./use-instrument-readings.ts";
import { emptyReason } from "./MeasureReadout.tsx";

type V = Record<string, ReadingVitals>;
const at = (place: string, ...ids: string[]): ReadingAgent[] => ids.map((id) => ({ id, place, moving: false }));
const frame = (tick: number, agents: ReadingAgent[], vitals?: V, tickMinutes?: number) => ({ tick, time: `10:${String(tick).padStart(2, "0")}`, agents, ...(vitals && { vitals }), ...(tickMinutes && { tickMinutes }) });
const v = (mood: number, energy: number, hunger = 10): ReadingVitals => ({ mood, energy, hunger });
const district: Scope = { value: "s", label: "s", ids: ["a", "b"], kind: "district" };

describe("mood", () => {
  test("averages the people there, weighted by people when places are combined", () => {
    const store = new PlaceReadingStore();
    store.ingest(frame(0, [...at("a", "p1", "p2"), ...at("b", "p3", "p4", "p5", "p6")], { p1: v(40, 60), p2: v(60, 80), p3: v(10, 20), p4: v(10, 20), p5: v(10, 20), p6: v(30, 40) }, 1));
    assert.equal(store.of("a")?.mood[0]?.value, 50);
    const both = scopeReadings(store, district);
    assert.equal(both?.mood[0]?.value, (100 + 60) / 6, "by people, not an average of two averages");
    assert.equal(both?.mood[0]?.weight, 6);
    assert.equal(both?.window.distinct(store.minute!).size, 6, "six distinct people stand behind it");
  });

  test("the 24 hour average keeps every eligible reading by simulated time, whatever the chart retains (regression: 0 over 1440 instead of 50 over 2880)", () => {
    const store = new PlaceReadingStore();
    // One minute ticks for 1440 ticks, two people at mood 50: the window holds every one of them.
    for (let tick = 0; tick < 1440; tick++) store.ingest(frame(tick, at("a", "p1", "p2"), { p1: v(50, 80), p2: v(50, 80) }, 1));
    const day = store.of("a")!.window.stats(store.minute!);
    assert.deepEqual([day?.value, day?.samples, day?.ticks, day?.resolution], [50, 2880, 1440, 1]);
    assert.ok(store.of("a")!.mood.length <= 720, "the chart history stays capped on its own");
  });

  test("a reading leaves the window exactly 24 hours after it, and not a tick before", () => {
    const store = new PlaceReadingStore();
    store.ingest(frame(0, at("a", "p1", "p2"), { p1: v(100, 80), p2: v(100, 80) }, 1));
    store.ingest(frame(1, at("a", "p3", "p4"), { p3: v(0, 80), p4: v(0, 80) }, 1));
    const at1439 = (tick: number) => { const s = new PlaceReadingStore(); s.ingest(frame(0, at("a", "p1", "p2"), { p1: v(100, 80), p2: v(100, 80) }, 1)); s.ingest(frame(tick, at("a", "p3", "p4"), { p3: v(0, 80), p4: v(0, 80) }, 1)); return s; };
    const inside = at1439(1440);
    assert.deepEqual([inside.of("a")!.window.stats(inside.minute!)?.samples, inside.of("a")!.window.stats(inside.minute!)?.value], [2, 0], "tick 0 is exactly 24 h old at tick 1440: outside (now - 24 h, now]");
    const edge = at1439(1439);
    assert.deepEqual([edge.of("a")!.window.stats(edge.minute!)?.samples, edge.of("a")!.window.stats(edge.minute!)?.value], [4, 50], "one tick earlier it is still inside");
    assert.deepEqual([...edge.of("a")!.window.distinct(edge.minute!)].sort(), ["p1", "p2", "p3", "p4"]);
    assert.deepEqual([...inside.of("a")!.window.distinct(inside.minute!)].sort(), ["p3", "p4"], "people seen only before the cutoff are not in the period");
    // The window also moves when this place gets no new reading: a group that left ages out against the store's clock.
    inside.ingest(frame(1441, at("b", "q1", "q2"), { q1: v(10, 10), q2: v(10, 10) }, 1));
    assert.equal(inside.of("a")!.window.stats(inside.minute!)?.samples, 2);
    inside.ingest(frame(2881, at("b", "q1", "q2"), { q1: v(10, 10), q2: v(10, 10) }, 1));
    assert.equal(inside.of("a")!.window.stats(inside.minute!), null, "nothing left in the window is no reading, not zero");
  });

  test("a repeated tick replaces its reading, a gap is not measured, and a reset starts a new period", () => {
    const store = new PlaceReadingStore();
    store.ingest(frame(0, at("a", "p1", "p2"), { p1: v(20, 50), p2: v(20, 50) }, 1));
    store.ingest(frame(0, at("a", "p1", "p2"), { p1: v(80, 50), p2: v(80, 50) }, 1));
    assert.deepEqual([store.of("a")!.window.stats(0)?.samples, store.of("a")!.window.stats(0)?.value], [2, 80], "one tick, counted once, with its latest values");
    store.ingest(frame(10, at("a", "p1", "p2"), { p1: v(40, 50), p2: v(40, 50) }, 1));
    const gap = store.of("a")!.window.stats(store.minute!);
    assert.deepEqual([gap?.samples, gap?.ticks, gap?.value], [4, 2, 60], "ticks 1 to 9 were never measured, so they are not in the denominator");
    store.ingest(frame(3, at("a", "p1", "p2"), { p1: v(5, 50), p2: v(5, 50) }, 1));
    assert.deepEqual([store.of("a")!.window.stats(store.minute!)?.samples, store.of("a")!.window.stats(store.minute!)?.value], [2, 5], "a tick going backwards restarts the readings");
  });

  test("the window stays bounded at any tick rate and says when it merged", () => {
    const store = new PlaceReadingStore();
    const tickMinutes = 1 / 60; // one second ticks: a day is 86,400
    for (let tick = 0; tick < 40_000; tick++) store.ingest(frame(tick, at("a", "p1", "p2"), { p1: v(50, 80), p2: v(50, 80) }, tickMinutes));
    const day = store.of("a")!.window.stats(store.minute!)!;
    assert.equal(day.samples, 80_000, "merging keeps every reading in the total");
    assert.ok(day.ticks <= 17_280, `bounded entries: ${day.ticks}`);
    assert.ok(day.resolution > 1, "and the card says it merged");
  });

  test("distinct people and energy shares are by period, and the sampling choice does not change them", () => {
    const store = new PlaceReadingStore();
    store.ingest(frame(0, at("a", "gone1", "gone2"), { gone1: v(50, 20), gone2: v(50, 20) }, 1));
    for (let tick = 1; tick <= 1500; tick++) store.ingest(frame(tick, at("a", "p1", "p2"), { p1: v(50, 90), p2: v(50, tick === 1500 ? 30 : 90) }, 1));
    const w = store.of("a")!.window;
    assert.deepEqual([...w.distinct(store.minute!)].sort(), ["p1", "p2"], "gone1 and gone2 were last seen over 24 h ago");
    assert.deepEqual([...w.distinctLow(30, store.minute!)], ["p2"]);
    assert.deepEqual(w.lowShare(30, store.minute!), { low: 1, of: 2 * 1440 });
    assert.equal(w.stats(store.minute!)?.samples, 2 * 1440);
  });

  test("fewer than the smallest group reads nothing and says why, instead of showing one person", () => {
    assert.equal(MIN_GROUP, 2);
    const store = new PlaceReadingStore();
    store.ingest(frame(0, at("home", "solo"), { solo: v(12, 34) }));
    assert.equal(store.of("home")?.mood.length, 0);
    assert.equal(readout(store.of("home"), "mood"), null);
    assert.equal(emptyReason("mood", store.of("home")), "Fewer than 2 people with readings");
    assert.ok(![...store.of("home")!.mood, ...store.of("home")!.low[44]].some((r) => r.value === 12 || r.value === 34), "no private value is kept");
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
    assert.equal(emptyReason("mood", store.of("shop")), "Fewer than 2 people with readings", "someone remains, so it is not Nobody there");
    store.ingest(frame(2, [], { }));
    assert.equal(emptyReason("mood", store.of("shop")), "Nobody there now");
    const bare = new PlaceReadingStore();
    bare.ingest(frame(0, at("shop", "a", "b")));
    assert.equal(emptyReason("mood", bare.of("shop")), "No readings yet", "no vitals in the frame at all");
  });
});

describe("energy", () => {
  test("counts each worn down person once per threshold, of the people there, never from a group too small", () => {
    const store = new PlaceReadingStore();
    store.ingest(frame(0, at("a", "p1", "p2", "p3", "p4"), { p1: v(50, 20), p2: v(50, 44), p3: v(50, 45), p4: v(50, 90) }));
    store.ingest(frame(1, at("a", "p1", "p2", "p3", "p4"), { p1: v(50, 20), p2: v(50, 70), p3: v(50, 45), p4: v(50, 90) }));
    const a = store.of("a")!;
    assert.deepEqual(a.low[44].map((r) => [r.value, r.weight]), [[2, 4], [1, 4]], "at or below 44: p1 and p2, then p1 only, of 4 each time");
    assert.equal(a.window.distinctLow(44, store.minute ?? 0).size, 0, "no tick length known yet, so no window");
    const read = readout(a, "energy", store.tick);
    assert.deepEqual([read?.value, read?.of], [1, 4]);
    store.watch(["quiet"]);
    store.ingest(frame(2, [...at("a", "p1", "p2", "p3", "p4"), ...at("quiet", "q")], { p1: v(50, 20), p2: v(50, 70), p3: v(50, 45), p4: v(50, 90), q: v(50, 5) }));
    assert.equal(store.of("quiet")?.low[30].length, 0, "a lone person's low energy is not counted or shown");
  });

  test("zero below the threshold is a measurement for a real group, not missing", () => {
    const store = new PlaceReadingStore();
    store.ingest(frame(0, at("a", "p1", "p2"), { p1: v(50, 80), p2: v(50, 90) }));
    assert.equal(readout(store.of("a"), "energy", store.tick)?.value, 0);
    assert.equal(readout(store.of("a"), "energy", store.tick)?.of, 2);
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
    assert.deepEqual([base.energy?.low, base.energy?.of, changed.energy?.low, changed.energy?.of], [0, 2, 2, 2], "same start, one changed input, two outcomes");
    assert.deepEqual([base.mood?.now, base.mood?.day, base.mood?.samples], [50, 50, 2]);
    const gone = summarizeRun(run(80, true), scope);
    assert.equal(gone.energy, null, "one person left, so nothing is read now");
    assert.equal(gone.visits, 0);
  });
});

test("the frame note carries vitals and the tick length and nothing from other projects", () => {
  const detail = { projectId: "p", tick: 3, time: "10:03", tickMinutes: 5, agents: [{ id: "a", place: "shop", moving: false }], vitals: { a: { mood: 60, energy: 70, hunger: 20, budget: 12, name: "Ana" }, bad: { mood: "x" } } };
  const read = readingFrame(detail, "p");
  assert.deepEqual(read?.vitals, { a: { mood: 60, energy: 70, hunger: 20 } }, "budgets and names are dropped");
  assert.equal(read?.tickMinutes, 5);
  assert.equal(readingFrame(detail, "other"), null);

});

describe("review 046475ddd regressions", () => {
  test("five second ticks keep exactly 24 hours of readings at every boundary (float cutoff regression)", () => {
    const store = new PlaceReadingStore();
    const m = 5 / 60;
    const sizes: number[] = [];
    for (let tick = 0; tick <= 17_283; tick++) {
      store.ingest(frame(tick, at("a", "p1", "p2"), { p1: v(50, 80), p2: v(50, 80) }, m));
      if (tick >= 17_280) sizes.push(store.of("a")!.window.stats(store.minute!)!.samples);
    }
    assert.deepEqual(sizes, [34_560, 34_560, 34_560, 34_560], "never an expired reading kept, never a merge");
    assert.equal(store.of("a")!.window.stats(store.minute!)!.resolution, 1);
  });

  test("a tick replaced by a different group leaves no displaced resident behind, and an emptied group reads nothing", () => {
    const store = new PlaceReadingStore();
    store.ingest(frame(0, at("a", "old", "b"), { old: v(90, 80), b: v(90, 80) }, 1));
    store.ingest(frame(0, at("a", "new", "b"), { new: v(90, 80), b: v(90, 80) }, 1));
    const w = store.of("a")!.window;
    assert.deepEqual([w.stats(0)?.samples, w.distinct(0).size, w.distinct(0).has("old")], [2, 2, false]);
    store.ingest(frame(0, [], {}, 1));
    assert.equal(w.stats(0), null, "no group, no 24 hour reading");
    assert.equal(w.distinct(0).size, 0);
    assert.equal(readout(store.of("a"), "mood", 0), null, "current mood is not kept for an empty place");
  });

  test("Symptoms is not a zero where no group of two was ever observed", () => {
    const store = new PlaceReadingStore();
    store.watch(["a"]);
    store.ingest(frame(0, at("a", "p1"), { p1: v(70, 80) }, 1));
    store.ingest(frame(1, at("a", "p1"), { p1: v(70, 80) }, 1));
    assert.equal(readout(store.of("a"), "symptoms"), null, "one person is no coverage");
    store.ingest(frame(2, [], {}, 1));
    assert.equal(readout(store.of("a"), "symptoms"), null, "an empty vitals map is no coverage");
    store.ingest(frame(3, at("a", "p1", "p2"), { p1: v(70, 80), p2: v(70, 80) }, 1));
    assert.equal(readout(store.of("a"), "symptoms")?.value, 0, "a covered group with no new case is a measured zero");
  });
});
