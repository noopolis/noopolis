import assert from "node:assert/strict";
import { test } from "vitest";
import { logAt, pastTick, replyOfRecord, sayVoices } from "./live-replay.ts";

test("a past minute is the latest tick its clock read it, now and ahead are not past", () => {
  // Live at tick 200, 08:00, a quarter minute a tick: 07:30 was 120 ticks back.
  assert.equal(pastTick(450, 200, 480, 0.25), 80);
  assert.equal(pastTick(480, 200, 480, 0.25), -1);
  assert.equal(pastTick(481, 200, 480, 0.25), -1, "a minute ahead wraps to a day back, before the run began");
  assert.equal(pastTick(300, 200, 480, 0.25), -1, "before the run began");
  assert.equal(pastTick(1430, 100, 30, 1), 60, "across midnight");
});

test("the log at a tick holds only what was said by then", () => {
  const lines = [1, 2, 2, 5, 9].map((tick) => ({ tick, text: "t" + tick, parts: [] }));
  assert.deepEqual(logAt(lines, 4).map((line) => line.tick), [1, 2, 2]);
});

test("a recorded tick replays as a read-only frame reply", () => {
  const frame = { tick: 3, loop: 0, agents: [] };
  const reply = replyOfRecord({ frame, simTime: 45, localMinute: 480.75, events: [], messages: [], actResults: [] });
  assert.equal(reply.frame, frame);
  assert.equal(reply.sought, true);
  assert.equal(reply.done, false);
});

test("replayed lines go back over the world: in order when played through, the latest each after a jump", () => {
  const heard: string[] = [];
  const page = new EventTarget();
  page.addEventListener("noopolis-mind-voice", (event) => {
    const { agent, text, instant } = (event as CustomEvent<{ agent: string; text: string; instant?: boolean }>).detail;
    heard.push(agent + ":" + text + (instant ? "!" : ""));
  });
  page.addEventListener("noopolis-mind-voice-reset", () => heard.push("reset"));
  const saved = Object.getOwnPropertyDescriptor(globalThis, "window");
  Object.defineProperty(globalThis, "window", { value: page, configurable: true });
  try {
    const voices = [{ tick: 2, agent: "max", text: "a" }, { tick: 3, agent: "gus", text: "b" }, { tick: 4, agent: "max", text: "c" }, { tick: 9, agent: "dev", text: "d" }];
    sayVoices(voices, 1, 4, false);
    assert.deepEqual(heard.splice(0), ["max:a", "gus:b", "max:c"]);
    sayVoices(voices, 0, 5, true);
    assert.deepEqual(heard.splice(0), ["reset", "max:c!", "gus:b!"]);
  } finally {
    if (saved) Object.defineProperty(globalThis, "window", saved);
    else Reflect.deleteProperty(globalThis, "window");
  }
});
