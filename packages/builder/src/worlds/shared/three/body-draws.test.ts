import assert from "node:assert/strict";
import { describe, expect, it, test } from "vitest";
import type { InterleavedBufferAttribute } from "three";
import { BodyDraws, idleFrames } from "./body-draws.ts";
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

test("a lighter model casts the shadows of a shape from the very same instances, and goes with it", () => {
  const draws = new BodyDraws(), shade = new Float32Array(6 * 3);
  draws.begin();
  const [near, wheel, plain] = draws.draw([body({ shade }), body({ shade }), body({ shape: new Float32Array(18), shade: null }), body({ shape: new Float32Array(18) })]);
  const light = near!.userData["shade"] as typeof near;
  assert.equal(light!.instanceCount, 2);
  assert.equal(light!.getAttribute("position").array, shade);
  for (const name of ["itemAtScale", "itemTurnStep", "itemDeformation", "itemGait", "itemIdle", "itemRoom"]) assert.equal(light!.getAttribute(name), near!.getAttribute(name), name);
  assert.equal(wheel!.userData["shade"], null, "its shadow is in another part's");
  assert.equal(plain!.userData["shade"], undefined, "casts its own");
  let gone = false;
  light!.addEventListener("dispose", () => { gone = true; });
  draws.end(); draws.dispose();
  assert.ok(gone);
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
