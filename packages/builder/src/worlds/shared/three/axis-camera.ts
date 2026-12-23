// A three.js camera for the axis views the street and building engines frame (cityCamera): a world point
// lands at (ox + right·p · scale, oy + down·p · scale) in canvas pixels, and front·p is its nearness.
// Picking, labels and the GPU all read the same axes, so they land on the same pixel.
import { Camera, Matrix4, Vector3 } from "three";
import { dot, drawnFar, type AxisView, type Vec3 } from "../layout/index.ts";

export type { AxisView, Vec3 };

// World (x, y, z) to clip space. Depth is -front·p / reach, so nearer points keep the depth test and
// every point within `reach` (an L1 radius around the origin) stays inside the clip volume.
export function axisMatrix(view: AxisView, reach: number, target = new Matrix4()): Matrix4 {
  const { right: r, down: d, front: f, scale, ox, oy, w, h } = view;
  const ax = (2 * scale) / w, ay = (-2 * scale) / h, az = -1 / reach;
  return target.set(
    r[0] * ax, r[1] * ax, r[2] * ax, (2 * ox) / w - 1,
    d[0] * ay, d[1] * ay, d[2] * ay, 1 - (2 * oy) / h,
    f[0] * az, f[1] * az, f[2] * az, 0,
    0, 0, 0, 1,
  );
}

function eyeMatrix(view: AxisView, target: Matrix4): Matrix4 {
  const { eye, focal, near } = view.perspective!, far = drawnFar(view.perspective!);
  const { right: r, down: d, front: f, w, h } = view;
  const x = 2 * focal / w, y = -2 * focal / h;
  const z = (far + near) / (far - near), offset = dot(eye, f);
  return target.set(
    r[0] * x, r[1] * x, r[2] * x, -dot(eye, r) * x,
    d[0] * y, d[1] * y, d[2] * y, -dot(eye, d) * y,
    -f[0] * z, -f[1] * z, -f[2] * z, offset * z - 2 * far * near / (far - near),
    -f[0], -f[1], -f[2], offset,
  );
}

// A shift of `distance` units toward the viewer. The view is parallel, so every point draws on the same pixel, only
// nearer: a drawing laid exactly over another (a contour on the wall or ground it outlines) wins the depth test there
// instead of fighting it pixel by pixel.
export function towardViewer(view: AxisView, distance: number, target = new Matrix4()): Matrix4 {
  const [x, y, z] = view.front;
  return target.makeTranslation(x * distance, y * distance, z * distance);
}

export class AxisCamera extends Camera {
  private size = { width: 1, height: 1 };
  private readonly point = new Vector3();
  // How a vertex shader gets its depth from its distance (eye-depth.ts).
  readonly eyeDepth = { value: [1, 0, 0] };

  set(view: AxisView, reach: number): void {
    this.size = { width: view.w, height: view.h };
    if (view.perspective) eyeMatrix(view, this.projectionMatrix);
    else axisMatrix(view, reach, this.projectionMatrix);
    const near = view.perspective?.near ?? 0, far = view.perspective ? drawnFar(view.perspective) : 0;
    this.eyeDepth.value = far ? [0, (far + near) / (far - near), -2 * far * near / (far - near)] : [1, 0, 0];
    this.projectionMatrixInverse.copy(this.projectionMatrix).invert();
  }

  // Keep the city and the regional survey on the same rays, even at minimum tilt.
  // A second perspective eye at low orbit angles can sink inside a hillside.
  setHorizon(view: AxisView, reach: number): void {
    this.set(view.perspective ? { ...view, perspective: { ...view.perspective, far: reach, skyline: undefined } } : view, reach);
  }

  // The canvas pixel a world point lands on.
  toScreen(x: number, y: number, z: number): { x: number; y: number } {
    const p = this.point.set(x, y, z).applyMatrix4(this.projectionMatrix);
    return { x: ((p.x + 1) / 2) * this.size.width, y: ((1 - p.y) / 2) * this.size.height };
  }

  // Clip-space depth of a world point: smaller is nearer.
  depth(x: number, y: number, z: number): number {
    return this.point.set(x, y, z).applyMatrix4(this.projectionMatrix).z;
  }
}
