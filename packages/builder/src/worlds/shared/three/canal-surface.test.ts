import { Matrix4, Vector3 } from "three";
import { expect, test } from "vitest";
import { eyeCamera } from "../layout/index.ts";
import { AxisCamera } from "./axis-camera.ts";
import { mirrorProjection } from "./canal-surface.ts";

test("mirrored walls meet the real waterline under perspective and parallel projection", () => {
  const camera = new AxisCamera();
  camera.set(eyeCamera([12, 1, 14], .31, .12, 60, 1280, 800), 1000);
  const level = -.53;
  for (const projection of [camera.projectionMatrix, new Matrix4().makeOrthographic(-20, 20, 15, -15, .1, 100)]) {
    const original = projection.clone(), mirror = mirrorProjection(projection, level, new Matrix4());
    for (const height of [0, 1.65, 7]) {
      const wall = new Vector3(3, level + height, -2).applyMatrix4(mirror);
      const below = new Vector3(3, level - height, -2).applyMatrix4(projection);
      expect(wall.x).toBeCloseTo(below.x);
      expect(-wall.y).toBeCloseTo(below.y);
      expect(wall.z).toBeCloseTo(below.z);
    }
    expect(projection).toEqual(original);
  }
});
