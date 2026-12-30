// A single set of poses and a single relief map serve the whole square. The building already has a reduced casting
// at each site. Keep it as a shadow caster and while loading, then exchange just those triangles near the eye.
import {
  BufferAttribute, BufferGeometry, Matrix3, Matrix4, Mesh, MeshStandardMaterial, Vector3, type RawShaderMaterial, type Texture,
} from "three";
import { loadLandmarkFile } from "#landmark-models";
import type { CityUniforms } from "./person-glb-light.ts";

type Placement = readonly [name: string, ...transform: number[]];
interface Casts { poses: Map<string, BufferGeometry>; normal: Texture }
let library: WeakRef<Casts> | undefined, loading: Promise<Casts | undefined> | undefined;

async function readCasts(): Promise<Casts | undefined> {
  const bytes = await loadLandmarkFile("stone-casts-near");
  if (!bytes) return;
  const [{ GLTFLoader }, { MeshoptDecoder }] = await Promise.all([
    import("three/examples/jsm/loaders/GLTFLoader.js"),
    import("three/examples/jsm/libs/meshopt_decoder.module.js"),
  ]);
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  const { scene } = await loader.parseAsync(Uint8Array.from(bytes).buffer, "");
  const poses = new Map<string, BufferGeometry>();
  let normal: Texture | undefined;
  for (const mesh of scene.children) if (mesh instanceof Mesh && mesh.material instanceof MeshStandardMaterial) {
    poses.set(mesh.name, mesh.geometry);
    normal ??= mesh.material.normalMap ?? undefined;
    mesh.material.dispose();
  }
  if (!normal) return;
  const result = { poses, normal };
  library = new WeakRef(result);
  return result;
}

function casts(): Promise<Casts | undefined> {
  const found = library?.deref();
  if (found) return Promise.resolve(found);
  return loading ??= readCasts().finally(() => { loading = undefined; });
}

// Poses are cut in forward, left, up coordinates. The building's mesh is forward, up, right.
function frame(m: readonly number[]): Matrix4 {
  return new Matrix4().set(m[0]!, m[1]!, m[2]!, m[3]!, m[8]!, m[9]!, m[10]!, m[11]!,
    -m[4]!, -m[5]!, -m[6]!, -m[7]!, 0, 0, 0, 1);
}

export function fittedCarvings(base: BufferGeometry, sites: readonly Placement[], poses: Map<string, BufferGeometry>) {
  const old = base.index!, colours = base.getAttribute("color"), points = base.getAttribute("position");
  const order = new Uint32Array(old.count), start = sites.map(() => -1);
  const samples = sites.map(() => new Float32Array(16)), weights = sites.map(() => new Uint16Array(16));
  const lo = sites.map(() => Infinity), hi = sites.map(() => -Infinity);
  const siteOf = (k: number) => Math.round(colours.getW(k) * 255);
  let stop = 0, last = old.count, total = 0, corners = 0;
  for (let i = 0; i < old.count; i += 3) {
    const cut = siteOf(old.getX(i)) !== 255;
    const at = cut ? last -= 3 : stop;
    for (let j = 0; j < 3; j++) order[at + j] = old.getX(i + j);
    if (!cut) stop += 3;
  }
  for (let k = 0; k < points.count; k++) {
    const id = siteOf(k);
    if (id === 255) continue;
    start[id] = k;
    lo[id] = Math.min(lo[id]!, points.getY(k));
    hi[id] = Math.max(hi[id]!, points.getY(k));
  }
  // Recover the measured sky exposure up each casting. The back of a niche is much darker than a roof.
  const band = (i: number, y: number) => Math.max(0, Math.min(15, Math.floor((y - lo[i]!) * 16 / (hi[i]! - lo[i]!))));
  for (let k = 0; k < points.count; k++) {
    const id = siteOf(k);
    if (id === 255) continue;
    const b = band(id, points.getY(k));
    samples[id]![b]! += colours.getY(k);
    weights[id]![b]!++;
  }
  for (const [name] of sites) {
    const pose = poses.get(name)!;
    total += pose.getAttribute("position").count;
    corners += pose.index!.count;
  }
  const pos = new Float32Array(total * 3), norm = new Float32Array(total * 3), tangent = new Float32Array(total * 4);
  const uv = new Float32Array(total * 2), tint = new Uint8Array(total * 4), index = new Uint32Array(corners);
  const v = new Vector3(), n = new Vector3(), t = new Vector3();
  let first = 0, next = 0;
  for (const [id, [name, ...m]] of sites.entries()) {
    const pose = poses.get(name)!, a = pose.attributes, point = a["position"]!, tex = a["uv"]!, tan = a["tangent"]!;
    const place = frame(m), rotation = new Matrix3().getNormalMatrix(place);
    const src = start[id]!, finish = Math.round(colours.getX(src) * 255), seed = Math.round(colours.getZ(src) * 255);
    for (let i = 0; i < point.count; i++) {
      const k = first + i;
      v.fromBufferAttribute(point, i).applyMatrix4(place).toArray(pos, k * 3);
      n.fromBufferAttribute(a["normal"]!, i).applyNormalMatrix(rotation).toArray(norm, k * 3);
      t.fromBufferAttribute(tan, i).transformDirection(place).toArray(tangent, k * 4);
      tangent[k * 4 + 3] = tan.getW(i);
      uv[k * 2] = tex.getX(i);
      uv[k * 2 + 1] = tex.getY(i);
      const b = band(id, v.y), count = weights[id]![b]!;
      const sky = count ? samples[id]![b]! / count : colours.getY(src);
      tint[k * 4] = finish;
      tint[k * 4 + 1] = Math.round(sky * 255);
      tint[k * 4 + 2] = seed;
      tint[k * 4 + 3] = 254;
    }
    for (let i = 0; i < pose.index!.count; i++) index[next++] = first + pose.index!.getX(i);
    first += point.count;
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(pos, 3));
  geometry.setAttribute("normal", new BufferAttribute(norm, 3));
  geometry.setAttribute("tangent", new BufferAttribute(tangent, 4));
  geometry.setAttribute("uv", new BufferAttribute(uv, 2));
  geometry.setAttribute("color", new BufferAttribute(tint, 4, true));
  geometry.setIndex(new BufferAttribute(index, 1));
  base.setIndex(new BufferAttribute(order, 1));
  return { geometry, stop };
}

export function nearbyCarvings(building: Mesh, city: CityUniforms, materials: RawShaderMaterial[], textures: Texture[], load = casts) {
  const sites = building.userData["casts"] as Placement[] | undefined;
  if (!sites?.length) return;
  let close: Mesh | undefined, stop = 0, pending = false, disposed = false;
  const base = building.geometry;
  base.addEventListener("dispose", () => { disposed = true; });
  const put = async () => {
    const kit = await load();
    if (disposed || !kit) return;
    const fitted = fittedCarvings(base, sites, kit.poses);
    stop = fitted.stop;
    const normal = kit.normal.clone();
    normal.needsUpdate = true;
    textures.push(normal);
    for (const mat of materials) mat.uniforms["castNormal"]!.value = normal;
    close = new Mesh(fitted.geometry, building.material);
    close.visible = false;
    building.add(close);
  };
  return () => {
    const eye = city["viewEye"]?.value as number[] | undefined;
    const m = building.matrixWorld.elements;
    const near = !!eye?.[3] && (eye[0]! - m[12]) ** 2 + (eye[1]! - m[13]) ** 2 + (eye[2]! - m[14]) ** 2 < 38 ** 2;
    if (close) {
      close.visible = near;
      close.material = building.material;
      base.setDrawRange(0, near ? stop : Infinity);
    } else if (near && !pending) {
      pending = true;
      // The packed silhouettes remain in place when the optional close library is unavailable.
      void put().catch(() => undefined);
    }
  };
}
