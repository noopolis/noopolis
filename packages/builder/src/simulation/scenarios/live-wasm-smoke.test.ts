import assert from "node:assert/strict";
import { test } from "vitest";
import { gridSociety } from "../cities/index.ts";
import { engineModule } from "../live/live-engine.ts";
import type { LiveSession, LiveStep, SessionInput } from "../live/live-types.ts";
import { prepareSession } from "../live/session-compile.ts";

// This small commute runs on every change. live-wasm.test.ts compares three complete city rush hours.
test("Wasm and JavaScript record the same household commute", async () => {
  const engine: {
    createSession(source: SessionInput, wasmCore?: boolean): LiveSession;
    recordedTick(step: LiveStep): string;
  } = await import("data:text/javascript;base64," + Buffer.from(engineModule()).toString("base64"));
  const { input, error } = prepareSession(gridSociety(1));
  assert.ok(input, error);
  const wasm = engine.createSession(input);
  const js = engine.createSession(input, false);
  assert.equal(wasm.wasmCoreActive, true);
  assert.equal(js.wasmCoreActive, false);
  let departed = false;
  for (let tick = 0; tick < 60; tick++) {
    const step = wasm.step();
    departed ||= step.frame.agents.some(agent => agent.from);
    assert.equal(engine.recordedTick(step), engine.recordedTick(js.step()), "tick " + tick);
  }
  assert.ok(departed, "at least one resident travels");
  assert.equal(wasm.wasmCoreActive, true);
});
