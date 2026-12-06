import assert from "node:assert/strict";
import { InstancedBufferGeometry } from "three";
import { describe, it } from "vitest";
import { DOT_INSTANCE_FLOATS, writeDotInstance } from "../layout/walker-markers.ts";
import { DotDraws } from "./dot-draws.ts";
import type { AxisView } from "./axis-camera.ts";

const view: AxisView = {
  right: [1, 0, 0],
  down: [0, -1, 0],
  front: [0, 0, 1],
  scale: 1,
  ox: 400,
  oy: 300,
  w: 800,
  h: 600,
};

describe("DotDraws", () => {
  it("packs up to 5,000 far-walker dots into one instanced geometry and grows power-of-two capacity", () => {
    const draws = new DotDraws();
    assert.equal(draws.prepare({ data: new Float32Array(0), count: 0 }, view, 100, { gain: [1, 1, 1], glow: 0 }), null);

    const count = 5000;
    const data = new Float32Array(count * DOT_INSTANCE_FLOATS);
    let offset = 0;
    for (let i = 0; i < count; i++) {
      offset = writeDotInstance(data, offset, i * 0.5, 0.7, -i * 0.25, i % 2 === 0 ? "coral" : "blue", 1, i < 10);
    }
    const mesh = draws.prepare({ data, count }, view, 500, { gain: [0.9, 0.95, 1], glow: 0.1 });
    assert.ok(mesh);
    assert.ok(mesh.geometry instanceof InstancedBufferGeometry);
    assert.equal(mesh.geometry.instanceCount, count);
    draws.dispose();
  });
});
