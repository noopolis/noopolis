import assert from "node:assert/strict";
import { test } from "vitest";
import { noteHolding, type HoldingHistory } from "./session-holdings.ts";

test("wallet history keeps the opening state and trims future balances on rewind", () => {
  const history: HoldingHistory = new Map();
  const note = (tick: number) => noteHolding(history, "stefan", tick, { items: [] });
  for (let tick = 0; tick < 530; tick++) note(tick);
  assert.equal(history.get("stefan")?.length, 512);
  assert.equal(history.get("stefan")?.at(0)?.tick, 0);
  note(400);
  const ticks = history.get("stefan")!.map(change => change.tick);
  assert.equal(ticks.at(-1), 400);
  assert.equal(ticks.filter(tick => tick === 400).length, 1);
});
