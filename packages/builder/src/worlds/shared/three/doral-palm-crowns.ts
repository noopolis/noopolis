// Soft leaf edges for every palm of Doral seen from close by.
import { DoubleSide, Mesh, MeshStandardMaterial, type Object3D } from "three";

// Small copies of a leaf picture average thin leaflets away. Far crowns get that share of leaf back, step by step.
const KEEP_COVER = `
  #ifdef USE_MAP
    vec2 leafTexel = vMapUv * vec2(textureSize(map, 0));
    float leafStep = 0.5 * log2(max(max(dot(dFdx(leafTexel), dFdx(leafTexel)), dot(dFdy(leafTexel), dFdy(leafTexel))), 1.0));
    diffuseColor.a = min(1.0, diffuseColor.a * (1.0 + 0.45 * leafStep));
  #endif
  #include <alphatest_fragment>`;

function keepCover(mat: MeshStandardMaterial): void {
  const own = mat.onBeforeCompile, key = mat.customProgramCacheKey();
  mat.onBeforeCompile = (shader, renderer) => { own.call(mat, shader, renderer); shader.fragmentShader = shader.fragmentShader.replace("#include <alphatest_fragment>", KEEP_COVER); };
  mat.customProgramCacheKey = () => `${key}|cover`;
}

/** Leaves draw twice: the solid middle writes depth, then a thin blended rim softens the cut edge. */
export function softenLeafEdges(root: Object3D): void {
  const rims = new Map<MeshStandardMaterial, MeshStandardMaterial>(), leaves: Mesh[] = [];
  root.traverse((obj) => { if (obj instanceof Mesh && obj.material instanceof MeshStandardMaterial && obj.material.alphaTest > 0 && obj.material.map) leaves.push(obj); });
  for (const leaf of leaves) {
    const solid = leaf.material as MeshStandardMaterial;
    let rim = rims.get(solid);
    if (!rim) {
      keepCover(solid);
      rim = solid.clone();
      rim.onBeforeCompile = solid.onBeforeCompile;
      rim.customProgramCacheKey = solid.customProgramCacheKey;
      Object.assign(rim, { transparent: true, depthWrite: false, alphaTest: 0.06, side: DoubleSide });
      rims.set(solid, rim);
      solid.alphaTest = 0.55;
    }
    const soft = new Mesh(leaf.geometry, rim);
    soft.position.copy(leaf.position); soft.quaternion.copy(leaf.quaternion); soft.scale.copy(leaf.scale);
    soft.castShadow = false;
    soft.receiveShadow = leaf.receiveShadow;
    soft.renderOrder = 2;
    leaf.parent?.add(soft);
  }
}
