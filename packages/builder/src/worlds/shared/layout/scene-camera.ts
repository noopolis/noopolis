// The axis camera the street and building engines frame their scenes with: a parallel projection along
// yaw and tilt, fitted to a box (or a set of points) and then zoomed and panned. Picking, labels and both
// renderers project through it.
import { cityHome, isometric } from "@noopolis/model";

export type Vec3 = readonly [number, number, number];
// A world point as the scene builders hand it over: x, y, z.
export type Point = readonly number[];
// left, right, back, front.
export type Bounds = readonly number[];
export interface ScreenPoint { x: number; y: number; depth: number }

export interface AxisView {
  right: Vec3;
  down: Vec3;
  front: Vec3;
  // Canvas pixels per world unit, and where the world origin lands, in CSS pixels.
  scale: number;
  ox: number;
  oy: number;
  // The canvas size in CSS pixels.
  w: number;
  h: number;
}

export interface CameraPose {
  yaw: number;
  tilt: number;
  zoom: number;
  orbitPan: { x: number; y: number };
  orthographic?: boolean | undefined;
}

export interface SceneCamera extends AxisView {
  // The scale at zoom 1, and the point the pan is measured from.
  fit: number;
  center: Point;
  project(point: Point): ScreenPoint;
}

const dot = (a: Point, b: Vec3): number => (a[0] ?? 0) * b[0] + (a[1] ?? 0) * b[1] + (a[2] ?? 0) * b[2];

function axes(yaw: number, tilt: number): Pick<AxisView, "right" | "down" | "front"> {
  const c = Math.cos(yaw), s = Math.sin(yaw), ct = Math.cos(tilt), st = Math.sin(tilt);
  return { right: [c, 0, -s], down: [s * st, -ct, c * st], front: [s * ct, st, c * ct] };
}

export function sceneCamera(bounds: Bounds, height: number, u: CameraPose, w: number, h: number, plan = false,
  pivot?: Point | null, frame?: readonly Point[]): SceneCamera {
  const [l = 0, r = 0, b = 0, t = 0] = bounds;
  const yaw = plan ? 0 : u.yaw, tilt = plan ? Math.PI / 2 : Math.max(0.14, u.tilt);
  const home = plan ? axes(0, Math.PI / 2) : u.orthographic ? axes(isometric.yaw, isometric.tilt) : axes(cityHome.yaw, cityHome.tilt);
  const points: Point[] = frame ? [...frame] : [];
  if (!frame) for (const x of [l, r]) for (const z of [b, t]) for (const y of [0, height]) points.push([x, y, z]);
  const span = (axis: Vec3): number => Math.max(...points.map((p) => dot(p, axis))) - Math.min(...points.map((p) => dot(p, axis)));
  const fit = Math.min((w * (w < 500 ? 0.96 : 0.94)) / Math.max(0.1, span(home.right)), (h * 0.92) / Math.max(0.1, span(home.down)));
  const scale = fit * u.zoom, a = axes(yaw, tilt), center: Point = pivot || [(l + r) / 2, height * 0.43, (b + t) / 2];
  const ox = w / 2 - dot(center, a.right) * scale + u.orbitPan.x, oy = h / 2 - dot(center, a.down) * scale + u.orbitPan.y;
  return projected({ ...a, scale, fit, center, ox, oy, w, h });
}

/** A camera's projection as text (scale, origin, screen axes), for checks that the framing never changed. */
export const cameraKey = ({ w, h, scale, ox, oy, right, down }: SceneCamera): string =>
  [w, h, scale, ox, oy, ...right, ...down].map((n) => (Math.abs(n) < 5e-7 ? 0 : n).toFixed(6)).join(" ");

function projected(view: Omit<SceneCamera, "project">): SceneCamera {
  const { ox, oy, scale, right, down, front } = view;
  return { ...view, project: (p) => ({ x: ox + dot(p, right) * scale, y: oy + dot(p, down) * scale, depth: dot(p, front) }) };
}

// The world point on a horizontal plane (y = planeY) that projects to screen pixel (sx, sy).
export function screenToPlane(camera: AxisView, sx: number, sy: number, planeY = 0): [number, number, number] {
  const c = camera.right[0], s = -camera.right[2];
  const ct = -camera.down[1], st = camera.front[1];
  const u = (sx - camera.ox) / camera.scale;
  const v = Math.abs(st) > 1e-6 ? ((sy - camera.oy) / camera.scale + planeY * ct) / st : 0;
  return [u * c + v * s, planeY, -u * s + v * c];
}

// A camera part way (fraction 0 to 1) from one framing to another, keeping the target's centre on a
// straight screen path and the scale on a geometric one.
export function moveCamera(from: SceneCamera | null | undefined, to: SceneCamera, fraction: number): SceneCamera {
  if (!from || fraction >= 1) return to;
  const mix = (a: number, b: number): number => a + (b - a) * fraction;
  const start = from.project(to.center), end = to.project(to.center);
  const scale = from.scale * (to.scale / from.scale) ** fraction;
  return projected({
    ...to,
    ox: mix(start.x, end.x) - dot(to.center, to.right) * scale,
    oy: mix(start.y, end.y) - dot(to.center, to.down) * scale,
    scale,
  });
}
