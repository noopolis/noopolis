import assert from "node:assert/strict";
import { CylinderGeometry, IcosahedronGeometry, RingGeometry, SphereGeometry, type BufferGeometry } from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { test } from "vitest";
import { ball, flatRing, gem, joined, post } from "./doral-shapes.ts";

function same(ours: BufferGeometry, theirs: BufferGeometry, names = ["position", "normal", "uv"]): void {
  assert.deepEqual([...ours.index?.array ?? []], [...theirs.index?.array ?? []]);
  for (const name of names) {
    const a = ours.getAttribute(name).array, b = theirs.getAttribute(name).array;
    assert.equal(a.length, b.length, name);
    for (let i = 0; i < a.length; i++) assert.ok(Math.abs(a[i]! - b[i]!) < 1e-5, name + " " + i);
  }
}

test("the bodies are those of three.js", () => {
  same(ball(42, 40, 24), new SphereGeometry(42, 40, 24));
  same(post(.03, .046, .52, 5), new CylinderGeometry(.03, .046, .52, 5, 1, true));
  same(flatRing(.98, 60, 96), new RingGeometry(.98, 60, 96, 1));
  same(gem(.5, false), new IcosahedronGeometry(.5, 0), ["position"]);
  same(gem(.5, true), new IcosahedronGeometry(.5, 1), ["position"]);
  const parts = [ball(1, 5, 4), ball(2, 6, 3)];
  same(joined(parts), mergeGeometries(parts));
});
