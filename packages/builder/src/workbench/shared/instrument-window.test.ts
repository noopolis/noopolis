import assert from "node:assert/strict";
import { describe, test } from "vitest";
import { PlaceReadingStore, placeAsOf, type ReadingAgent } from "./instrument-readings.ts";
import type { ReadingVitals } from "./instrument-vitals.ts";

const vit: Record<string, ReadingVitals> = { a: { mood: 60, energy: 20, hunger: 30 }, b: { mood: 40, energy: 80, hunger: 50 }, c: { mood: 50, energy: 50, hunger: 10 }, d: { mood: 70, energy: 90, hunger: 0 } };
const agents: ReadingAgent[] = Object.keys(vit).map((id) => ({ id, place: "home", moving: false }));
const frame = (tick: number) => ({ tick, time: "", agents, vitals: vit, tickMinutes: 10 });
const run = (to: number, store = new PlaceReadingStore(), from = 0): PlaceReadingStore => { for (let t = from; t <= to; t++) store.ingest(frame(t)); return store; };

describe("the 24 hour window in a replay and across a reload", () => {
  test("a replay at tick 1 counts only the readings made by tick 1, never the live window ahead of it", () => {
    const live = run(16);
    const home = live.of("home")!;
    assert.equal(home.window.stats(live.minute!)?.samples, 17 * 4, "live holds every tick so far");
    const past = placeAsOf(home, 1)!;
    assert.equal(past.window.stats(0)?.samples, 8, "ticks 0 and 1, four residents each");
    assert.equal(past.window.distinct(0).size, 4);
    assert.equal(past.mood.at(-1)?.tick, 1, "the mood series is cut too");
    assert.equal(past.visits, home.visitSeries.find((r) => r.tick === 1)?.value);
    assert.equal(placeAsOf(home, undefined), home, "no cursor is the live run");
  });
  test("the 24 hours of a replay end at its own last reading, and a replay older than the page kept reads none, never a short window", () => {
    const early = run(160);
    assert.equal(placeAsOf(early.of("home"), 20)!.window.stats(0), null, "ticks 0 to 16 were dropped as old by tick 160, so a replay at tick 20 has lost part of its day");
    assert.equal(placeAsOf(early.of("home"), 150)!.window.stats(0), null, "ticks 7 to 16 of its day were dropped too");
    const same = run(150);
    assert.equal(placeAsOf(same.of("home"), 150)!.window.stats(0)?.samples, 144 * 4, "144 ten minute ticks make 24 hours");
  });
  test("a reopened page takes back the window up to its saved moment and counts on as the first page did", () => {
    const first = run(52);
    const saved = JSON.parse(JSON.stringify(first.exportWindows())) as NonNullable<ReturnType<PlaceReadingStore["exportWindows"]>>;
    const reopened = new PlaceReadingStore();
    reopened.importWindows(saved, 52);
    reopened.ingest(frame(52));
    const a = first.of("home")!.window, b = reopened.of("home")!.window;
    assert.equal(a.stats(first.minute!)?.samples, 53 * 4);
    assert.equal(b.stats(reopened.minute!)?.samples, 53 * 4, "212 readings, not four");
    assert.equal(b.distinct(reopened.minute!).size, 4);
    assert.equal(b.distinctLow(30, reopened.minute!).size, a.distinctLow(30, first.minute!).size);
    const behind = new PlaceReadingStore();
    behind.importWindows(saved, 10);
    behind.ingest(frame(10));
    assert.equal(behind.of("home")!.window.stats(behind.minute!)?.samples, 11 * 4, "readings after the saved moment are dropped, never kept");
    const into = new PlaceReadingStore();
    into.ingest(frame(0));
    into.importWindows(saved, 52);
    assert.equal(into.of("home")!.window.stats(0)?.samples, 4, "a store that has read a frame refuses saved windows");
  });
});
