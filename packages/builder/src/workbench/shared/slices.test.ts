import assert from "node:assert/strict";
import { test } from "vitest";
import { runInSlices } from "./slices.ts";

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
  assert.equal(checks, 0, "a slice that fits the budget never yields");
});

test("an exhausted slice gives the thread back before the next step", async () => {
  const log: string[] = [];
  const port = new MessageChannel();
  port.port1.onmessage = () => { log.push("page"); port.port1.close(); };
  port.port2.postMessage(null);
  assert.equal(await runInSlices(counted(log), () => true, 0), "done");
  assert.deepEqual(log, ["one", "page", "two", "three", "released"]);
});

test("closing between slices abandons the steps and releases what they held", async () => {
  const log: string[] = [];
  let open = true;
  const result = runInSlices(counted(log), () => open, 0);
  open = false;
  assert.equal(await result, undefined);
  assert.deepEqual(log, ["one", "released"]);
});
