import assert from "node:assert/strict";
import { test, vi } from "vitest";
import { paintWithBodyBudget, readyBodyGeometry } from "./body-build-budget.ts";
import { lookPart } from "./look-kit.ts";

test("street paints keep the baked body until every detailed part is ready", () => {
  let now = 0;
  const clock = vi.spyOn(performance, "now").mockImplementation(() => now);
  const redraw = vi.fn(), draws: string[] = [];
  const parts = () => ["coat", "hat", "bag"].map(name => lookPart("paint-budget-test/" + name, [0, 0], mesh => {
    draws.push(name);
    mesh.box(0, 0, 0, 1, 1, 1, "#338866");
    now += 10;
  }));
  let detailed: ReturnType<typeof parts> | undefined;
  const paint = () => paintWithBodyBudget(() => { detailed = readyBodyGeometry(parts); }, redraw);
  try {
    paint();
    assert.equal(detailed, undefined);
    assert.deepEqual(draws, ["coat"]);
    paint();
    assert.equal(detailed, undefined);
    assert.deepEqual(draws, ["coat", "hat"]);
    paint();
    assert.deepEqual(detailed, parts());
    assert.deepEqual(draws, ["coat", "hat", "bag"]);
    assert.equal(redraw.mock.calls.length, 2);
    assert.throws(() => paintWithBodyBudget(() => readyBodyGeometry(() => { throw Error("invalid mesh"); }), redraw), /invalid mesh/);
    assert.equal(redraw.mock.calls.length, 2);
  } finally { clock.mockRestore(); }
});
