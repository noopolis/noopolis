import assert from "node:assert/strict";
import { test } from "vitest";
import { citySolids } from "../../../shared/layout/index.ts";
import { dormer, edgesOf, opening, type Opening } from "./amsterdam-landmark-kit.ts";

// A wall along x from 0 to 10, facing south (+z).
const wall = edgesOf([[10, 0], [0, 0], [0, -6], [10, -6]]).find((e) => e.n[1] > .5)!;
const window: Opening = { at: 5, y: 1, width: 2, height: 4, head: "pointed", glass: "#223344", frame: "#ccbbaa", mullions: 2, transoms: 1 };

test("a traceried window fills its head with stone, a small arch per light and a round eye, all inside its opening", () => {
  const plain = citySolids(), traced = citySolids();
  opening(plain, wall, window);
  opening(traced, wall, { ...window, tracery: true });
  // The head in stone, three lights' arches and the eye.
  assert.equal(traced.faces.length - plain.faces.length, 5);
  for (const { points } of traced.faces.slice(plain.faces.length)) for (const [x = 0, y = 0] of points) {
    assert.ok(x >= 4 - 1e-6 && x <= 6 + 1e-6, "inside the opening's width");
    assert.ok(y >= 1 && y <= 5 + 1e-6, "inside its height");
  }
});

test("a dormer stands on the roof slope behind the wall, its window facing out", () => {
  const m = citySolids();
  dormer(m, wall, 5, 4, .8, 1.4, 1, "#884433", "#445055", "#223344", "#ccbbaa");
  for (const { points } of m.faces) for (const [x = 0, y = 0, z = 0] of points) {
    assert.ok(z <= .01, "behind the wall's face");
    assert.ok(y >= 4 + .2 - 1e-6, "above the eave");
    // No wider than itself and its roof's overhang.
    assert.ok(x > 4 - .2 && x < 6 + .2);
  }
  // Its front, two cheeks and two roof slopes, then the window: frame, glass and mullion.
  assert.equal(m.faces.length, 8);
});
