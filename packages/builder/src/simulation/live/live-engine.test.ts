import assert from "node:assert/strict";
import { test } from "vitest";
import { CHECK_WORLD_TIMEOUT_MS, RECORD_WORKER_SHIM } from "./live-engine.ts";

interface Message { type: string; events?: { kind: string }[]; tick?: number | { events: { kind: string }[] } }

test("checkWorldInput allows at least 60 seconds for large city workers to open", () => {
  assert.ok(CHECK_WORLD_TIMEOUT_MS >= 60_000);
});

test("the world worker records every event but sends the page no boarding or alighting", () => {
  const posted: Message[] = [], recorded: Message[] = [];
  const worker: { onmessage(event: unknown): void; postMessage(message: Message): void } = { onmessage: () => {}, postMessage: (message) => void posted.push(message) };
  new Function("self", RECORD_WORKER_SHIM)(worker);
  worker.onmessage({ data: { type: "record-to", port: { postMessage: (message: Message) => recorded.push(message), close() {} } } });
  const events = [{ kind: "service.boarded" }, { kind: "presence.left" }, { kind: "service.alighted" }];
  worker.postMessage({ type: "seek-progress", tick: 2, events });
  worker.postMessage({ type: "frame", frame: { tick: 3 }, events } as Message);
  assert.deepEqual(posted.map((message) => message.events?.map((event) => event.kind)), [["presence.left"], ["presence.left"]]);
  const line = recorded[0]?.tick;
  assert.deepEqual(typeof line === "object" ? line.events.map((event) => event.kind) : [], ["service.boarded", "presence.left", "service.alighted"]);
});
