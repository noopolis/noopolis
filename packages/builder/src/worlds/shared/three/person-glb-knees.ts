// Linear skinning compresses the outside of a bent knee and folds the material at the back over itself.
// Give each trouser leg a bend corrective in bind space. Clones share the shape, never its influence.
import { Float32BufferAttribute, SkinnedMesh, Vector3, type Bone, type BufferGeometry, type Object3D } from "three";
import { smooth } from "../../core/index.ts";

const fitted = new WeakMap<BufferGeometry, BufferGeometry>();

function legShape(mesh: SkinnedMesh, geometry: BufferGeometry, thigh: number, shin: number, foot: number): Float32BufferAttribute {
  const pos = geometry.getAttribute("position"), index = geometry.getAttribute("skinIndex"), weight = geometry.getAttribute("skinWeight");
  const delta = new Float32BufferAttribute(new Float32Array(pos.count * 3), 3);
  const bind = (i: number) => new Vector3().setFromMatrixPosition(mesh.skeleton.boneInverses[i]!.clone().invert()).applyMatrix4(mesh.bindMatrix.clone().invert());
  const knee = bind(shin), ankle = bind(foot), length = knee.distanceTo(ankle);
  for (let i = 0; i < pos.count; i++) {
    let upper = 0, lower = 0, heel = -1, calf = -1, empty = -1;
    for (let j = 0; j < 4; j++) {
      const slot = index.getComponent(i, j), w = weight.getComponent(i, j);
      if (!w) empty = j;
      else if (slot === thigh) upper = w;
      else if (slot === shin) { lower = w; calf = j; }
      else if (slot === foot) heel = j;
    }
    // A boot-weighted trouser cuff should follow the calf above the shoe collar. Transfer that share
    // locally, leaving the hem partly attached, and never take a slot from an unrelated influence.
    if (heel >= 0 && (calf >= 0 || empty >= 0)) {
      const w = weight.getComponent(i, heel), to = calf >= 0 ? calf : empty;
      const transfer = w * smooth(.25, .75, w) * smooth(-.04, .11, (pos.getY(i) - ankle.y) / length);
      index.setComponent(i, to, shin);
      weight.setComponent(i, to, lower + transfer);
      weight.setComponent(i, heel, w - transfer);
    }
    if (!upper || !lower) continue;
    // At a right angle, equal shares shrink the bend radius by cos(45 degrees). The loss vanishes
    // where either joint carries all the weight. Ease out along the leg away from the joint.
    const y = pos.getY(i) - knee.y, z = pos.getZ(i) - knee.z;
    const mix = 4 * upper * lower * (1 - smooth(.08, .32, Math.abs(y) / length));
    // The back of the knee folds in. Leave room there as the thigh and calf come together.
    const back = smooth(0, .13, -z / length), radius = (Math.SQRT2 - 1) * (1 - .5 * back);
    delta.setXYZ(i, 0, y * mix * back * .4, z * mix * radius);
  }
  return delta;
}

/** Install only on plain skinned trousers. Preserve authored shapes and keep both loaded and fitted
 * clones on one geometry, including the shader warmup before the first draw. */
export function kneeCorrectives(scene: Object3D, bones: ReadonlyMap<string, Bone>): () => void {
  const drivers: (() => void)[] = [];
  scene.traverse((mesh) => {
    if (!(mesh instanceof SkinnedMesh) || mesh.name !== "trousers") return;
    const sides = ["L", "R"].map(s => (["thigh", "shin", "foot"] as const).map(n => bones.get(n + "." + s)!));
    const slots = sides.map(leg => leg.map(b => mesh.skeleton.bones.indexOf(b)));
    if (slots.some(leg => leg.includes(-1))) return;
    let geometry = fitted.get(mesh.geometry);
    if (!geometry) {
      if (mesh.geometry.morphAttributes.position?.length) return;
      const copy: BufferGeometry = mesh.geometry.clone();
      copy.morphTargetsRelative = true;
      copy.morphAttributes.position = slots.map(([a, b, c]) => legShape(mesh, copy, a!, b!, c!));
      geometry = copy;
      fitted.set(mesh.geometry, geometry);
      fitted.set(geometry, geometry);
    }
    if (mesh.geometry !== geometry) {
      mesh.geometry = geometry;
      mesh.updateMorphTargets();
    }
    sides.forEach(([, shin], i) => drivers.push(() => {
      // The loss of radius is quadratic in the half-angle sine. Do not extrapolate into deep folds.
      mesh.morphTargetInfluences![i] = Math.min(1, 2 * (1 - shin!.quaternion.w ** 2));
    }));
  });
  return () => { for (const drive of drivers) drive(); };
}
