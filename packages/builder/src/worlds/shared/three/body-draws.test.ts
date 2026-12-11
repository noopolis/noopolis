import assert from "node:assert/strict";
import { test } from "vitest";
import { BodyDraws, idleFrames } from "./body-draws.ts";
import type { BodyInstance } from "./scene-frame.ts";

const body = (shape: Float32Array): BodyInstance => ({ shape, at: [0, 0, 0], scale: 1, turn: [1, 0], step: 0, ink: [1, 1, 1], deformation: null });

test("a body shape out of view keeps its geometry a while, so coming back uploads nothing again", () => {
  const draws = new BodyDraws(), shape = new Float32Array(18);
  const frame = (bodies: BodyInstance[]) => { draws.begin(); const drawn = draws.draw(bodies); draws.end(); return drawn; };
  const [first] = frame([body(shape)]);
  let disposed = false;
  first!.addEventListener("dispose", () => { disposed = true; });
  for (let i = 0; i < idleFrames; i++) frame([]);
  assert.ok(!disposed);
  assert.equal(frame([body(shape)])[0], first, "the same geometry draws it again");
  for (let i = 0; i <= idleFrames; i++) frame([]);
  assert.ok(disposed, "unused for longer, it is let go");
  draws.dispose();
});
