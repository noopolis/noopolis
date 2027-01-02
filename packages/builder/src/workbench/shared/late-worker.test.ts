import assert from "node:assert/strict";
import { afterEach, beforeEach, test, vi } from "vitest";
import { LateWorker } from "./late-worker.ts";

class FakeWorker extends EventTarget {
  sent: unknown[] = []; ended = false;
  postMessage(message: unknown): void { this.sent.push(message); }
  terminate(): void { this.ended = true; }
}
const setup = (): { minds: LateWorker; opened: FakeWorker[]; draw(): void } => {
  const opened: FakeWorker[] = [];
  let drawing = true;
  const minds = new LateWorker(() => { const next = new FakeWorker(); opened.push(next); return next; }, true, () => drawing);
  return { minds, opened, draw: () => { drawing = false; } };
};
beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });

test("the minds' worker opens after the first live picture and finds all that was said before in order", () => {
  const { minds, opened, draw } = setup(), step = { type: "society-world", tick: 0 };
  minds.postMessage({ type: "society" });
  minds.postMessage(step);
  step.tick = 9;
  vi.advanceTimersByTime(5000);
  assert.equal(opened.length, 0);
  draw();
  vi.advanceTimersByTime(100);
  assert.deepEqual(opened[0]!.sent, [{ type: "society" }, { type: "society-world", tick: 0 }]);
  const heard: unknown[] = [];
  minds.addEventListener("message", (event) => { heard.push((event as MessageEvent).data); });
  opened[0]!.dispatchEvent(new MessageEvent("message", { data: { kind: "state" } }));
  minds.postMessage({ type: "society-pause" });
  assert.deepEqual([heard, opened[0]!.sent.at(-1), opened.length], [[{ kind: "state" }], { type: "society-pause" }, 1]);
});

test("a question opens the worker at once, behind what was said before it", () => {
  const { minds, opened } = setup();
  minds.postMessage({ type: "society" });
  minds.postMessage({ type: "ask" });
  assert.deepEqual(opened.map((worker) => worker.sent), [[{ type: "society" }, { type: "ask" }]]);
  vi.advanceTimersByTime(100_000);
  assert.equal(opened.length, 1);
});

test("a run stopped before the picture never opens the worker, and a world that cannot be drawn does after a minute", () => {
  const { minds, opened } = setup();
  minds.postMessage({ type: "society" });
  minds.postMessage({ type: "society-stop" });
  vi.advanceTimersByTime(100_000);
  assert.equal(opened.length, 0);
  minds.postMessage({ type: "society", again: true });
  vi.advanceTimersByTime(61_000);
  assert.deepEqual(opened.map((worker) => worker.sent), [[{ type: "society", again: true }]]);
  minds.terminate();
  assert.ok(opened[0]!.ended);
});

test("the first live frame leaves the worker queued while map tiles are pending", () => {
  const opened: FakeWorker[] = [];
  const dataset: Record<string, string> = { worldLayer: "meshes", liveTick: "0", mapTilesPending: "4" };
  const pane = { dataset, getClientRects: () => [1] };
  vi.stubGlobal("document", { hidden: false, querySelector: () => pane });
  try {
    const minds = new LateWorker(() => { const worker = new FakeWorker(); opened.push(worker); return worker; });
    minds.postMessage({ type: "society" });
    vi.advanceTimersByTime(89_800);
    assert.equal(opened.length, 0);
    dataset.mapOpeningComplete = "";
    // A pan can add work again before the worker's next readiness check.
    vi.advanceTimersByTime(100);
    assert.deepEqual(opened.map((worker) => worker.sent), [[{ type: "society" }]]);
  } finally { vi.unstubAllGlobals(); }
});

test("a request that never answers only holds minds for 90 seconds after the first live frame", () => {
  const opened: FakeWorker[] = [];
  let drawing: true | "tiles" = true;
  const minds = new LateWorker(() => { const worker = new FakeWorker(); opened.push(worker); return worker; }, true, () => drawing);
  minds.postMessage({ type: "society" });
  vi.advanceTimersByTime(20_000);
  drawing = "tiles";
  vi.advanceTimersByTime(90_000);
  assert.equal(opened.length, 0);
  vi.advanceTimersByTime(100);
  assert.deepEqual(opened.map((worker) => worker.sent), [[{ type: "society" }]]);
});

test("explicit play or decisions release queued work and allow the next first message", () => {
  const pending = setup();
  pending.minds.postMessage({ type: "society" });
  pending.minds.prioritize();
  assert.deepEqual(pending.opened.map((worker) => worker.sent), [[{ type: "society" }]]);

  const early = setup();
  early.minds.prioritize();
  early.minds.postMessage({ type: "society-stop" });
  assert.equal(early.opened.length, 0);
  early.minds.postMessage({ type: "society" });
  assert.deepEqual(early.opened.map((worker) => worker.sent), [[{ type: "society" }]]);
});

test("saved own-choice starts its minds on the first live frame while the map still has tiles to draw", () => {
  const opened: FakeWorker[] = [];
  const dataset: Record<string, string> = { worldLayer: "meshes", mapTilesPending: "4" };
  const pane = { dataset, getClientRects: () => [1] };
  vi.stubGlobal("document", { hidden: false, querySelector: () => pane });
  try {
    const minds = new LateWorker(() => { const worker = new FakeWorker(); opened.push(worker); return worker; }, false);
    minds.postMessage({ type: "society" });
    vi.advanceTimersByTime(500);
    assert.equal(opened.length, 0);
    dataset.liveTick = "0";
    vi.advanceTimersByTime(100);
    assert.deepEqual(opened.map((worker) => worker.sent), [[{ type: "society" }]]);
  } finally { vi.unstubAllGlobals(); }
});
