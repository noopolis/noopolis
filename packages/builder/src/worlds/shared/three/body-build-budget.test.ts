import assert from "node:assert/strict";
import { test, vi } from "vitest";
import { paintWithBodyBudget, readyBodyGeometry } from "./body-build-budget.ts";
import { buildBudget, lookPart, releaseDetailLooks, withinBuildBudget } from "./look-kit.ts";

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

test("releaseDetailLooks drops idle smooth close-up meshes while keeping current-frame and mid meshes", () => {
  let nearBuilds = 0, currentBuilds = 0, midBuilds = 0;
  const near = () => lookPart("release-detail-test/near", [0, 0], m => { nearBuilds++; m.box(0, 0, 0, 1, 1, 1, "#338866"); }, true);
  const current = () => lookPart("release-detail-test/current", [0, 0], m => { currentBuilds++; m.box(0, 0, 0, 1, 1, 1, "#338866"); }, true);
  const mid = () => lookPart("release-detail-test/mid", [0, 0], m => { midBuilds++; m.box(0, 0, 0, 1, 1, 1, "#338866"); }, false);
  withinBuildBudget(buildBudget(50), () => { near(); mid(); });
  withinBuildBudget(buildBudget(50), () => { current(); });
  releaseDetailLooks(true);
  withinBuildBudget(buildBudget(50), () => { near(); current(); mid(); });
  assert.equal(nearBuilds, 2, "idle smooth close-up mesh must rebuild after overview release");
  assert.equal(currentBuilds, 1, "smooth mesh drawn on the current frame stays resident");
  assert.equal(midBuilds, 1, "non-smooth mid mesh stays resident");
  releaseDetailLooks(false);
  withinBuildBudget(buildBudget(50), () => { current(); });
  assert.equal(currentBuilds, 2, "full release drops all smooth close-up meshes");
});
