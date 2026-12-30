// Soft leaf edges for every palm of Doral seen from close by.
import { BufferGeometry, DoubleSide, Float32BufferAttribute, Mesh, MeshStandardMaterial, type Object3D } from "three";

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

// Buds in the local coordinates of the trunk meshes, shared by all three detail levels.
const BUDS: Record<string, readonly [number, number, number]> = {
  "royal-palm-a": [.58, 12.65, 1.15], "royal-palm-b": [1.48, 9, -.14],
  "royal-palm-c": [-1.72, 11.85, 1.23], "royal-palm-d": [1.8, 12.5, 1.28],
  "royal-palm-e": [-2.04, 11.9, -.52], "royal-palm-f": [-.55, 12.15, 1.10],
  "date-palm": [0, 4, 0], "date-palm-b": [0, 4, 0],
};

/** The lower whorl of older, weeping fronds. A folded strip per frond shares the shaft draw. */
export function palmSkirt(part: string): Mesh<BufferGeometry, MeshStandardMaterial> | undefined {
  const bud = BUDS[part];
  if (!bud) return;
  const [x, y, z] = bud, date = part.startsWith("date");
  const points: number[] = [], uv: number[] = [], colours: number[] = [], indices: number[] = [];
  function quad(a: number, stride: number): void {
    indices.push(a, a + 1, a + stride, a + 1, a + 1 + stride, a + stride);
  }
  if (!date) {
    // Smooth green crownshaft from the last bark ring to the bud.
    for (let j = 0; j <= 4; j++) {
      const t = j / 4, r = .203 + .048 * Math.sin(Math.PI * t), lean = .63 + .37 * t;
      for (let i = 0; i <= 10; i++) {
        const a = i * Math.PI / 5;
        if (j < 4 && i < 10) quad(points.length / 3, 11);
        points.push(x * lean + r * Math.cos(a), y - 2.45 + 2.8 * t, z * lean + r * Math.sin(a));
        uv.push(i / 10, -1 - t);
        colours.push(.14, .23, .046);
      }
    }
  }
  const count = date ? 28 : 23;
  for (let i = 0; i < count; i++) {
    const angle = i * 2.39996, dx = Math.cos(angle), dz = Math.sin(angle), age = i / (count - 1);
    const reach = (date ? 4.65 : 3.48) * (1 - .46 * age * age) * (.93 + .07 * Math.cos(i * 3.7));
    const drop = (date ? 2.75 - age * 4.6 : .1 - age * 3.92) + .28 * dz;
    for (let j = 0; j <= 8; j++) {
      const t = j / 8, arch = 4 * t * (1 - t), radial = reach * t * (1.55 - .55 * t);
      const width = (.06 + .57 * Math.sqrt(arch)) * (date ? 1.36 : 1);
      const green = (.046 + .07 * t) * (1 - .35 * age) * (1 + .21 * dx);
      for (let k = -1; k <= 1; k++) {
        const side = width * k + dz * .30 * t * t;
        if (j < 8 && k < 1) quad(points.length / 3, 3);
        points.push(x + radial * dx - side * dz, y + drop * t + (1.03 + .3 * age) * arch - .58 * width * Math.abs(k), z + radial * dz + side * dx);
        uv.push(k, t);
        colours.push(green * (.46 + .25 * age), green, green * .14);
      }
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(points, 3));
  geometry.setAttribute("color", new Float32BufferAttribute(colours, 3));
  geometry.setAttribute("uv", new Float32BufferAttribute(uv, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  const material = new MeshStandardMaterial({ name: "CrownSkirt", side: DoubleSide, roughness: .88 });
  Object.assign(material, { defines: { STANDARD: "", USE_UV: "" } });
  return new Mesh(geometry, material);
}
