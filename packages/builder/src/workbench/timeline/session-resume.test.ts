import assert from "node:assert/strict";
import { test } from "vitest";
import { resumeWorld } from "./session-resume.ts";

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
