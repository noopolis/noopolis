// A character's soles: the lowest points of whatever its feet wear, measured on each wearer's own skinned meshes at
// rest, so the rig (person-glb-rig.ts) can set each posed sole where the look's is, whatever the shoe's height.
import { Matrix4, Quaternion, SkinnedMesh, Vector3, type Bone, type BufferAttribute, type BufferGeometry, type InterleavedBufferAttribute, type Object3D } from "three";

// How far above a foot's lowest point a vertex still counts as sole: enough for the toe and heel as the foot tips.
const band = .03;
// The most sole points kept a foot: an even sample of the band from its lowest up, cheap to turn every frame.
const kept = 192;

type Attribute = BufferAttribute | InterleavedBufferAttribute;
interface Riders { index: Attribute; weight: Attribute; versions: readonly [number, number]; slots: ReadonlyMap<number, readonly number[]> }
// Which vertices each skeleton slot carries most, by geometry. Clones share it, as it depends on the skin weights alone.
// Where those vertices are does not: a fitted clone's joints and bindings are its own (person-custom.ts), so every
// wearer is measured on itself. Measured again whenever the geometry's skin attributes are replaced or updated.
const riders = new WeakMap<BufferGeometry, Riders>();

function ridersOf(geometry: BufferGeometry): ReadonlyMap<number, readonly number[]> {
  const index = geometry.getAttribute("skinIndex"), weight = geometry.getAttribute("skinWeight");
  if (!index || !weight) return new Map();
  const had = riders.get(geometry), versions = [version(index), version(weight)] as const;
  if (had && had.index === index && had.weight === weight && had.versions[0] === versions[0] && had.versions[1] === versions[1]) return had.slots;
  const slots = new Map<number, number[]>();
  for (let i = 0; i < index.count; i++) {
    let top = 0;
    for (let k = 1; k < 4; k++) if (weight.getComponent(i, k) > weight.getComponent(i, top)) top = k;
    const slot = index.getComponent(i, top), list = slots.get(slot);
    if (list) list.push(i);
    else slots.set(slot, [i]);
  }
  riders.set(geometry, { index, weight, versions, slots });
  return slots;
}
const version = (a: Attribute): number => "version" in a ? a.version : a.data.version;

// Drawn: a garment the look does not wear is hidden, and its sole is not the character's.
function shown(node: Object3D, scene: Object3D): boolean {
  for (let at: Object3D | null = node; at && at !== scene; at = at.parent) if (!at.visible) return false;
  return true;
}

/** Each foot's sole points at rest on this wearer, relative to its ankle (`ankles`, scene frame), by the order of
 * `feet`. A foot that nothing skinned rides on gets none, and the rig leaves it where the look's ankle is. With a
 * wider `within`, the points of a whole part: a hand's, from its wrist, all of them for `Infinity`. */
export function personSoles(scene: Object3D, feet: readonly Bone[], ankles: readonly Vector3[], within = band): Vector3[][] {
  scene.updateMatrixWorld(true);
  const inverse = new Matrix4().copy(scene.matrixWorld).invert(), all = feet.map((): Vector3[] => []), owner = new Map<Bone, number>();
  feet.forEach((foot, f) => foot.traverse((node) => { if ("isBone" in node && node.isBone) owner.set(node as Bone, f); }));
  scene.traverse((node) => {
    if (!(node instanceof SkinnedMesh) || !shown(node, scene)) return;
    const world = new Matrix4().multiplyMatrices(inverse, node.matrixWorld);
    for (const [slot, vertices] of ridersOf(node.geometry)) {
      const f = owner.get(node.skeleton.bones[slot]!);
      if (f !== undefined) for (const i of vertices) all[f]!.push(node.getVertexPosition(i, new Vector3()).applyMatrix4(world));
    }
  });
  return all.map((points, i) => {
    const low = points.reduce((m, p) => Math.min(m, p.y), Infinity);
    const sole = points.filter((p) => p.y <= low + within).sort((a, b) => a.y - b.y), step = Math.max(1, sole.length / kept);
    return Array.from({ length: Math.min(sole.length, kept) }, (_, k) => sole[Math.floor(k * step)]!.clone().sub(ankles[i]!));
  });
}

// How much of the thigh, from the hip, a seated wearer rests on: the back of the upper thigh.
const resting = .6;

/** How far under its hip joints (`hips`, scene frame) this wearer's thighs and what covers them reach seated (`depth`),
 * how far over them their front part rises (`lap`, what must pass under a table), and whether the lowest resting
 * contact rides on the pelvis rather than a thigh (`pelvisSeat`, e.g. a trouser seam): each thigh and shin turned as
 * `seated` gives them (thigh then shin, in the scene's frame), the thighs ahead and level. What the hips alone carry on
 * upper garments (a jacket's hem) is left out. Skinned once so turned (then put back). */
export function personSitDepth(scene: Object3D, thighs: readonly Bone[], shins: readonly Bone[], hips: readonly Vector3[], knees: readonly Vector3[],
  seated: (side: number) => readonly [Quaternion, Quaternion]): { depth: number; lap: number; pelvisSeat: boolean } {
  const saved = [...thighs, ...shins].map((b) => b.quaternion.clone());
  thighs.forEach((b, i) => {
    const [thigh, shin] = seated(i);
    b.quaternion.copy(thigh);
    shins[i]!.quaternion.copy(thigh).invert().multiply(shin);
  });
  const hip = hips[0]!, thigh = hip.distanceTo(knees[0]!);
  scene.updateMatrixWorld(true);
  const inverse = new Matrix4().copy(scene.matrixWorld).invert(), p = new Vector3();
  let low = Infinity, high = -Infinity, pelvisSeat = false;
  scene.traverse((node) => {
    if (!(node instanceof SkinnedMesh) || !shown(node, scene)) return;
    const world = new Matrix4().multiplyMatrices(inverse, node.matrixWorld);
    for (const [slot, vertices] of ridersOf(node.geometry)) {
      const attached = node.skeleton.bones[slot]!;
      const leg = thighs.includes(attached);
      if (!leg && !(node.name === "trousers" && thighs.some((b) => b.parent === attached))) continue;
      for (const i of vertices) {
        node.getVertexPosition(i, p).applyMatrix4(world);
        // Behind the hip the turned thigh would drag the buttock under the seat, which skinning cannot do.
        if (p.z >= hip.z && p.z - hip.z <= resting * thigh && p.y < low) { low = p.y; pelvisSeat = !leg; }
        if (leg && p.z - hip.z > resting * thigh && p.z - hip.z <= thigh) high = Math.max(high, p.y);
      }
    }
  });
  [...thighs, ...shins].forEach((b, i) => b.quaternion.copy(saved[i]!));
  scene.updateMatrixWorld(true);
  return { pelvisSeat, depth: Number.isFinite(low) ? hip.y - low : 0, lap: Number.isFinite(high) ? high - hip.y : 0 };
}
