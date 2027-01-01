import assert from "node:assert/strict";
import { describe, expect, it, test, vi } from "vitest";
import type { InterleavedBufferAttribute } from "three";
import { BodyDraws, idleFrames } from "./body-draws.ts";
import { ModelRanges } from "./vertex-ranges.ts";
import type { BodyInstance } from "./scene-frame.ts";

const shape = new Float32Array(18);
const body = (fields: Partial<BodyInstance> = {}): BodyInstance =>
  ({ shape, at: [1, 2, 3], scale: .5, turn: [0, 1], step: .25, ink: [.1, .2, .3], deformation: null, ...fields });
const stream = (geometry: ReturnType<BodyDraws["draw"]>[number]): Float32Array =>
  (geometry.getAttribute("itemAtScale") as InterleavedBufferAttribute).data.array as Float32Array;

describe("body draws", () => {
  it("write each body's 28 floats, and nothing of an earlier frame's body survives in a reused stream", () => {
    const draws = new BodyDraws();
    draws.begin();
    draws.draw([body({ palette: [1, 2, 3, 4, 5, 6, 7, 8], frame: [2, 3, 4, 5], gait: [3, .5], deformation: [7, 8, 9] })]);
    draws.end();
    draws.begin();
    const [geometry] = draws.draw([body({ palette: [9, 9], roomLight: 1 })]);
    const data = stream(geometry!);
    expect(geometry!.instanceCount).toBe(1);
    expect([...data.subarray(0, 28)]).toEqual([1, 2, 3, .5, 0, 1, .25, expect.closeTo(.1), expect.closeTo(.2), expect.closeTo(.3), 1,
      0, 0, 0, 0, 0, 9, 9, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0]);
    draws.end();
    draws.dispose();
  });
});

test("a body shape out of view keeps its geometry a while, so coming back uploads nothing again", () => {
  const draws = new BodyDraws();
  const frame = (bodies: BodyInstance[]) => { draws.begin(); const drawn = draws.draw(bodies); draws.end(); return drawn; };
  const [first] = frame([body()]);
  let disposed = false;
  first!.addEventListener("dispose", () => { disposed = true; });
  for (let i = 0; i < idleFrames; i++) frame([]);
  assert.ok(!disposed);
  assert.equal(frame([body()])[0], first, "the same geometry draws it again");
  for (let i = 0; i <= idleFrames; i++) frame([]);
  assert.ok(disposed, "unused for longer, it is let go");
  draws.dispose();
});

test("idle body geometries and model ranges release after 12 seconds even when no frames run", () => {
  vi.useFakeTimers();
  try {
    const draws = new BodyDraws();
    draws.begin();
    const [geo] = draws.draw([body()]);
    draws.end();
    let bodyDisposed = false;
    geo!.addEventListener("dispose", () => { bodyDisposed = true; });
    draws.begin();
    draws.draw([]);
    draws.end();

    const models = new ModelRanges([["position", 3], ["color", 3]], new EventTarget());
    const verts = new Float32Array(18);
    models.begin();
    const range = models.get(verts).range(0, 3);
    models.end();
    let modelDisposed = false;
    range.addEventListener("dispose", () => { modelDisposed = true; });
    models.begin();
    models.end();

    vi.advanceTimersByTime(6_000);
    assert.equal(bodyDisposed, false);
    assert.equal(modelDisposed, false);

    vi.advanceTimersByTime(7_000);
    assert.equal(bodyDisposed, true);
    assert.equal(modelDisposed, true);
    draws.dispose();
    models.dispose();
  } finally {
    vi.useRealTimers();
  }
});

test("overview exit releases unused body geometries and model ranges on the same frame", () => {
  const draws = new BodyDraws();
  draws.begin();
  const [geo] = draws.draw([body()]);
  draws.end();
  let bodyDisposed = false;
  geo!.addEventListener("dispose", () => { bodyDisposed = true; });
  draws.begin();
  draws.draw([]);
  draws.end(true);
  assert.equal(bodyDisposed, true);

  const models = new ModelRanges([["position", 3], ["color", 3]], new EventTarget());
  const verts = new Float32Array(18);
  models.begin();
  const range = models.get(verts).range(0, 3);
  models.end();
  let modelDisposed = false;
  range.addEventListener("dispose", () => { modelDisposed = true; });
  models.begin();
  models.end(true);
  assert.equal(modelDisposed, true);
  draws.dispose();
  models.dispose();
});
