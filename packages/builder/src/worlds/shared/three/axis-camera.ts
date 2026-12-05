// A three.js camera for the axis views the street and building engines frame (cityCamera): a world point
// lands at (ox + right·p · scale, oy + down·p · scale) in canvas pixels, and front·p is its nearness.
// Picking, labels and the GPU all read the same axes, so they land on the same pixel.
import { Camera, Matrix4, Vector3 } from "three";
import type { AxisView, Vec3 } from "../layout/scene-camera.ts";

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
    axisMatrix(view, reach, this.projectionMatrix);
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
