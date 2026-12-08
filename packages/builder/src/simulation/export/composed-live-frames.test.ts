import assert from "node:assert/strict";
import { test } from "vitest";
import { dispatchSseBlock, openComposedWorldStream, parseSseBlocks, type ComposedFrameEvent, type ComposedWorldState } from "./composed-live-frames.ts";

test("SSE text splits into whole blocks and keeps a torn tail for the next chunk", () => {
  const first = parseSseBlocks(': hello\n\nevent: state\ndata: {"active":false}\n\nevent: frame\ndata: {"tick":1,');
  assert.deepEqual(first.blocks, [{ event: "state", data: '{"active":false}' }]);
  assert.equal(first.rest, 'event: frame\ndata: {"tick":1,');
  const second = parseSseBlocks(`${first.rest}"frame":{}}\n\n`);
  assert.deepEqual(second.blocks, [{ event: "frame", data: '{"tick":1,"frame":{}}' }]);
  assert.equal(second.rest, "");
});

test("state and frame blocks reach their handlers; foreign or malformed blocks do not", () => {
  const states: ComposedWorldState[] = [];
  const frames: ComposedFrameEvent[] = [];
  const handlers = { onState: (s: ComposedWorldState) => states.push(s), onFrame: (f: ComposedFrameEvent) => frames.push(f) };
  dispatchSseBlock({ event: "state", data: '{"active":true,"organizationReady":true,"simTick":3,"frameTick":3,"ticksPerSecond":1,"simSpeed":15}' }, handlers);
  dispatchSseBlock({ event: "frame", data: '{"tick":3,"frame":{"agents":[]}}' }, handlers);
  dispatchSseBlock({ event: "frame", data: '{"tick":"3","frame":{}}' }, handlers);
  dispatchSseBlock({ event: "frame", data: "not json" }, handlers);
  dispatchSseBlock({ event: "other", data: "{}" }, handlers);
  assert.equal(states.length, 1);
  assert.equal(states[0]?.simTick, 3);
  assert.deepEqual(frames, [{ tick: 3, frame: { agents: [] } }]);
});

test("without a local launcher the stream never connects", () => {
  const close = openComposedWorldStream({ onState: () => assert.fail(), onFrame: () => assert.fail() });
  close();
});
