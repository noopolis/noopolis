// The pieces a loaded Doral part is drawn from: all its meshes of one paint joined into one, and one plain body for its shadow.
// A sedan of 88 meshes is 17 pieces that way, the lion fountain 5 instead of 73.
import {
  BufferAttribute, BufferGeometry, DoubleSide, InstancedMesh, Matrix3, Matrix4, Mesh, MeshBasicMaterial, MeshPhysicalMaterial, MeshStandardMaterial, Sphere, Texture, Vector3,
  type Material, type Object3D,
} from "three";

const TRUNK = /trunk|^MI_MWPalmTree_Bark/i, PAINT = /paint_black|^mat_body/i, UNDER_CAR = /^Mat_ContactShadow/i;

export interface DoralPiece {
  readonly geometry: BufferGeometry;
  readonly material: Material;
  /** Its place in the part. */
  readonly own: Matrix4;
  readonly order: number;
  /** A palm's own trunk, which a crown on another trunk leaves out. */
  readonly trunk: boolean;
  /** Takes the body colour of its car. */
  readonly paint: boolean;
  readonly receive: boolean;
  /** Already many of its own, such as the blades of the lawn: drawn as it came. */
  readonly many?: InstancedMesh;
}
export interface DoralPart { readonly pieces: readonly DoralPiece[]; readonly casts: readonly DoralPiece[]; readonly sphere: Sphere }

const hasPicture = (mat: Material): boolean => Object.entries(mat).some(([name, value]) => name !== "envMap" && value instanceof Texture);

const prints = new WeakMap<object, string>();
/** A number for the picture of a texture: a palm holds the same scan several times over. */
function print(texture: Texture): string {
  const image = (texture.mipmaps?.[0] ?? texture.image) as { data?: ArrayLike<number>; width?: number } | null, data = image?.data;
  if (!image || !data) return texture.uuid;
  let known = prints.get(image);
  if (!known) {
    let sum = 0;
    for (let i = 0; i < data.length; i += 7) sum = (Math.imul(sum, 31) + data[i]!) | 0;
    prints.set(image, known = `${sum}:${data.length}:${image.width}`);
  }
  return [known, texture.channel, texture.wrapS, texture.wrapT, ...texture.repeat.toArray(), ...texture.offset.toArray(), texture.rotation].join();
}

/** What a paint looks like: two materials with one look are one. */
function lookOf(mat: Material): string {
  if (!(mat instanceof MeshStandardMaterial) || mat.emissive.r + mat.emissive.g + mat.emissive.b > 0) return mat.uuid;
  const pictures = Object.entries(mat).flatMap(([name, value]) => name !== "envMap" && value instanceof Texture ? [`${name}=${print(value)}`] : []);
  return [surfaceOf(mat), ...mat.color.toArray(), mat.vertexColors, mat.transparent, mat.opacity, mat.alphaTest, mat.depthWrite, mat.polygonOffsetFactor, ...mat.normalScale.toArray(), PAINT.test(mat.name), UNDER_CAR.test(mat.name), ...pictures].join();
}

/** One geometry of all `meshes`, in the coordinates of the part. Their packed numbers become plain ones, as each had its own scale. */
function joined(meshes: readonly Mesh[], names: readonly string[], back: Matrix4, plain = false): BufferGeometry {
  const place = new Matrix4(), turn = new Matrix3(), v = new Vector3(), index: number[] = [], out = new BufferGeometry();
  const sizes = names.map((name) => (meshes[0]!.geometry as BufferGeometry).getAttribute(name).itemSize), total = meshes.reduce((sum, mesh) => sum + mesh.geometry.getAttribute("position").count, 0);
  const data = sizes.map((size) => new Float32Array(total * size)), colours = plain && new Float32Array(total * 3), gloss = plain && new Float32Array(total * 2);
  let from = 0;
  for (const mesh of meshes) {
    const geometry = mesh.geometry as BufferGeometry, count = geometry.getAttribute("position").count, own = geometry.getIndex();
    place.multiplyMatrices(back, mesh.matrixWorld); turn.getNormalMatrix(place);
    names.forEach((name, k) => {
      const source = geometry.getAttribute(name), size = sizes[k]!, to = data[k]!;
      for (let i = 0; i < count; i++) {
        if (name === "position") v.fromBufferAttribute(source, i).applyMatrix4(place).toArray(to, (from + i) * 3);
        else if (name === "normal") v.fromBufferAttribute(source, i).applyMatrix3(turn).normalize().toArray(to, (from + i) * 3);
        else for (let c = 0; c < size; c++) to[(from + i) * size + c] = source.getComponent(i, c);
      }
    });
    if (colours && gloss) {
      const { color, roughness, metalness } = mesh.material as MeshStandardMaterial;
      for (let i = from; i < from + count; i++) { color.toArray(colours, i * 3); gloss[i * 2] = roughness; gloss[i * 2 + 1] = metalness; }
    }
    // A mirrored piece turns its triangles round.
    const [b, c] = place.determinant() < 0 ? [2, 1] : [1, 2], corners = own?.count ?? count, at = (i: number): number => from + (own ? own.getX(i) : i);
    for (let i = 0; i + 2 < corners; i += 3) index.push(at(i), at(i + b), at(i + c));
    from += count;
  }
  names.forEach((name, k) => out.setAttribute(name, new BufferAttribute(data[k]!, sizes[k]!)));
  if (colours && gloss) out.setAttribute("color", new BufferAttribute(colours, 3)).setAttribute("gloss", new BufferAttribute(gloss, 2));
  return out.setIndex(index);
}

/** Paints without a picture that differ in their colour and gloss alone share this key, and both go to the corners. */
function plainKey(mat: MeshStandardMaterial): string | null {
  if (hasPicture(mat) || mat.vertexColors || mat.transparent || PAINT.test(mat.name) || mat.emissive.r + mat.emissive.g + mat.emissive.b > 0) return null;
  return coatOf(mat);
}

function surfaceOf(mat: MeshStandardMaterial): string { return [mat.roughness, mat.metalness, coatOf(mat)].join(); }

function coatOf(mat: MeshStandardMaterial): string {
  const gloss = mat instanceof MeshPhysicalMaterial ? [mat.clearcoat, mat.clearcoatRoughness, mat.specularIntensity, mat.ior, ...mat.specularColor.toArray()] : [];
  return [mat.type, mat.envMapIntensity, mat.side, mat.shadowSide, ...gloss, mat.customProgramCacheKey()].join();
}

/** The same paint in white: its colour comes from the corners, with the gloss, or from each car. */
export function paler(source: MeshStandardMaterial, corners: boolean): MeshStandardMaterial {
  const mat = source.clone();
  mat.color.setHex(0xffffff); mat.vertexColors = corners;
  mat.onBeforeCompile = corners ? (shader, renderer) => {
    source.onBeforeCompile(shader, renderer);
    shader.vertexShader = `attribute vec2 gloss;\nvarying vec2 vGloss;\n${shader.vertexShader.replace("#include <begin_vertex>", "#include <begin_vertex>\nvGloss = gloss;")}`;
    shader.fragmentShader = `varying vec2 vGloss;\n${shader.fragmentShader.replace("#include <roughnessmap_fragment>", "float roughnessFactor = vGloss.x;").replace("#include <metalnessmap_fragment>", "float metalnessFactor = vGloss.y;")}`;
  } : source.onBeforeCompile;
  mat.customProgramCacheKey = corners ? () => `${source.customProgramCacheKey()}-gloss` : source.customProgramCacheKey;
  return mat;
}

/** Joins the refined meshes of a loaded part. `car` also joins paints that differ in their colour and gloss alone. */
export function doralPart(root: Object3D, car: boolean): DoralPart {
  root.updateMatrixWorld(true);
  const plains = new Set<string>(), back = root.matrixWorld.clone().invert(), groups = new Map<string, Mesh[]>(), casting = new Map<string, Mesh[]>(), pieces: DoralPiece[] = [], casts: DoralPiece[] = [], looks = new Map<Material, string>(), sphere = new Sphere().makeEmpty();
  root.traverseVisible((node) => {
    if (!(node instanceof Mesh) || Array.isArray(node.material)) return;
    const mat = node.material as Material, geometry = node.geometry as BufferGeometry;
    if (node instanceof InstancedMesh) {
      pieces.push({ geometry, material: mat, own: new Matrix4().multiplyMatrices(back, node.matrixWorld), order: node.renderOrder, trunk: false, paint: false, receive: node.receiveShadow, many: node });
      return;
    }
    // Glass that bends what is behind it makes three.js draw the whole scene twice. Palm leaves let 5% through, car lamps have their own light.
    if (mat instanceof MeshPhysicalMaterial) mat.transmission = 0;
    // Both sides of a see-through sheet in one draw.
    mat.forceSinglePass = true;
    geometry.computeBoundingSphere();
    sphere.union(geometry.boundingSphere!.clone().applyMatrix4(new Matrix4().multiplyMatrices(back, node.matrixWorld)));
    const trunk = TRUNK.test(mat.name), plain = car && mat instanceof MeshStandardMaterial ? plainKey(mat) : null;
    const key = plain ?? [looks.get(mat) ?? looks.set(mat, lookOf(mat)).get(mat), trunk, node.renderOrder, ...Object.keys(geometry.attributes).sort()].join();
    if (plain) plains.add(key);
    groups.set(key, [...groups.get(key) ?? [], node]);
    if (!node.castShadow) return;
    const cut = mat.alphaTest > 0 && !!(mat as MeshStandardMaterial).map;
    const cast = cut ? key : `${trunk}`;
    casting.set(cast, [...casting.get(cast) ?? [], node]);
  });
  for (const [key, meshes] of groups) {
    const [first] = meshes as [Mesh], source = first.material as MeshStandardMaterial, names = Object.keys(first.geometry.attributes).sort();
    const tinted = plains.has(key) && meshes.some((mesh) => mesh.material !== source), paint = PAINT.test(source.name);
    const material = tinted ? paler(source, true) : source, single = meshes.length === 1;
    const geometry = single ? first.geometry as BufferGeometry : joined(meshes, tinted ? ["normal", "position"] : names, back, tinted);
    const piece: DoralPiece = {
      geometry, material, own: single ? new Matrix4().multiplyMatrices(back, first.matrixWorld) : new Matrix4(), order: UNDER_CAR.test(source.name) ? -0.5 : first.renderOrder,
      trunk: TRUNK.test(source.name), paint, receive: first.receiveShadow,
    };
    pieces.push(piece);
    if (casting.has(key)) casts.push(piece);
  }
  for (const [key, meshes] of casting) {
    if (groups.has(key)) continue;
    casts.push({ geometry: joined(meshes, ["position"], back), material: new MeshBasicMaterial({ side: DoubleSide }), own: new Matrix4(), order: 0, trunk: key.startsWith("true"), paint: false, receive: false });
  }
  return { pieces, casts, sphere };
}

/** Joins the small meshes of one paint in a loaded model whose materials are done: the water of a fountain, the bars of a lantern. */
export function joinSmall(root: Object3D, most = 6000): void {
  root.updateMatrixWorld(true);
  const back = root.matrixWorld.clone().invert(), groups = new Map<string, Mesh[]>();
  root.traverseVisible((node) => {
    if (!(node instanceof Mesh) || Array.isArray(node.material) || node.children.length || node instanceof InstancedMesh || (node.geometry.getIndex()?.count ?? 0) > most * 3) return;
    const key = [(node.material as Material).name, ...Object.keys(node.geometry.attributes).sort()].join();
    groups.set(key, [...groups.get(key) ?? [], node]);
  });
  for (const meshes of groups.values()) {
    const [first] = meshes as [Mesh], material = first.material as Material;
    if (meshes.length < 2) continue;
    material.forceSinglePass = true;
    const mesh = new Mesh(joined(meshes, Object.keys(first.geometry.attributes).sort(), back), material);
    mesh.castShadow = first.castShadow; mesh.receiveShadow = first.receiveShadow; mesh.frustumCulled = first.frustumCulled;
    for (const old of meshes) { old.removeFromParent(); old.geometry.dispose(); if (old.material !== material) (old.material as Material).dispose(); }
    root.add(mesh);
  }
}
