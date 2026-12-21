import assert from "node:assert/strict";
import { test } from "vitest";
import { carried, chairAt, chairFixture, chairHeight, chairLift, chairSitPose, chairSitting, type RollingChair } from "./chair-roll.ts";

const chair: RollingChair = { name: "office-chair", at: [1, .14, 2], heading: Math.PI / 2, scale: [1, 1, 1], out: .15, swivel: Math.PI / 2,
  cushion: .5, travel: [.41, .52], back: .2 };

test("a rolling chair rolls out and swivels to the sitter's side, the sitter sits, then both roll back in, one place a point", () => {
  assert.deepEqual(chairSitting(0), { roll: 0, sat: 0 });
  assert.deepEqual(chairSitting(1), { roll: 0, sat: 1 });
  assert.deepEqual(chairSitting(.5), { roll: 1, sat: .5 });
  // Out of the desk before it turns, so its corners clear the desk front.
  const early = chairAt(chair, .4);
  assert.ok(chair.at[2] - early.at[2] > .6 * chair.out && early.heading - chair.heading < .1 * chair.swivel);
  const out = chairAt(chair, 1);
  assert.ok(Math.abs(chair.at[2] - out.at[2] - chair.out) < 1e-12 && Math.abs(out.heading - chair.heading - chair.swivel) < 1e-12);
  let last = chairSitting(0);
  for (let u = .001; u <= 1; u += .001) {
    const next = chairSitting(u);
    assert.ok(Math.abs(next.roll - last.roll) < .01 && next.sat >= last.sat, "no jump at " + u);
    // The sitter sits only on the chair turned out to it, and the chair moves only while it is seated or standing.
    assert.ok(next.sat === 0 || next.sat === 1 || next.roll === 1);
    last = next;
  }
});

test("a body on the chair moves with it, and a cushion height stays within the chair's lift", () => {
  const sitter = [1, .13, 2.01] as const, place = chairAt(chair, .7), moved = carried(chair, place, sitter, chair.heading);
  const radius = (p: readonly number[], c: readonly number[]) => Math.hypot(p[0]! - c[0]!, p[2]! - c[2]!);
  assert.ok(Math.abs(radius(moved.at, place.at) - radius(sitter, chair.at)) < 1e-12 && moved.heading === place.heading);
  const pose = { at: sitter, heading: chair.heading, sit: { settled: .9, stand: [0, 0, 0] as [number, number, number], facing: 0, chair } };
  assert.deepEqual(chairSitPose(pose).at, carried(chair, chairAt(chair, chairSitting(.9).roll), sitter, chair.heading).at);
  assert.deepEqual(chairSitPose({ ...pose, sit: { ...pose.sit, settled: 1 } }).at, [...sitter]);
  assert.equal(chairHeight(chair), .5);
  assert.equal(chairHeight(chair, .3), .41);
  assert.equal(chairHeight(chair, .9), .52);
  assert.equal(chairHeight(chair, .45), .45);
  // Raised or lowered, its column takes the change: drawn at its own scale, the seat moved by the lift. Its lift goes
  // up as it rolls out empty, holds while anyone sits and comes down as it rolls back in empty.
  const lowered = chairFixture({ ...chair, height: .45 }, 0);
  assert.deepEqual(lowered.scale, chair.scale);
  assert.ok(Math.abs(lowered.lift.by + .05) < 1e-12 && chairFixture({ ...chair, height: .45 }, 0, 0).lift.by === 0);
  assert.deepEqual([chairLift({ settled: 0, roll: .4 }), chairLift({ settled: .3, roll: 1 }), chairLift({ settled: 1 })], [.4, 1, 1]);
});
