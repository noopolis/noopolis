import assert from "node:assert/strict";
import { test } from "vitest";
import { roundWood } from "./city-tree-bark.ts";

/** An open tube of four sides from the ground to the height 1, and one leaf. */
function post(r: number, top = r): Float32Array {
  const out: number[] = [], ring = (y: number, s: number): number[] => [(r + (top - r) * y) * Math.cos(s * Math.PI / 2), y, (r + (top - r) * y) * Math.sin(s * Math.PI / 2), 1, -.5, 0];
  for (const [low, high] of [[0, .5], [.5, 1]] as const) for (let s = 0; s < 4; s++)
    out.push(...ring(low, s), ...ring(high, s), ...ring(high, s + 1), ...ring(low, s), ...ring(high, s + 1), ...ring(low, s + 1));
  return new Float32Array([...out, ...[0, 1, 2].flatMap(k => [k * .1, .9, 0, -.5, .5, 2.5])]);
}

test("flat posts become round bark of the same height and thickness, and the leaves stay", () => {
  const flat = post(.02), round = roundWood("ash", flat, true), leaf = flat.slice(-18);
  assert.deepEqual(round.slice(-18), leaf);
  let top = 0;
  const facing = new Set<number>();
  for (let i = 0; i < round.length - 18; i += 6) {
    assert.ok(round[i + 5]! >= 1024 && round.subarray(i, i + 6).every(Number.isFinite));
    top = Math.max(top, round[i + 1]!);
    if (round[i + 1]! > .3) { assert.ok(Math.abs(Math.hypot(round[i]!, round[i + 2]!) - .02) < 1e-4); facing.add(round[i + 3]!); }
  }
  assert.equal(top, 1);
  assert.ok(facing.size >= 14, "a normal for each side, so light turns around the trunk");
  assert.equal(roundWood("palm", flat, true), flat);
});

test("a bole that is thicker at its fork still stands on its roots, without a pinch", () => {
  const round = roundWood("beech", post(.02, .04), true), thin = new Map<number, number>();
  for (let i = 0; i < round.length - 18; i += 6) {
    const y = Math.round(round[i + 1]! * 100);
    thin.set(y, Math.max(thin.get(y) ?? 0, Math.hypot(round[i]!, round[i + 2]!)));
  }
  for (const [y, r] of thin) assert.ok(r > .015 && r < .07, `${y} ${r}`);
  assert.ok(thin.get(0)! > .03, "roots at the foot");
});

test("the roots of a file go: the bole is the long tube, not a short one beside it on the ground", () => {
  const root = post(.004);
  for (let i = 0; i < root.length; i += 6) { root[i]! += .03; root[i + 1]! *= .02; }
  const alone = post(.02), both = new Float32Array([...root.subarray(0, -18), ...alone]);
  assert.deepEqual(roundWood("maple", both, true), roundWood("maple", alone, true));
});
