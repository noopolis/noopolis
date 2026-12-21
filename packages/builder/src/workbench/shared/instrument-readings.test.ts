import assert from "node:assert/strict";
import { describe, test } from "vitest";
import { PlaceReadingStore, readout, sampledWindow, sparkPath, sparkPathOf, type ReadingAgent } from "./instrument-readings.ts";

const frame = (tick: number, agents: ReadingAgent[]) => ({ tick, time: `10:${String(tick).padStart(2, "0")}`, agents });

describe("place readings", () => {
  test("counts people waiting at a door and arrivals seen between frames", () => {
    const store = new PlaceReadingStore();
    store.ingest(frame(0, [{ id: "a", place: "bank", moving: false }, { id: "b", to: "bank", moving: true, waiting: true }]));
    assert.equal(store.of("bank")?.visits, 0, "someone already inside is not an arrival");
    assert.equal(store.of("bank")?.queue.at(-1)?.value, 1);
    store.ingest(frame(1, [{ id: "a", place: "bank", moving: false }, { id: "b", place: "bank", moving: false }]));
    assert.equal(store.of("bank")?.visits, 1);
    assert.equal(store.of("bank")?.queue.at(-1)?.value, 0);
    assert.equal(store.of("bank")?.people.size, 1);
  });

  test("a tick going backwards restarts the readings", () => {
    const store = new PlaceReadingStore();
    store.ingest(frame(5, [{ id: "a", to: "bank", moving: true, waiting: true }]));
    store.ingest(frame(2, []));
    assert.equal(store.of("bank"), undefined);
  });

  test("thins to the sampling interval inside a 60 tick window", () => {
    const series = Array.from({ length: 100 }, (_, tick) => ({ tick, time: "", value: tick }));
    assert.equal(sampledWindow(series, 1).length, 60);
    assert.equal(sampledWindow(series, 5).length, 12);
    assert.equal(sampledWindow([], 1).length, 0);
    assert.equal(sparkPath([], 10, 10), "");
    assert.match(sparkPath([1, 2], 10, 10), /^M/);
  });

  test("a repeated tick and a staying visitor are not counted twice", () => {
    const store = new PlaceReadingStore();
    const inside = { id: "a", place: "bank", moving: false };
    store.ingest(frame(0, [{ id: "a", to: "bank", moving: true }]));
    store.ingest(frame(1, [inside]));
    store.ingest(frame(1, [inside]));
    store.ingest(frame(2, [inside]));
    assert.equal(store.of("bank")?.visits, 1);
    store.ingest(frame(3, [{ id: "a", to: "market", moving: true }]));
    store.ingest(frame(4, [inside]));
    assert.equal(store.of("bank")?.visits, 2, "leaving and coming back is a second real visit");
  });

  test("a jump ahead places people again without counting them and is reported as skipped", () => {
    const store = new PlaceReadingStore();
    store.watch(["bank"]);
    store.ingest(frame(0, [{ id: "a", to: "bank", moving: true }]));
    store.ingest(frame(10, [{ id: "a", place: "bank", moving: false }]));
    assert.equal(store.of("bank")?.visits, 0);
    assert.equal(store.skipped, 9);
    const path = sparkPathOf(sampledWindow(store.of("bank")!.queue, 1), 1, 100, 20);
    assert.equal((path.match(/M/g) ?? []).length, 2, "the unmeasured ticks break the line");
  });

  test("a zero reading is a measurement, a place never read is missing", () => {
    const store = new PlaceReadingStore();
    store.watch(["quiet"]);
    assert.equal(readout(store.of("quiet"), "queue"), null);
    store.ingest(frame(0, []));
    assert.deepEqual(readout(store.of("quiet"), "queue"), { value: 0, people: 0, peak: 0, of: 0 });
    assert.equal(readout(store.of("never"), "visits"), null);
  });
});
