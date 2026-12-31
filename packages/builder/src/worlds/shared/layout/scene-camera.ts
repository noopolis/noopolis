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

export interface EyeProjection {
  eye: Point;
  focal: number;
  near: number;
  far: number;
  /** How far a tower that is seen over the roofs is drawn, past `far` (the Detailed look). */
  skyline?: number | undefined;
  /** A first-person shot keeps detail resident around this destination, including on approach. */
  walkingTo?: Vec3;
  /** Physical viewpoint for haze while the lens moves back to match the parallel map. */
  airEye?: Vec3;
  /** Terrain/street ground Y under the eye (world units) for altitude-gated post-processing. */
  groundY?: number;
  /** The person looking through this eye, omitted from the drawing. */
  viewer?: string;
}

/** Where an eye's depth range ends. */
export const drawnFar = ({ far, skyline }: EyeProjection): number => Math.max(far, skyline ?? 0);

export interface AxisView {
  perspective?: EyeProjection | undefined;
  /** Destination camera while a flight is underway, so map tiles warm coarse coverage ahead of arrival. */
  headingTo?: AxisView | undefined;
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
  // Pan limits follow an explicit focus. An overview frames the skyline but still pans over the ground.
  panPlaneY?: number;
  project(point: Point): ScreenPoint;
}

export const dot = (a: Point, b: Vec3): number => (a[0] ?? 0) * b[0] + (a[1] ?? 0) * b[1] + (a[2] ?? 0) * b[2];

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
  return projected({ ...a, scale, fit, center, panPlaneY: pivot?.[1] ?? 0, ox, oy, w, h });
}

/** Turn a parallel view about an on-screen subject without moving it in the frame. */
export function orbitAbout(view: SceneCamera, pivot: Point, turn: number, rise: number, zoom = 1, shiftX = 0, shiftY = 0): SceneCamera {
  if (!turn && !rise && zoom === 1 && !shiftX && !shiftY) return view;
  const a = axes(Math.atan2(view.front[0], view.front[2]) + turn, Math.min(Math.PI / 2, Math.asin(view.front[1]) + rise));
  const { x, y } = view.project(pivot), scale = view.scale * zoom;
  return projected({ ...view, ...a, scale, ox: x + shiftX - dot(pivot, a.right) * scale, oy: y + shiftY - dot(pivot, a.down) * scale });
}

// The locked capture views use a camera at an actual point in the world.
export function eyeCamera(eye: Point, yaw: number, tilt: number, fov: number, w: number, h: number, far = 240, near = 0.08): SceneCamera {
  const basis = axes(yaw, tilt);
  const focal = h / (2 * Math.tan(fov * Math.PI / 360));
  const perspective = { eye, focal, near, far };
  const scale = focal / 18, view = { ...basis, perspective, w, h };
  return { ...basis, perspective, w, h, ox: w / 2, oy: h / 2, scale, fit: scale, center: eye,
    project: (point) => projectEye(view, point[0] ?? 0, point[1] ?? 0, point[2] ?? 0, { x: 0, y: 0, depth: 0 }),
  };
}

type EyeView = Pick<SceneCamera, "right" | "down" | "front" | "w" | "h"> & { perspective: EyeProjection };

/** A perspective camera's projection of (x, y, z) written into `out`, as its `project` gives it, with nothing allocated:
 * for callers that project thousands of points a frame. Off the near and far planes it is x = y = Infinity. */
export function projectEye(view: EyeView, x: number, y: number, z: number, out: ScreenPoint): ScreenPoint {
  const { eye, focal, near, far } = view.perspective, { right, down, front } = view;
  const ex = eye[0] ?? 0, ey = eye[1] ?? 0, ez = eye[2] ?? 0;
  const depth = (ex - x) * (front[0] ?? 0) + (ey - y) * (front[1] ?? 0) + (ez - z) * (front[2] ?? 0);
  if (depth < near || depth > far) { out.x = Infinity; out.y = Infinity; out.depth = -Infinity; return out; }
  const k = focal / depth;
  out.x = view.w / 2 + ((x - ex) * (right[0] ?? 0) + (y - ey) * (right[1] ?? 0) + (z - ez) * (right[2] ?? 0)) * k;
  out.y = view.h / 2 + ((x - ex) * (down[0] ?? 0) + (y - ey) * (down[1] ?? 0) + (z - ez) * (down[2] ?? 0)) * k;
  out.depth = -depth;
  return out;
}

/** A camera's projection as text (scale, origin, screen axes), for checks that the framing never changed. */
export const cameraKey = ({ w, h, scale, ox, oy, right, down, perspective }: SceneCamera): string =>
  [w, h, scale, ox, oy, ...right, ...down, ...(perspective ? [...perspective.eye, perspective.focal] : [])].map((n) => (Math.abs(n) < 5e-7 ? 0 : n).toFixed(6)).join(" ");

/** The plan direction the lens points along (its look direction flattened onto the ground), as text; "0 0" for a lens looking straight down. */
export const lensKey = ({ front }: Pick<SceneCamera, "front">): string => {
  const hx = -(front[0] ?? 0), hz = -(front[2] ?? 0), n = Math.hypot(hx, hz);
  return n < 1e-6 ? "0 0" : `${(hx / n).toFixed(5)} ${(hz / n).toFixed(5)}`;
};

function projected(view: Omit<SceneCamera, "project">): SceneCamera {
  const { ox, oy, scale, right, down, front } = view;
  return { ...view, project: (p) => ({ x: ox + dot(p, right) * scale, y: oy + dot(p, down) * scale, depth: dot(p, front) }) };
}

// The world point on a horizontal plane (y = planeY) that projects to screen pixel (sx, sy).
export function screenToPlane(camera: AxisView, sx: number, sy: number, planeY = 0): [number, number, number] {
  const eye = camera.perspective;
  if (eye) {
    const u = (sx - camera.w / 2) / eye.focal, v = (sy - camera.h / 2) / eye.focal;
    const ray = camera.front.map((n, i) => -n + u * (camera.right[i] ?? 0) + v * (camera.down[i] ?? 0));
    const distance = (planeY - (eye.eye[1] ?? 0)) / (ray[1] || 1e-8);
    const depth = distance > eye.near ? Math.min(distance, eye.far) : eye.far;
    return [(eye.eye[0] ?? 0) + (ray[0] ?? 0) * depth, planeY, (eye.eye[2] ?? 0) + (ray[2] ?? 0) * depth];
  }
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
