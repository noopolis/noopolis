import { robotMotionPoint } from "./robot-body-motion.ts";
import { idlePoint, isIdlePacked } from "./body-idle-pose.ts";
import { gaitPoint, type BodyGait } from "./body-gait.ts";
import { boneOf, skinPoint, type MeshSkin } from "./body-skeleton.ts";
import { dot, type EyeProjection, type Point, type SceneCamera, type Vec3 } from "./scene-camera.ts";

// Where a traffic body stands and how it is posed, as the painters place its model points.
export interface TrafficPlacement {
  at: Point;
  scale: number;
  turn: readonly number[];
  step: number;
  deformation?: readonly number[] | null | undefined;
  // A posed person's bone matrices, for a model with a skin (body-skeleton.ts).
  pose?: ArrayLike<number> | undefined;
  mesh?: { gait?: BodyGait | undefined; idleFrame?: readonly number[] | undefined; skin?: MeshSkin | undefined } | undefined;
}

export function trafficPoint(point: Point, instance: TrafficPlacement): Vec3 {
  const { deformation } = instance, gait = instance.mesh?.gait;
  const moved = !deformation ? point : isIdlePacked(deformation) ? idlePoint(point, deformation, gait, instance.mesh?.idleFrame)
    : robotMotionPoint(point, deformation);
  const skin = instance.mesh?.skin, posed = skin && instance.pose ? skinned(point, moved, skin, instance.pose) : moved;
  const { at, scale, turn: [c = 1, s = 0], step } = instance;
  const [x = 0, y = 0, z = 0] = gaitPoint(posed, step, gait, instance.mesh?.idleFrame?.[3]);
  return [(at[0] ?? 0) + scale * (c * x - s * z), (at[1] ?? 0) + scale * y, (at[2] ?? 0) + scale * (s * x + c * z)];
}

// The GPU's bodySkinPoint: the bones come from where the point lies at rest, the matrices move it as deformed.
function skinned(rest: Point, moved: Point, skin: MeshSkin, pose: ArrayLike<number>): Vec3 {
  const weights = skin.weights?.get(rest);
  if (weights) return skinPoint(moved, weights[0], weights[1], pose);
  const [a, b, w] = boneOf(rest, skin.rest, skin.measures, skin.bone);
  return skinPoint(moved, a, b + Math.min(.995, Math.max(0, w)), pose);
}

type ViewCamera = Pick<SceneCamera, "project" | "scale" | "w" | "h"> & Partial<Pick<SceneCamera, "perspective" | "right" | "down" | "front">>;
type EyeView = Pick<SceneCamera, "w" | "h" | "right" | "down" | "front">;

export function trafficVisible(item: { at: Point; scale: number; mesh: { radius?: number | undefined } }, camera: ViewCamera): boolean {
  const reach = (item.mesh.radius ?? NaN) * item.scale;
  const { perspective, right, down, front } = camera;
  if (perspective && right && down && front) return sphereInView(item.at, reach, perspective, { w: camera.w, h: camera.h, right, down, front });
  const p = camera.project(item.at), r = reach * camera.scale;
  return p.x + r >= 0 && p.y + r >= 0 && p.x - r <= camera.w && p.y - r <= camera.h;
}

// Across its bounding sphere, which is about twice a walker's height: a walker under three pixels tall.
const tinyPixels = 6;

// An eye camera sees a body whose bounding sphere reaches into its view, even while the body's anchor stands
// beside or behind it: a train pulling out past a platform camera fills the frame after its nose has passed.
function sphereInView(at: Point, reach: number, eye: EyeProjection, camera: EyeView): boolean {
  const depth = dot(eye.eye, camera.front) - dot(at, camera.front);
  const x = dot(at, camera.right) - dot(eye.eye, camera.right), y = dot(at, camera.down) - dot(eye.eye, camera.down);
  const a = camera.w / (2 * eye.focal), b = camera.h / (2 * eye.focal);
  // Signed distances outside the near and far planes and the four sides; the sphere is seen if none exceeds its reach.
  // A body too far to span a few pixels is left out: a street-level view down a long street sees hundreds of them.
  return depth + reach >= eye.near && depth - reach <= eye.far && 2 * reach * eye.focal >= tinyPixels * depth &&
    (Math.abs(x) - a * depth) / Math.hypot(1, a) <= reach && (Math.abs(y) - b * depth) / Math.hypot(1, b) <= reach;
}
