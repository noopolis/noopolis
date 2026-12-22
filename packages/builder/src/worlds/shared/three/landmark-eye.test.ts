import { Matrix4, Object3D, OrthographicCamera, PerspectiveCamera, Vector3 } from "three";
import { expect, it } from "vitest";
import { eyeInFrame } from "./landmark-eye.ts";

const station = new Object3D();
station.position.set(30, 1, -80);
station.rotation.set(0, 0.4, 0);
station.scale.setScalar(1 / 2.4);
station.updateMatrixWorld(true);

it("finds the eye of a camera that is folded into the projection matrix", () => {
  const camera = new PerspectiveCamera(35, 16 / 9, 0.1, 900);
  camera.position.copy(new Vector3(-0.8, 1.76, 131).applyMatrix4(station.matrixWorld));
  camera.lookAt(station.position);
  camera.updateMatrixWorld(true);
  const folded = { projectionMatrix: new Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse), matrixWorldInverse: new Matrix4() };
  for (const view of [camera, folded]) {
    const eye = eyeInFrame(view, station, new Vector3());
    expect(eye.distanceTo(new Vector3(-0.8, 1.76, 131))).toBeLessThan(0.01);
  }
});

it("puts the eye of a camera without perspective far behind its picture", () => {
  const camera = new OrthographicCamera(-10, 10, 10, -10, 0.1, 100);
  camera.position.set(0, 50, 0);
  camera.lookAt(0, 0, 0);
  camera.updateMatrixWorld(true);
  const eye = eyeInFrame(camera, new Object3D(), new Vector3());
  expect(eye.y).toBeGreaterThan(9e4);
});
