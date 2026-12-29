import assert from "node:assert/strict";
import { describe, it } from "vitest";
import { cityHome } from "@noopolis/model";
import { sceneCamera } from "./scene-camera.ts";
import {
  CROWD_DOT_PX,
  DOT_INSTANCE_FLOATS,
  GROUP_DOT_MAX_PX,
  GROUP_MARKER_RGB,
  GROUP_MARKER_SHAPE,
  NAMED_DOT_PX,
  WALKER_FAR_FULL_PX,
  WALKER_NEAR_FULL_PX,
  cohortGroupColor,
  groupDotPx,
  visibleGroundBounds,
  walkerGroupColor,
  walkerLod,
  writeDotInstance,
} from "./walker-markers.ts";

describe("walker far markers", () => {
  it("draws pure dots below far threshold, pure robots above near threshold, and crossfades between them", () => {
    assert.deepEqual(walkerLod(0.5), { dotAlpha: 1, robotAlpha: 0 });
    assert.deepEqual(walkerLod(WALKER_FAR_FULL_PX), { dotAlpha: 1, robotAlpha: 0 });
    assert.deepEqual(walkerLod(WALKER_NEAR_FULL_PX), { dotAlpha: 0, robotAlpha: 1 });
    assert.deepEqual(walkerLod(10.0), { dotAlpha: 0, robotAlpha: 1 });

    const mid = walkerLod((WALKER_FAR_FULL_PX + WALKER_NEAR_FULL_PX) / 2);
    assert.ok(mid.dotAlpha > 0.4 && mid.dotAlpha < 0.6);
    assert.ok(mid.robotAlpha > 0.4 && mid.robotAlpha < 0.6);
    assert.ok(Math.abs(mid.dotAlpha + mid.robotAlpha - 1) < 1e-6);
  });

  it("keeps a wider pedestrian marker until the crowd body has enough screen height", () => {
    assert.deepEqual(walkerLod(7, true), { dotAlpha: 1, robotAlpha: 0 });
    assert.deepEqual(walkerLod(14, true), { dotAlpha: 0, robotAlpha: 1 });
    for (let pixels = 7; pixels < 14; pixels += 0.25) assert.ok([0, 1].includes(walkerLod(pixels, true, undefined, true).robotAlpha), "an unfading body is there or not");
    const pixels = new Float32Array(DOT_INSTANCE_FLOATS);
    writeDotInstance(pixels, 0, 0, 1, 0, "blue", 1, false, false, 1, false, true);
    assert.ok(pixels[3]! >= 5);
  });

  it("keeps dot sizes within 2 to 4 px and gives each group a distinct colour and shape cue", () => {
    assert.ok(CROWD_DOT_PX >= 2 && CROWD_DOT_PX <= 4);
    assert.ok(NAMED_DOT_PX >= 2 && NAMED_DOT_PX <= 4);
    const shapes = new Set(Object.values(GROUP_MARKER_SHAPE));
    assert.equal(shapes.size, 4, "each group colour pairs with a distinct shape");

    assert.equal(cohortGroupColor("day-workers-planner"), "coral");
    assert.equal(cohortGroupColor("hospitality-habit"), "gold");
    assert.equal(cohortGroupColor("students-planner"), "green");
    assert.equal(cohortGroupColor("neighbourhood-regulars-planner"), "blue");

    const named = new Map([["anouk", "blue" as const]]);
    assert.equal(walkerGroupColor("anouk", named), "blue");
    assert.equal(walkerGroupColor("students-planner.42", named), "green");
  });

  it("packs 10 floats per dot instance with ring cue for named agents", () => {
    const out = new Float32Array(DOT_INSTANCE_FLOATS * 2);
    const next = writeDotInstance(out, 0, 10, 0.7, -20, "coral", 0.85, false, false);
    assert.equal(next, DOT_INSTANCE_FLOATS);
    assert.ok(Math.abs(out[3]! - CROWD_DOT_PX) < 1e-6);
    assert.ok(Math.abs(out[4]! - GROUP_MARKER_RGB.coral[0]) < 1e-6);
    assert.equal(out[8], GROUP_MARKER_SHAPE.coral);
    assert.equal(out[9], 0);

    const end = writeDotInstance(out, next, 5, 0.7, 3, "gold", 1, true, false);
    assert.equal(end, DOT_INSTANCE_FLOATS * 2);
    assert.equal(out[next + 3], NAMED_DOT_PX);
    assert.equal(out[next + 9], 1);

    const groupOut = new Float32Array(DOT_INSTANCE_FLOATS * 2);
    writeDotInstance(groupOut, 0, 0, 0.7, 0, "blue", 1, false, false, 4, false);
    writeDotInstance(groupOut, DOT_INSTANCE_FLOATS, 0, 0.7, 0, "blue", 1, false, false, 20, true);
    assert.ok(groupOut[3]! > CROWD_DOT_PX, "far family draws as a slightly bigger dot than solo crowd");
    assert.ok(groupOut[DOT_INSTANCE_FLOATS + 3]! > groupOut[3]! && groupOut[DOT_INSTANCE_FLOATS + 3]! <= GROUP_DOT_MAX_PX, "tour herd dot scales up within cap");
    assert.equal(groupOut[DOT_INSTANCE_FLOATS + 9], 1, "tour guide dot carries a crisp ring cue");
    assert.equal(groupDotPx(1, false, false), CROWD_DOT_PX);
  });

  it("computes world XZ ground bounds covering the visible camera frustum", () => {
    const cam = sceneCamera([-100, 100, -100, 100], 10, { ...cityHome, zoom: 2, orbitPan: { x: 0, y: 0 } }, 800, 600);
    const [minX, maxX, minZ, maxZ] = visibleGroundBounds(cam, 0.33, 4);
    assert.ok(minX < 0 && maxX > 0 && minZ < 0 && maxZ > 0);
    assert.ok(maxX - minX > 40 && maxZ - minZ > 40);
  });
});
