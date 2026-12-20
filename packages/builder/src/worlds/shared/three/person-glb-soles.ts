// A character's soles: the lowest points of whatever its feet wear, measured once from its own skinned meshes at rest,
// so the rig (person-glb-rig.ts) can set each posed sole where the look's is, whatever the shoe's height.
import { Matrix4, SkinnedMesh, Vector3, type Bone, type BufferGeometry, type Object3D } from "three";

// How far above a foot's lowest point a vertex still counts as sole: enough for the toe and heel as the foot tips.
const band = .03;
// The most sole points kept a foot: an even sample of the band from its lowest up, cheap to turn every frame.
const kept = 192;
// Clones share geometry and rest, so a mesh is measured once whichever clone asks.
const measured = new WeakMap<BufferGeometry, Vector3[][]>();

// Each foot's vertices in one mesh, in the scene's frame at rest: those its foot or toes carry most.
function feetOf(mesh: SkinnedMesh, feet: readonly ReadonlySet<Bone>[], inverse: Matrix4): Vector3[][] {
  const found = feet.map((): Vector3[] => []), index = mesh.geometry.getAttribute("skinIndex"), weight = mesh.geometry.getAttribute("skinWeight");
  if (!index || !weight) return found;
  const owner = new Map<Bone, number>();
  feet.forEach((carried, f) => { for (const b of carried) owner.set(b, f); });
  const world = new Matrix4().multiplyMatrices(inverse, mesh.matrixWorld);
  for (let i = 0; i < index.count; i++) {
    let top = 0;
    for (let k = 1; k < 4; k++) if (weight.getComponent(i, k) > weight.getComponent(i, top)) top = k;
    const foot = owner.get(mesh.skeleton.bones[index.getComponent(i, top)]!);
    if (foot !== undefined) found[foot]!.push(mesh.getVertexPosition(i, new Vector3()).applyMatrix4(world));
  }
  return found;
}

// Drawn: a garment the look does not wear is hidden, and its sole is not the character's.
function shown(node: Object3D, scene: Object3D): boolean {
  for (let at: Object3D | null = node; at && at !== scene; at = at.parent) if (!at.visible) return false;
  return true;
}

/** Each foot's sole points at rest, relative to its ankle (`ankles`, scene frame), by the order of `feet`. A foot that
 * nothing skinned rides on gets none, and the rig leaves it where the look's ankle is. */
export function personSoles(scene: Object3D, feet: readonly Bone[], ankles: readonly Vector3[]): Vector3[][] {
  const inverse = new Matrix4().copy(scene.matrixWorld).invert(), all = feet.map((): Vector3[] => []);
  const carried = feet.map((foot) => {
    const set = new Set<Bone>();
    foot.traverse((node) => { if ("isBone" in node && node.isBone) set.add(node as Bone); });
    return set;
  });
  scene.traverse((node) => {
    if (!(node instanceof SkinnedMesh) || !shown(node, scene)) return;
    let mine = measured.get(node.geometry);
    if (!mine) measured.set(node.geometry, mine = feetOf(node, carried, inverse));
    mine.forEach((points, f) => all[f]!.push(...points));
  });
  return all.map((points, i) => {
    const low = points.reduce((m, p) => Math.min(m, p.y), Infinity);
    const sole = points.filter((p) => p.y <= low + band).sort((a, b) => a.y - b.y), step = Math.max(1, sole.length / kept);
    return Array.from({ length: Math.min(sole.length, kept) }, (_, k) => sole[Math.floor(k * step)]!.clone().sub(ankles[i]!));
  });
}
