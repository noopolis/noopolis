// A character's soles: the lowest points of whatever its feet wear, measured on each wearer's own skinned meshes at
// rest, so the rig (person-glb-rig.ts) can set each posed sole where the look's is, whatever the shoe's height.
import { Matrix4, SkinnedMesh, Vector3, type Bone, type BufferAttribute, type BufferGeometry, type InterleavedBufferAttribute, type Object3D } from "three";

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
 * `feet`. A foot that nothing skinned rides on gets none, and the rig leaves it where the look's ankle is. */
export function personSoles(scene: Object3D, feet: readonly Bone[], ankles: readonly Vector3[]): Vector3[][] {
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
    const sole = points.filter((p) => p.y <= low + band).sort((a, b) => a.y - b.y), step = Math.max(1, sole.length / kept);
    return Array.from({ length: Math.min(sole.length, kept) }, (_, k) => sole[Math.floor(k * step)]!.clone().sub(ankles[i]!));
  });
}
