// The painter hands three.js one matrix with camera and lens in it, so the built-in cameraPosition stays at the origin
// of the map. Mirrors need the true eye, which this reads back from that matrix.
import { Matrix4, Vector4, type Camera, type Object3D, type Vector3 } from "three";

const matrix = new Matrix4(), point = new Vector4();

/** Writes where a camera stands in the frame of an object; an orthographic camera stands far away along its view. */
export function eyeInFrame(camera: Pick<Camera, "projectionMatrix" | "matrixWorldInverse">, object: Pick<Object3D, "matrixWorld">, out: Vector3): Vector3 {
  matrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse).multiply(object.matrixWorld).invert();
  // Only the eye itself lands on (0, 0, z, 0): it has no place on the screen
  point.set(0, 0, 1, 0).applyMatrix4(matrix);
  const reach = Math.hypot(point.x, point.y, point.z);
  if (Math.abs(point.w) > reach * 1e-7) return out.set(point.x / point.w, point.y / point.w, point.z / point.w);
  return out.set(point.x, point.y, point.z).multiplyScalar(-1e5 / (reach || 1));
}
