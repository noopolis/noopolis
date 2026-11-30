// A three.js camera whose projection is the model's projectOrbit: the same yaw and tilt, the same
// perspective (eye 480 units out, focal length 440) or orthographic isometric view, scaled to canvas
// pixels and panned. Picking, labels and the GPU all read one projection.
import { Camera, Matrix4, Vector3 } from "three";

export interface OrbitPose { yaw: number; tilt: number; orthographic?: boolean | undefined }
// Canvas pixels per world unit, the pan from the canvas centre and the canvas size in CSS pixels.
export interface OrbitViewport { width: number; height: number; scale: number; pan: { x: number; y: number } }

const EYE = 480, FOCAL = 440, NEAR = 1, FAR = 1000, ORTHO_DEPTH = 1000;

// World (x, y, z) to clip space. The rows follow projectOrbit: across, down the screen, depth.
export function orbitMatrix({ yaw, tilt, orthographic }: OrbitPose, view: OrbitViewport, target = new Matrix4()): Matrix4 {
  const cy = Math.cos(yaw), sy = Math.sin(yaw), ct = Math.cos(tilt), st = Math.sin(tilt);
  const across = [cy, 0, -sy, 0], down = [st * sy, -ct, st * cy, 0], depth = [ct * sy, st, ct * cy, 0];
  // w is 1 / k: projectOrbit divides by it for perspective.
  const w = orthographic ? [0, 0, 0, 1] : depth.map((d, i) => (i === 3 ? EYE : -d) / FOCAL);
  const ax = 2 / view.width, ay = -2 / view.height, s = view.scale, { x: px, y: py } = view.pan;
  const row = (axis: number[], pan: number, k: number): number[] => axis.map((a, i) => k * (s * a + pan * (w[i] ?? 0)));
  const a = (FAR + NEAR) / (FAR - NEAR), b = (2 * FAR * NEAR) / (FAR - NEAR);
  const z = orthographic ? depth.map((d) => -d / ORTHO_DEPTH) : w.map((v, i) => a * v - (i === 3 ? b / FOCAL : 0));
  const x = row(across, px, ax), y = row(down, py, ay);
  const m = (r: number[], i: number): number => r[i] ?? 0;
  return target.set(
    m(x, 0), m(x, 1), m(x, 2), m(x, 3),
    m(y, 0), m(y, 1), m(y, 2), m(y, 3),
    m(z, 0), m(z, 1), m(z, 2), m(z, 3),
    m(w, 0), m(w, 1), m(w, 2), m(w, 3),
  );
}

export class OrbitCamera extends Camera {
  private size = { width: 1, height: 1 };
  private readonly point = new Vector3();

  set(pose: OrbitPose, view: OrbitViewport): void {
    this.size = { width: view.width, height: view.height };
    orbitMatrix(pose, view, this.projectionMatrix);
    this.projectionMatrixInverse.copy(this.projectionMatrix).invert();
  }

  // The canvas pixel a world point lands on.
  toScreen(x: number, y: number, z: number): { x: number; y: number } {
    const p = this.point.set(x, y, z).applyMatrix4(this.projectionMatrix);
    return { x: ((p.x + 1) / 2) * this.size.width, y: ((1 - p.y) / 2) * this.size.height };
  }
}
