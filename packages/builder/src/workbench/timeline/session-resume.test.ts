import assert from "node:assert/strict";
import { test } from "vitest";
import type { RecordedTick } from "./live-replay.ts";
import { checkpointFrame, editLeg, resumeWorld, savedCrowdStart } from "./session-resume.ts";

test("resume replays commands once and exposes only the settled tick", () => {
  const commands: unknown[] = [], shown: number[] = [];
  const worker: Pick<Worker, "onmessage" | "postMessage"> = { onmessage: null, postMessage: (command) => commands.push(command) };
  const emit = (data: unknown) => worker.onmessage?.call(worker as Worker, new MessageEvent("message", { data }));
  const acts = [{ actor: "stefan", act_id: "one", to: "cafe" }];
  resumeWorld(worker, { tick: 12, edits: [{ at: 2, acts }, { at: 5, until: 10 }] }, e => shown.push(e.data.frame.tick), assert.fail);
  for (const tick of [0, 2, 5]) emit({ type: "frame", frame: { tick } });
  emit({ type: "seek-progress", tick: 8 });
  for (const tick of [10, 12]) emit({ type: "frame", frame: { tick } });
  assert.deepEqual(commands, [
    { type: "seek", tick: 2, fidelity: "full" }, { type: "act", acts },
    { type: "seek", tick: 5, fidelity: "full" }, { type: "seek", tick: 10, fidelity: "coarse" },
    { type: "seek", tick: 12, fidelity: "full" },
  ]);
  assert.deepEqual(shown, [12]);
  commands.length = 0;
  resumeWorld(worker, { tick: 0, edits: [] }, e => shown.push(e.data.frame.tick), assert.fail);
  emit({ type: "frame", frame: { tick: 0 } });
  assert.deepEqual(commands, []);
  assert.deepEqual(shown, [12, 0]);
});

test("only a saved observation from the same world and recording can preview a resumed run", async () => {
  const saved = { source: "world-a", recording: "session-a", tick: 12 };
  const frame: RecordedTick = { recording: "session-a", frame: { tick: 12, loop: 0, agents: [] },
    simTime: 180, localMinute: 483, events: [], messages: [], actResults: [] };
  const shown: number[] = [];
  const preview = (source: string, row: RecordedTick) => checkpointFrame(saved, Promise.resolve(source), async () => row, data => shown.push(data.frame.tick));
  assert.equal(await preview("world-b", frame), null);
  assert.equal(await preview("world-a", { ...frame, recording: "session-b" }), null);
  assert.equal(await preview("world-a", { ...frame, frame: { ...frame.frame, tick: 13 } }), null);
  assert.equal(await preview("world-a", { ...frame, frame: { ...frame.frame, tick: 11 } }), null);
  assert.equal(await preview("world-a", frame), frame);
  assert.deepEqual(shown, [12]);
});

test("a saved session opens with its crowd where it came in, and one saved before that keeps its project's start", () => {
  assert.deepEqual(savedCrowdStart({ tick: 900, crowdFrom: 48 }), { from: 48 });
  assert.deepEqual(savedCrowdStart({ tick: 20, crowdLater: true }), { from: 20 }, "closed before its crowd was in");
  assert.deepEqual(savedCrowdStart({ tick: 900 }), { from: 0 }, "a record from before crowds came in late");
});

test("a leg stops for a road the visitor closed, and does an earlier day's at once", () => {
  const road = { id: "bridge", closed: true }, seek = (tick: number) => ({ type: "seek", tick, fidelity: "full" });
  assert.deepEqual(editLeg([{ at: 7, road }], 0, 0, 30), { done: 0, send: [seek(7)] });
  assert.deepEqual(editLeg([{ at: 7, road }], 0, 7, 30), { done: 1, send: [{ type: "road", ...road }, seek(30)] });
  assert.deepEqual(editLeg([{ at: 7, road }], 0, 0, 130, 100), { done: 1, send: [{ type: "road", ...road }, seek(130)] });
  assert.deepEqual(editLeg([{ at: 40, road }], 0, 7, 30), { done: 0, send: [seek(30)] }, "not before its tick");
});
