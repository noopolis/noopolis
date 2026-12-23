import { Matrix4, Object3D, OrthographicCamera, PerspectiveCamera, ShaderLib, Vector3, MeshStandardMaterial } from "three";
import { expect, it } from "vitest";
import { eyeDepth } from "./eye-depth.ts";
import { eyeInFrame, takeEyeDepth } from "./landmark-eye.ts";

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

it("gives a station material the depth of the scene after its own changes", () => {
  const mat = new MeshStandardMaterial(), uniform = { value: [0, 1, -0.2] };
  mat.onBeforeCompile = (shader) => { shader.fragmentShader += "// own"; };
  mat.customProgramCacheKey = () => "station";
  takeEyeDepth(mat, uniform);
  const shader = { uniforms: {} as Record<string, unknown>, vertexShader: ShaderLib.standard.vertexShader, fragmentShader: "" };
  mat.onBeforeCompile(shader as never, null as never);
  expect(shader.vertexShader.replace("#include <project_vertex>", "")).toMatch(/uniform vec3 eyeDepth;/);
  expect(shader.vertexShader.split("#include <project_vertex>")[1]!.trimStart().startsWith(eyeDepth)).toBe(true);
  expect(shader.uniforms["eyeDepth"]).toBe(uniform);
  expect(shader.fragmentShader).toBe("// own");
  expect(mat.customProgramCacheKey()).toBe("station-eye");
});
