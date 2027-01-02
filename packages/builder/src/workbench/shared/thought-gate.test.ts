import { expect, it } from "vitest";
import { closeGate, closeGateAgain, notePace, openGate, thoughtThrough } from "./thought-gate.ts";

const asks = (tick: number) => { const went: number[] = []; return { went, now: () => thoughtThrough("home", tick, () => { went.push(tick); }) }; };

it("lets the world leave a step only once everybody thought on it, and then once", () => {
  const gate = closeGate("home"), first = asks(0), again = asks(0);
  expect(first.now()).toBe(false);
  expect(again.now()).toBe(false); // the clock asked twice, as after a change of speed
  notePace("home", { gate, tick: 0 });
  notePace("home", { gate, tick: 0 });
  expect([first.went, again.went]).toEqual([[], [0]]);
  expect(asks(0).now()).toBe(true);
  expect(asks(1).now()).toBe(false);
});

it("hears no late word of an earlier run", () => {
  const old = closeGate("home"), gate = closeGateAgain("home")!, next = asks(3);
  expect(next.now()).toBe(false);
  notePace("home", { gate: old, tick: 900 });
  expect([next.went, asks(3).now()]).toEqual([[], false]);
  notePace("home", { gate, tick: 3 });
  expect(asks(3).now()).toBe(true);
});

it("waits for nobody where nobody decides alone, and no longer once the run stopped or failed", () => {
  openGate("home");
  expect(closeGateAgain("home")).toBeUndefined();
  expect(asks(5).now()).toBe(true);
  const gate = closeGate("home"), step = asks(5);
  step.now();
  notePace("home", { gate, tick: Infinity });
  expect([step.went, asks(99).now()]).toEqual([[5], true]);
  closeGate("home");
  const last = asks(6);
  last.now();
  openGate("home");
  expect(last.went).toEqual([6]);
});
