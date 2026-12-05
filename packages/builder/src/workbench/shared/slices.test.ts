import assert from "node:assert/strict";
import { test } from "vitest";
import { runInSlices, yieldToPage } from "./slices.ts";

function* counted(log: string[]): Generator<void, string, void> {
  try {
    for (const step of ["one", "two", "three"]) {
      log.push(step);
      yield;
    }
    return "done";
  } finally {
    log.push("released");
  }
}

test("steps run back to back within a slice and the result comes back", async () => {
  const log: string[] = [];
  let checks = 0;
  assert.equal(await runInSlices(counted(log), () => (checks++, true), 60_000), "done");
  assert.deepEqual(log, ["one", "two", "three", "released"]);
  assert.equal(checks, 1, "a slice that fits the budget yields once, before it starts");
});

test("the first slice runs in a task of its own, not in the one that asked for it", async () => {
  const log: string[] = [];
  const result = runInSlices(counted(log), () => true, 60_000);
  log.push("caller");
  assert.equal(await result, "done");
  assert.deepEqual(log, ["caller", "one", "two", "three", "released"]);
});

test("an exhausted slice gives the thread back before the next step", async () => {
  const log: string[] = [];
  const result = runInSlices(counted(log), () => true, 0);
  const port = new MessageChannel();
  port.port1.onmessage = () => { log.push("page"); port.port1.close(); };
  port.port2.postMessage(null);
  assert.equal(await result, "done");
  assert.deepEqual(log, ["one", "page", "two", "three", "released"]);
});

test("closing between slices abandons the steps and releases what they held", async () => {
  const log: string[] = [];
  assert.equal(await runInSlices(counted(log), () => !log.length, 0), undefined);
  assert.deepEqual(log, ["one", "released"]);
});

test("a step that yields a promise ends its slice, and the next waits for it to settle", async () => {
  const log: string[] = [];
  let settle = (): void => {};
  const linked = new Promise<void>((done) => { settle = done; });
  function* waiting(): Generator<Promise<void> | void, string, void> {
    log.push("start");
    yield linked;
    log.push("after");
    return "done";
  }
  const result = runInSlices(waiting(), () => true, 60_000);
  for (let task = 0; task < 5; task++) await yieldToPage();
  assert.deepEqual(log, ["start"], "the step after the promise waits for it");
  settle();
  assert.equal(await result, "done");
  assert.deepEqual(log, ["start", "after"]);
});

test("a step that took over half the budget ends its slice, since the next may take as long", async () => {
  const log: string[] = [];
  const port = new MessageChannel();
  port.port1.onmessage = () => { log.push("page"); port.port1.close(); };
  function* slow(): Generator<void, void, void> {
    const end = performance.now() + 6;
    while (performance.now() < end) { /* a step of 6 ms */ }
    log.push("slow");
    port.port2.postMessage(null); // the page's next task, queued before the runner gives the thread back
    yield;
    log.push("next");
  }
  await runInSlices(slow(), () => true, 10);
  assert.deepEqual(log, ["slow", "page", "next"]);
});
