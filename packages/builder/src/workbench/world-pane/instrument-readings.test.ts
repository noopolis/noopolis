import assert from "node:assert/strict";
import { describe, test } from "vitest";
import { PlaceReadingStore, sampledWindow, sparkPath, type ReadingAgent } from "./instrument-readings.ts";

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
});
