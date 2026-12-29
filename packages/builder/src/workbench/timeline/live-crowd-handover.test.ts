// The session with the crowd, catching up on a worker of its own, against a clock that plays on.
import assert from "node:assert/strict";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { test } from "vitest";
import type { SessionInput } from "../../simulation/live/index.ts";
import { useHandover, type Handover, type PlayedClock } from "./live-handover.ts";

type Command = { type: string; tick?: number; id?: string };

/** A worker that only notes what it is asked. */
class QuietWorker extends EventTarget implements Worker {
  onmessage: Worker["onmessage"] = null;
  onmessageerror: Worker["onmessageerror"] = null;
  onerror: Worker["onerror"] = null;
  commands: Command[] = [];
  ended = false;
  postMessage(command: Command): void { this.commands.push(command); }
  terminate(): void { this.ended = true; }
}

function chase(clock: PlayedClock, crowdFrom?: number) {
  let handover: Handover | undefined, taken: number | undefined, missed = 0;
  renderToStaticMarkup(createElement(() => { handover = useHandover(); return null; }));
  const worker = new QuietWorker(), { commands } = worker;
  const input = { settings: { passTicks: 5760, ...(crowdFrom && { crowdFrom }) } } as SessionInput;
  handover!.open(input, () => clock, (_, event) => { taken = (event.data as { frame: { tick: number } }).frame.tick; }, worker, () => { missed++; });
  const frame = (tick: number, sought = true): void => worker.onmessage?.(new MessageEvent("message", { data: { type: "frame", frame: { tick }, sought } }));
  return { commands, frame, last: () => commands.at(-1), step: () => handover!.step(clock.tick), taken: () => taken, missed: () => missed, ended: () => worker.ended };
}

test("the session waits at the tick its crowd comes in, and the clock plays on to it", () => {
  const clock = { tick: 20, running: true, edits: [] }, next = chase(clock, 48);
  next.frame(0, false);
  assert.deepEqual(next.last(), { type: "seek", tick: 48, fidelity: "full" });
  next.frame(48);
  for (; clock.tick < 47; clock.tick++) assert.equal(next.step(), false, "the clock steps its own world at " + clock.tick);
  assert.equal(next.step(), true);
  assert.equal(next.taken(), 48);
});

test("a road the visitor closes while the session waits ahead is closed there too, at the same tick", () => {
  const clock: PlayedClock & { edits: PlayedClock["edits"] } = { tick: 20, running: true, edits: [] }, next = chase(clock, 48);
  next.frame(0, false);
  next.frame(48);
  clock.edits = [{ at: 21, road: { id: "bridge", closed: true } }];
  clock.tick = 22;
  assert.equal(next.step(), false);
  assert.equal(next.last()!.type, "open", "it starts over");
  next.frame(0, false);
  assert.equal(next.last()!.tick, 21);
  next.frame(21);
  assert.deepEqual(next.commands.slice(-2), [{ type: "road", id: "bridge", closed: true }, { type: "seek", tick: 48, fidelity: "full" }]);
});

test("a session that cannot catch up, or a clock paused before the crowd, asks for a crowd at another tick", () => {
  const clock = { tick: 60, running: true, edits: [] }, slow = chase(clock, 48);
  slow.frame(0, false);
  const play = (ticks: number): void => { for (let n = 0; n < ticks; n++) { slow.step(); clock.tick++; } };
  play(40);
  slow.frame(slow.last()!.tick!);
  assert.equal(slow.missed(), 0, "the first leg opened the crowd, which says little");
  play(80);
  slow.frame(slow.last()!.tick!);
  assert.equal(slow.missed(), 1);
  assert.ok(slow.ended());
  const paused = chase({ tick: 20, running: false, edits: [] }, 48);
  paused.frame(0, false);
  assert.equal(paused.missed(), 1);
  const still = chase({ tick: 48, running: false, edits: [] }, 48);
  still.frame(0, false);
  still.frame(48);
  assert.equal(still.taken(), 48, "a crowd for the very tick the clock stands at comes at once");
});

test("a clock slowed to one tick in fifteen seconds takes the crowd at its current tick", () => {
  const clock = { tick: 14, running: true, edits: [], stepMs: 250 };
  const next = chase(clock, 8);
  clock.stepMs = 15_000;
  next.frame(0, false);
  assert.equal(next.last()!.tick, 14);
  next.frame(14);
  assert.equal(next.taken(), 14);
});

test("a worker still closing the gap keeps its crowd even if replay takes most of a clock tick", () => {
  const clock = { tick: 51, running: true, edits: [] }, next = chase(clock, 16);
  next.frame(0, false);
  for (const ticks of [40, 30]) {
    const target = next.last()!.tick!;
    for (let n = 0; n < ticks; n++) { next.step(); clock.tick++; }
    next.frame(target);
  }
  assert.equal(next.missed(), 0);
  assert.ok(!next.ended());
});
