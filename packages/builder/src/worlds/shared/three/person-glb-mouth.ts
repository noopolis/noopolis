// The lips of an authored character, found from its front teeth, as the look's own skeleton sees them: what brings a cup or a
// fork to them (layout/drawn-mouth.ts). And its wrists, for what its hands hold (layout/drawn-hands.ts).
import { Mesh, Vector3, type Object3D } from "three";
import { bone, noteDrawnHands, noteDrawnMouth, skinPoint, type RestSkeleton, type DrawnHand } from "../layout/index.ts";

export interface Mouth { node: Object3D; at: Vector3 }

/** The middle of the front teeth of a character, on the mesh that carries them. */
export function mouthOf(scene: Object3D): Mouth | undefined {
  const node = scene.getObjectByName("Teeth");
  if (!(node instanceof Mesh)) return undefined;
  const points = node.geometry.getAttribute("position"), at = new Vector3(0, 0, -Infinity), one = new Vector3();
  for (let i = 0; i < points.count; i++) if (one.fromBufferAttribute(points, i).z > at.z) at.copy(one);
  return points.count ? { node, at: at.setX(0) } : undefined;
}

const now = new Vector3();
/** Keeps where a posed character's lips are: `size` is the look's units in one of its metres. */
export function noteMouth(id: string, mouth: Mouth | undefined, holder: Object3D, rest: RestSkeleton, pose: ArrayLike<number> | undefined, size: number): void {
  if (!mouth || !pose) return noteDrawnMouth(id, undefined);
  holder.worldToLocal(now.copy(mouth.at).applyMatrix4(mouth.node.matrixWorld)).multiplyScalar(size);
  const o = bone.head * 12, joint = rest.joints[bone.head]!, off = [now.z, now.y, -now.x].map((v, k) => v - pose[o + k * 4 + 3]!);
  const along = (k: number): number => pose[o + k]! * off[0]! + pose[o + 4 + k]! * off[1]! + pose[o + 8 + k]! * off[2]! - joint[k]!;
  noteDrawnMouth(id, [along(0), along(1), along(2)]);
}

/** Keeps how far the wrists of a posed character are from the look's own: its left and right wrist bones, each only while that hand holds something. */
export function noteHands(id: string, wrists: readonly (Object3D | undefined)[], holder: Object3D, rest: RestSkeleton, pose: Float32Array | undefined, size: number): void {
  if (!pose || !wrists.some((w) => w)) return noteDrawnHands(id, undefined);
  noteDrawnHands(id, wrists.map((wrist, i): DrawnHand | undefined => {
    if (!wrist) return undefined;
    holder.worldToLocal(wrist.getWorldPosition(now)).multiplyScalar(size);
    const on = bone.hand[i]!, look = skinPoint(rest.joints[on]!, on, on, pose);
    return { look, off: [now.z - look[0], now.y - look[1], -now.x - look[2]] };
  }));
}
