// Walk node heights ride in the session input for What if door comparisons only. They are read off the keyed walk
// network and the world never reads them, so they stay out of the session's identity: a run saved before they were
// kept previews and resumes as the same session, and its world replies the same, while a real design change does not.
import assert from "node:assert/strict";
import { once } from "node:events";
import { Worker } from "node:worker_threads";
import { test } from "vitest";
import { cafe } from "./branch-arm-test-support.ts";
import { prepareSession, sessionKey } from "../src/simulation/live/session-compile.ts";
import { layoutDoor } from "../src/simulation/live/branch-trace.ts";
import { worldWorkerSource } from "../src/simulation/live/live-engine.ts";
import type { SessionInput } from "../src/simulation/live/live-types.ts";
import { checkpointFrame, checkpointSource } from "../src/workbench/timeline/session-resume.ts";
import type { RecordedTick } from "../src/workbench/timeline/live-replay.ts";

function withoutHeights(input: SessionInput): SessionInput {
  const legacy = { ...input };
  delete legacy.walkHeights;
  return legacy;
}

test("a run saved before walk heights were kept previews as the same session, and a design change does not", async () => {
  const { input, key } = prepareSession(cafe());
  assert.ok(input?.walkHeights?.length, "the comparisons still have the heights");
  assert.ok(layoutDoor(input, "home-hayes"), "and the doors they find");
  const old = withoutHeights(input);
  assert.equal(sessionKey(old), key);
  const saved = { tick: 130, source: await checkpointSource(sessionKey(old)), recording: "run" };
  const row: RecordedTick = { recording: "run", frame: { tick: 130, loop: 0, agents: [] }, simTime: 0, localMinute: 0, events: [], messages: [], actResults: [] };
  assert.equal(await checkpointFrame(saved, checkpointSource(key), async () => row, () => {}), row, "the saved frame previews the resumed run");
  const changed = cafe();
  changed.liveSession = { ...changed.liveSession, startMinute: (changed.liveSession?.startMinute ?? 0) + 15 };
  const other = prepareSession(changed).key;
  assert.notEqual(other, key);
  assert.equal(await checkpointFrame(saved, checkpointSource(other), async () => row, () => {}), null, "a changed design does not");
});

test("the world replies the same to a session with and without walk heights", async () => {
  const { input } = prepareSession(cafe());
  const source = 'const {parentPort} = require("node:worker_threads"); globalThis.WorkerGlobalScope = class {}; globalThis.self = new WorkerGlobalScope(); self.postMessage = m => parentPort.postMessage(m); parentPort.on("message", data => self.onmessage({data}));\n' + worldWorkerSource();
  const workers = [0, 1].map(() => new Worker(source, { eval: true }));
  try {
    for (let i = 0; i <= 150; i++) {
      const replies = await Promise.all(workers.map(async (worker, j) => {
        const reply = once(worker, "message");
        worker.postMessage(i === 0 ? { type: "open", input: j ? input : withoutHeights(input!) } : { type: "step" });
        return (await reply)[0] as { type: string };
      }));
      assert.equal(replies[0]!.type, "frame");
      assert.deepEqual(replies[0], replies[1]);
    }
  } finally {
    await Promise.all(workers.map((worker) => worker.terminate()));
  }
}, 60_000);
