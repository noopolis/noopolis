import assert from "node:assert/strict";
import { describe, test } from "vitest";
import { PlaceReadingStore, readout, seriesOf, type ReadingAgent } from "./instrument-readings.ts";
import { scopeReadings } from "./instrument-scopes.ts";
import { DEFAULT_OPTIONS, symptomCount, type ReadingVitals } from "./instrument-vitals.ts";

const well: ReadingVitals = { mood: 80, energy: 80, hunger: 10 };
const tired: ReadingVitals = { ...well, energy: 40 };
const unwell: ReadingVitals = { mood: 50, energy: 40, hunger: 70 };
const stand = (place: string, ...ids: string[]): ReadingAgent[] => ids.map((id) => ({ id, place, moving: false }));
const walk = (...ids: string[]): ReadingAgent[] => ids.map((id) => ({ id, moving: true }));
const frame = (tick: number, agents: ReadingAgent[], vitals: Record<string, ReadingVitals>) => ({ tick, time: `10:${String(tick).padStart(2, "0")}`, agents, vitals, tickMinutes: 1 });
const cases = (store: PlaceReadingStore, place: string, o = DEFAULT_OPTIONS) => seriesOf(store.of(place)!, "symptoms", o).at(-1)?.value;

describe("simulated symptoms and the case counter", () => {
  test("symptoms are fictional bands of the session vitals: tired, hungry, low mood", () => {
    assert.deepEqual([symptomCount(well), symptomCount(tired), symptomCount(unwell)], [0, 1, 3]);
  });

  test("a person counts once, where they first show symptoms, never at the baseline frame", () => {
    const store = new PlaceReadingStore();
    store.ingest(frame(0, stand("cafe", "a", "b", "c"), { a: tired, b: well, c: well }));
    assert.equal(cases(store, "cafe"), 0, "someone already tired at the baseline is not a new case");
    store.ingest(frame(1, stand("cafe", "a", "b", "c"), { a: tired, b: tired, c: well }));
    store.ingest(frame(2, stand("cafe", "a", "b", "c"), { a: well, b: tired, c: well }));
    store.ingest(frame(3, stand("cafe", "a", "b", "c"), { a: tired, b: tired, c: well }));
    assert.equal(cases(store, "cafe"), 1, "b only: a was a case at the baseline, and b repeats");
    assert.equal(cases(store, "cafe", { ...DEFAULT_OPTIONS, level: 2 }), 0);
    store.ingest(frame(4, stand("cafe", "a", "b", "c"), { a: well, b: unwell, c: well }));
    assert.equal(cases(store, "cafe", { ...DEFAULT_OPTIONS, level: 2 }), 1, "2 or more symptoms counts b once more at its own level");
    assert.equal(cases(store, "cafe"), 1, "and still one case at 1 or more");
  });

  test("a case on the road counts at the place they left, only when transit is included and a group travels", () => {
    const store = new PlaceReadingStore();
    store.ingest(frame(0, [...stand("home", "a", "b"), ...stand("shop", "c", "d")], { a: well, b: well, c: well, d: well }));
    store.ingest(frame(1, [...stand("home", "a", "b"), ...stand("shop", "c"), ...walk("d")], { a: well, b: well, c: well, d: tired }));
    assert.equal(cases(store, "shop"), 0, "one traveller is too few to read");
    store.ingest(frame(2, [...stand("home", "a"), ...walk("b", "d")], { a: well, b: tired, d: tired }));
    // b left home; d left the shop earlier, was alone on the road, and is counted once now that two travel.
    assert.equal(cases(store, "home", { ...DEFAULT_OPTIONS, transit: true }), 1);
    assert.equal(cases(store, "home"), 0, "places only: a person on the road is not a case at a place");
    assert.equal(cases(store, "shop", { ...DEFAULT_OPTIONS, transit: true }), 1);
  });

  test("a jump of the clock re-marks people without counting, and a lone person never shows", () => {
    const store = new PlaceReadingStore();
    store.ingest(frame(0, stand("a", "p1", "p2"), { p1: well, p2: well }));
    store.ingest(frame(9, stand("a", "p1", "p2"), { p1: tired, p2: tired }));
    assert.equal(cases(store, "a"), 0, "the change happened inside an unmeasured gap");
    store.ingest(frame(10, stand("lone", "q"), { q: tired }));
    store.ingest(frame(11, stand("lone", "q"), { q: unwell }));
    assert.equal(cases(store, "lone"), undefined, "a lone person is no coverage, so no figure at all");
  });

  test("a district or city adds its places' new cases, and the readout is a count with zero a reading", () => {
    const store = new PlaceReadingStore();
    store.ingest(frame(0, [...stand("a", "p1", "p2"), ...stand("b", "p3", "p4")], { p1: well, p2: well, p3: well, p4: well }));
    store.ingest(frame(1, [...stand("a", "p1", "p2"), ...stand("b", "p3", "p4")], { p1: tired, p2: well, p3: tired, p4: well }));
    const city = scopeReadings(store, { value: "s", label: "s", ids: ["a", "b"], kind: "district" });
    assert.equal(readout(city, "symptoms")?.value, 2);
    assert.equal(readout(store.of("a"), "symptoms", undefined, { ...DEFAULT_OPTIONS, level: 2 })?.value, 0, "zero is a reading");
  });

  test("a same-tick correction is final: the only group removed leaves no reading, the only onset removed is retracted", () => {
    const covered = new PlaceReadingStore();
    covered.ingest(frame(0, stand("a", "p1", "p2"), { p1: well, p2: well }));
    covered.ingest(frame(0, [], {}));
    assert.equal(cases(covered, "a"), undefined, "no qualifying observation is left, so no zero");
    const onset = new PlaceReadingStore();
    onset.ingest(frame(0, stand("a", "p1", "p2"), { p1: well, p2: well }));
    onset.ingest(frame(1, stand("a", "p1", "p2"), { p1: unwell, p2: well }));
    assert.equal(cases(onset, "a"), 1);
    onset.ingest(frame(1, stand("a", "p1", "p2"), { p1: well, p2: well }));
    assert.equal(cases(onset, "a"), 0, "the final frames alone show no onset");
    onset.ingest(frame(2, stand("a", "p1", "p2"), { p1: unwell, p2: well }));
    assert.equal(cases(onset, "a"), 1, "and a real onset later still counts once");
  });

  test("a visit is known from the frame even when its vitals are missing, so the next onset is not attributed to an older place", () => {
    const store = new PlaceReadingStore();
    store.ingest(frame(0, stand("home", "p1", "p2"), { p1: well, p2: well }));
    store.ingest(frame(1, stand("shop", "p1", "p2"), {}));
    store.ingest(frame(2, walk("p1", "p2"), { p1: unwell, p2: unwell }));
    const o = { ...DEFAULT_OPTIONS, transit: true };
    assert.equal(cases(store, "home", o), 0, "nothing is attributed to home");
    assert.equal(store.of("shop")?.caseRun.transit[1], 2, "the observed shop visit is where they left");
  });
});
