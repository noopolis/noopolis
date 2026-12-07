// A three.js camera for the axis views the street and building engines frame (cityCamera): a world point
// lands at (ox + right·p · scale, oy + down·p · scale) in canvas pixels, and front·p is its nearness.
// Picking, labels and the GPU all read the same axes, so they land on the same pixel.
import { Camera, Matrix4, Vector3 } from "three";
import { dot, type AxisView, type Vec3 } from "../layout/scene-camera.ts";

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
  const { eye, focal, near, far } = view.perspective!;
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

// Perspective-matched far-horizon projection anchored to `view` at the viewport centre: at steep top-down angles
// it collapses cleanly to `axisMatrix` (zero seam near the city), while at low horizon-facing angles it applies
// true perspective foreshortening so distant mountains and plains at real 10 km distances subtend their true angles.
export function horizonMatrix(view: AxisView, reach: number, target = new Matrix4()): Matrix4 {
  const tilt = Math.asin(Math.max(0, Math.min(1, view.front[1])));
  const blendT = Math.max(0, Math.min(1, (0.46 - tilt) / 0.22));
  const persp = blendT * blendT * (3 - 2 * blendT);
  if (persp <= 1e-4) return axisMatrix(view, reach, target);
  const { right: r, down: d, front: f, scale, ox, oy, w, h } = view;
  // Anchor plane: world point on y = 0 that projects to screen centre (w/2, h/2).
  const c = r[0], s = -r[2], st = f[1];
  const u0 = (w / 2 - ox) / scale;
  const v0 = Math.abs(st) > 1e-6 ? ((h / 2 - oy) / scale) / st : 0;
  const px = u0 * c + v0 * s, pz = -u0 * s + v0 * c;
  const z0 = -(px * f[0] + pz * f[2]);
  const dist = Math.max(210, h / (2 * scale * 0.34));
  const invD = persp / dist;
  const zNear = -0.82 / invD, zFar = Math.max(reach, 4000);
  const aZ = (2 + invD * (zFar + zNear)) / (zFar - zNear);
  const bZ = (1 + invD * zFar) - aZ * zFar;
  const ax = (2 * scale) / w, ay = (-2 * scale) / h;
  const tx = (2 * ox) / w - 1, ty = 1 - (2 * oy) / h;
  return target.set(
    r[0] * ax, r[1] * ax, r[2] * ax, tx,
    d[0] * ay, d[1] * ay, d[2] * ay, ty,
    -f[0] * aZ, -f[1] * aZ, -f[2] * aZ, -z0 * aZ + bZ,
    -f[0] * invD, -f[1] * invD, -f[2] * invD, 1 - z0 * invD,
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

  set(view: AxisView, reach: number): void {
    this.size = { width: view.w, height: view.h };
    if (view.perspective) eyeMatrix(view, this.projectionMatrix);
    else axisMatrix(view, reach, this.projectionMatrix);
    this.projectionMatrixInverse.copy(this.projectionMatrix).invert();
  }

  setHorizon(view: AxisView, reach: number): void {
    this.size = { width: view.w, height: view.h };
    if (view.perspective) eyeMatrix({ ...view, perspective: { ...view.perspective, far: reach } }, this.projectionMatrix);
    else horizonMatrix(view, reach, this.projectionMatrix);
    this.projectionMatrixInverse.copy(this.projectionMatrix).invert();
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
