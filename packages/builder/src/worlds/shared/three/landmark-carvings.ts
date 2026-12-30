// A single set of poses and a single relief map serve the whole square. The building already has a reduced casting
// at each site. Keep it as a shadow caster and while loading, then exchange just those triangles near the eye.
import {
  Box3, BufferAttribute, BufferGeometry, Matrix3, Matrix4, Mesh, MeshStandardMaterial, Vector3, type RawShaderMaterial, type Texture,
} from "three";
import { loadLandmarkFile } from "#landmark-models";
import type { CityUniforms } from "./person-glb-light.ts";
import { ionicCarving } from "./landmark-ionic.ts";
import { portraitMaps, portraitSeed, readPortraits, type Portrait } from "./landmark-portraits.ts";
import { phoneTier } from "./quality.ts";

type Placement = readonly [name: string, ...transform: number[]];
interface Casts { poses: Map<string, BufferGeometry>; normal: Texture; portraits?: Map<string, Portrait> }
let library: WeakRef<Casts> | undefined, loading: Promise<Casts | undefined> | undefined;

async function readCasts(): Promise<Casts | undefined> {
  const phone = phoneTier();
  const bytes = await loadLandmarkFile(phone ? "stone-casts-phone" : "stone-casts-near");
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

function sharedCasts(): Promise<Casts | undefined> {
  const found = library?.deref();
  if (found) return Promise.resolve(found);
  return loading ??= readCasts().finally(() => { loading = undefined; });
}

async function casts(hall: boolean): Promise<Casts | undefined> {
  const [kit, portraits] = await Promise.all([sharedCasts(), hall ? readPortraits() : undefined]);
  return kit && portraits ? { ...kit, portraits } : kit;
}

// Poses are cut in forward, left, up coordinates. The building's mesh is forward, up, right.
function frame(m: readonly number[]): Matrix4 {
  return new Matrix4().set(m[0]!, m[1]!, m[2]!, m[3]!, m[8]!, m[9]!, m[10]!, m[11]!,
    -m[4]!, -m[5]!, -m[6]!, -m[7]!, 0, 0, 0, 1);
}

export function fittedCarvings(base: BufferGeometry, sites: readonly Placement[], poses: Map<string, BufferGeometry>, portraits?: Map<string, Portrait>) {
  const old = base.index!, colours = base.getAttribute("color"), points = base.getAttribute("position");
  const order = new Uint32Array(old.count), start = sites.map(() => -1);
  const samples = sites.map(() => new Float32Array(16)), weights = sites.map(() => new Uint16Array(16));
  const lo = sites.map(() => Infinity), hi = sites.map(() => -Infinity);
  const siteOf = (k: number) => Math.round(colours.getW(k) * 255);
  const capital = sites.some(([name]) => name === "ionic") ? ionicCarving() : undefined;
  const parts = sites.map(([name]) => ({ ionic: name === "ionic", bounds: new Box3(), coarse: [] as number[], ranges: [] as [number, number][], state: -1, level: -1 }));
  let stop = 0, total = 0, corners = 0;
  for (let i = 0; i < old.count; i += 3) {
    const id = siteOf(old.getX(i));
    if (id === 255) {
      for (let j = 0; j < 3; j++) order[stop++] = old.getX(i + j);
    } else {
      parts[id]!.coarse.push(old.getX(i), old.getX(i + 1), old.getX(i + 2));
    }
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
    // The index ranges switch capitals at 6 m. Neither mesh participates in the statue fade at 26 to 30 m.
    if (parts[id]!.ionic) colours.setW(k, 1);
  }
  if (capital) colours.needsUpdate = true;
  const groups = sites.map(([name, ...m]) => {
    const replacement = portraits?.get(name);
    const shared = name === "ionic" ? capital : poses.get(name);
    const levels = replacement?.levels ?? (shared ? [shared] : []);
    for (const pose of levels) {
      total += pose.getAttribute("position").count;
      corners += pose.index!.count;
    }
    return { levels, place: frame(m), slot: replacement?.slot };
  });
  const pos = new Float32Array(total * 3), norm = new Float32Array(total * 3), tangent = new Float32Array(total * 4);
  const uv = new Float32Array(total * 2), tint = new Uint8Array(total * 4), index = new Uint32Array(corners);
  const v = new Vector3(), n = new Vector3(), t = new Vector3();
  let first = 0, next = 0;
  for (const [id, { levels, place, slot }] of groups.entries()) {
    const part = parts[id]!, rotation = new Matrix3().getNormalMatrix(place);
    const src = start[id]!, finish = Math.round(colours.getX(src) * 255);
    // A missing file keeps the shadow silhouette opaque at every distance.
    if (!levels.length) {
      for (const k of part.coarse) colours.setW(k, 1);
      colours.needsUpdate = true;
      continue;
    }
    const seed = slot === undefined ? Math.round(colours.getZ(src) * 255) % portraitSeed : portraitSeed + slot;
    for (const pose of levels) {
      const a = pose.attributes, point = a["position"]!, tex = a["uv"], tan = a["tangent"];
      const light = a["color"], bounds = new Box3(), begin = next;
      for (let i = 0; i < point.count; i++) {
        const k = first + i;
        v.fromBufferAttribute(point, i).applyMatrix4(place).toArray(pos, k * 3);
        bounds.expandByPoint(v);
        n.fromBufferAttribute(a["normal"]!, i).applyNormalMatrix(rotation).toArray(norm, k * 3);
        if (tan && tex) {
          t.fromBufferAttribute(tan, i).transformDirection(place).toArray(tangent, k * 4);
          tangent[k * 4 + 3] = tan.getW(i) * (1 + (light?.getX(i) ?? 1));
          uv[k * 2] = tex.getX(i);
          uv[k * 2 + 1] = tex.getY(i);
        }
        const b = band(id, v.y), count = weights[id]![b]!;
        const sky = count ? samples[id]![b]! / count : colours.getY(src);
        tint[k * 4] = finish;
        tint[k * 4 + 1] = Math.round(sky * 255);
        tint[k * 4 + 2] = seed;
        tint[k * 4 + 3] = part.ionic ? 255 : 254;
      }
      for (let i = 0; i < pose.index!.count; i++) index[next++] = first + pose.index!.getX(i);
      part.ranges.push([begin, next]);
      // Keep every level on the same ledge, even when packing rounds the feet differently.
      const lift = part.ionic ? 0 : lo[id]! - bounds.min.y;
      for (let k = first; k < first + point.count; k++) pos[k * 3 + 1]! += lift;
      bounds.min.y += lift;
      bounds.max.y += lift;
      part.bounds.union(bounds);
      first += point.count;
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(pos, 3));
  geometry.setAttribute("normal", new BufferAttribute(norm, 3));
  geometry.setAttribute("tangent", new BufferAttribute(tangent, 4));
  geometry.setAttribute("uv", new BufferAttribute(uv, 2));
  geometry.setAttribute("color", new BufferAttribute(tint, 4, true));
  const detail = new BufferAttribute(index.slice(), 1);
  geometry.setIndex(detail);
  let at = stop;
  for (const part of parts) {
    order.set(part.coarse, at);
    at += part.coarse.length;
  }
  old.set(order);
  old.addUpdateRange(0, stop);
  old.needsUpdate = true;

  // Only rewrite the two visible index ranges when an edge of the fade passes a figure.
  // Both surfaces draw in the overlap. The shader chooses complementary samples.
  const centre = new Vector3();
  function select(eye: Vector3 | undefined) {
    let changed = false;
    for (const part of parts) {
      const box = part.bounds;
      if (!part.ranges.length) continue;
      const gap = eye ? box.distanceToPoint(eye) : Infinity;
      const state = part.ionic ? (gap < 6 ? 2 : 0) : gap >= 30 ? 0 :
        box.getCenter(centre).distanceTo(eye!) + centre.distanceTo(box.max) < 26 ? 2 : 1;
      const distance = state && part.ranges.length > 1 ? gap : 0;
      const level = distance < 10 ? 0 : distance < 25 ? 1 : 2;
      if (part.state !== state || part.level !== level) changed = true;
      part.level = level;
      part.state = state;
    }
    if (!changed) return;
    let far = stop, near = 0;
    for (const { state, coarse, ranges, level } of parts) {
      if (state < 2) {
        old.set(coarse, far);
        far += coarse.length;
      }
      if (state && ranges.length) {
        const [first, end] = ranges[level]!;
        detail.set(index.subarray(first, end), near);
        near += end - first;
      }
    }
    base.setDrawRange(0, near ? far : Infinity);
    geometry.setDrawRange(0, near);
    if (far > stop) {
      old.addUpdateRange(stop, far - stop);
      old.needsUpdate = true;
    }
    if (near) {
      detail.addUpdateRange(0, near);
      detail.needsUpdate = true;
    }
  }
  return { geometry, stop, select };
}

export function nearbyCarvings(building: Mesh, city: CityUniforms, materials: RawShaderMaterial[], textures: Texture[], load = casts) {
  const sites = building.userData["casts"] as Placement[] | undefined;
  if (!sites?.length) return;
  let close: Mesh | undefined, select: ReturnType<typeof fittedCarvings>["select"] | undefined;
  let pending = false, disposed = false;
  const inverse = new Matrix4(), local = new Vector3();
  const centres = sites.map(([, ...m]) => new Vector3(0, 0, .5).applyMatrix4(frame(m)));
  const base = building.geometry;
  base.addEventListener("dispose", () => { disposed = true; });
  const put = async () => {
    const kit = await load(building.name === "Stone_konzerthaus");
    if (disposed || !kit) return;
    const fitted = fittedCarvings(base, sites, kit.poses, kit.portraits);
    for (const { normal, slot } of kit.portraits?.values() ?? []) {
      textures.push(normal);
      for (const mat of materials) mat.uniforms[portraitMaps[slot]!] = { value: normal };
    }
    select = fitted.select;
    const normal = kit.normal.clone();
    normal.needsUpdate = true;
    textures.push(normal);
    for (const mat of materials) {
      mat.uniforms["castNormal"]!.value = normal;
      if (mat.uniforms["castEye"]) mat.uniforms["castEye"].value = local;
    }
    close = new Mesh(fitted.geometry, building.material);
    close.visible = false;
    building.add(close);
  };
  return () => {
    const eye = city["viewEye"]?.value as number[] | undefined;
    if (eye?.[3]) local.fromArray(eye).applyMatrix4(inverse.copy(building.matrixWorld).invert());
    else local.set(0, -1000, 0);
    const near = !!eye?.[3] && centres.some((point) => point.distanceToSquared(local) < 32 ** 2);
    if (close && select) {
      select(near ? local : undefined);
      close.visible = near && close.geometry.drawRange.count > 0;
      close.material = building.material;
    } else if (near && !pending) {
      pending = true;
      // The packed silhouettes remain in place when the optional close library is unavailable.
      void put().catch(() => undefined);
    }
  };
}
