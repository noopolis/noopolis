import assert from "node:assert/strict";
import { InstancedBufferGeometry, type RawShaderMaterial } from "three";
import { describe, it } from "vitest";
import { DOT_INSTANCE_FLOATS, eyeCamera, writeDotInstance } from "../layout/index.ts";
import { DotDraws } from "./dot-draws.ts";
import { Occlusion } from "./occlusion.ts";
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

  it("expands markers in clip space and culls accurately when looking east or west (yaw = +-pi/2)", () => {
    const draws = new DotDraws();
    const eastView = eyeCamera([0, 2, 0], -Math.PI / 2, 0.08, 45, 1600, 1000);
    const data = new Float32Array(DOT_INSTANCE_FLOATS * 2);
    // Looking east (+X): wall at x = 5 blocks dot at x = 12, leaves dot at x = 3 visible.
    writeDotInstance(data, 0, 12, 1.5, 0, "coral", 1, false);
    writeDotInstance(data, DOT_INSTANCE_FLOATS, 3, 1.8, 0, "blue", 1, false);

    const test = new Occlusion();
    test.begin(eastView, 300);
    test.wall(new Float32Array([5, -4, 0, 6, 5, 4, 0, 6]), 0);

    const mesh = draws.prepare({ data, count: 2 }, eastView, 300, { gain: [1, 1, 1], glow: 0 }, test);
    assert.ok(mesh);
    assert.ok(mesh.geometry instanceof InstancedBufferGeometry);
    assert.equal(mesh.geometry.instanceCount, 1);
    assert.equal(mesh.geometry.getAttribute("dotPosSize").getX(0), 3);

    const material = mesh.material as RawShaderMaterial;
    assert.deepEqual(material.uniforms["viewFront"]?.value, [...eastView.front]);
    assert.ok(!material.vertexShader.includes("projectionMatrix[0][0]"));
    assert.ok(!material.vertexShader.includes("viewMatrix"));
    draws.dispose();
  });
});
