// A single set of poses and a single relief map serve the whole square. The building already has a reduced casting
// at each site. Keep it as a shadow caster and while loading, then exchange just those triangles near the eye.
import {
  Box3, BufferAttribute, BufferGeometry, DataUtils, Float16BufferAttribute, Matrix3, Matrix4, Mesh,
  MeshStandardMaterial, RawShaderMaterial, Vector3, type Texture,
} from "three";
import { loadLandmarkFile } from "#landmark-models";
import type { CityUniforms } from "./person-glb-light.ts";
import { sharedIonicCapital, type CapitalPlace, type SharedCapitals } from "./landmark-ionic.ts";
import { castFade, gableFade, portraitMaps, portraitSeed, readPortraits, type Portrait, type PortraitGroup } from "./landmark-portraits.ts";
import { phoneTier } from "./quality.ts";

type Placement = readonly [name: string, ...transform: number[]];
interface Casts { poses: Map<string, BufferGeometry>; normal: Texture; portraits?: Map<string, Portrait> }

const EVICT_METRES = 80;
const isGable = (name: string): boolean => name === "gable" || name === "french-gable" || name === "german-gable";
// A visitor beside a gable is up to 12 m farther from its middle than from its end.
const loadMetres = (name: string): number => isGable(name) ? gableFade[1] + 12 : 32;
let shared: (Casts & { phone: boolean }) | undefined, sharedUses = 0;
let loading: Promise<(Casts & { phone: boolean }) | undefined> | undefined;

async function readCasts(phone: boolean): Promise<(Casts & { phone: boolean }) | undefined> {
  const bytes = await loadLandmarkFile(phone ? "stone-casts-phone" : "stone-casts-near");
  if (!bytes) return;
  const [{ GLTFLoader }, { MeshoptDecoder }] = await Promise.all([
    import("three/examples/jsm/loaders/GLTFLoader.js"),
    import("three/examples/jsm/libs/meshopt_decoder.module.js"),
  ]);
  await MeshoptDecoder.ready;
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
  return (shared = { poses, normal, phone });
}

function sharedCasts(): Promise<(Casts & { phone: boolean }) | undefined> {
  const phone = phoneTier();
  if (shared && shared.phone === phone) return Promise.resolve(shared);
  return loading ??= readCasts(phone).finally(() => { loading = undefined; });
}

function portraitGroup(name: string): PortraitGroup | undefined {
  if (name === "Stone_konzerthaus") return "hall";
  if (name === "Stone_franzoesischer-dom") return "french";
  if (name === "Stone_deutscher-dom") return "german";
  return undefined;
}

async function casts(group: PortraitGroup | undefined): Promise<Casts | undefined> {
  const [kit, portraits] = await Promise.all([sharedCasts(), group ? readPortraits(phoneTier(), group) : undefined]);
  return kit && portraits ? { ...kit, portraits } : kit;
}

// Poses are cut in forward, left, up coordinates. The building's mesh is forward, up, right.
function frame(m: readonly number[]): Matrix4 {
  return new Matrix4().set(m[0]!, m[1]!, m[2]!, m[3]!, m[8]!, m[9]!, m[10]!, m[11]!,
    -m[4]!, -m[5]!, -m[6]!, -m[7]!, 0, 0, 0, 1);
}

const packInt8 = (v: number): number => Math.max(-127, Math.min(127, Math.round(v * 127)));
const packUint16 = (v: number): number => Math.max(0, Math.min(65535, Math.round(v * 65535)));

export function fittedCarvings(base: BufferGeometry, sites: readonly Placement[], poses: Map<string, BufferGeometry>, portraits?: Map<string, Portrait>) {
  const old = base.index!, colours = base.getAttribute("color"), points = base.getAttribute("position");
  const castIds = (base.userData["castIds"] as Uint8Array | undefined)
    ?? (base.userData["castIds"] = Uint8Array.from({ length: points.count }, (_, k) => Math.round(colours.getW(k) * 255)));
  const order = new Uint32Array(old.count), start = sites.map(() => -1);
  const samples = sites.map(() => new Float32Array(16)), weights = sites.map(() => new Uint16Array(16));
  const lo = sites.map(() => Infinity), hi = sites.map(() => -Infinity);
  const siteOf = (k: number) => castIds[k]!;
  const hasIonic = sites.some(([name]) => name === "ionic");
  const parts = sites.map(([name]) => ({
    ionic: name === "ionic", fade: isGable(name) ? gableFade : castFade, bounds: new Box3(), coarse: [] as number[], ranges: [] as [number, number][],
    state: -1, level: -1, capital: undefined as CapitalPlace | undefined,
  }));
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
  const skyOf = (id: number, y: number) => {
    const b = band(id, y), count = weights[id]![b]!;
    return count ? samples[id]![b]! / count : colours.getY(start[id]!);
  };
  for (let k = 0; k < points.count; k++) {
    const id = siteOf(k);
    if (id === 255) continue;
    const b = band(id, points.getY(k));
    samples[id]![b]! += colours.getY(k);
    weights[id]![b]!++;
    // The index ranges switch capitals at 6 m. Neither mesh participates in the statue fade at 26 to 30 m.
    if (parts[id]!.ionic) colours.setW(k, 1);
  }
  if (hasIonic) colours.needsUpdate = true;

  let capitals: SharedCapitals | undefined, ionicBounds: Box3 | undefined;
  if (hasIonic) {
    const firstId = sites.findIndex(([name]) => name === "ionic"), [, ...m0] = sites[firstId]!;
    const orient = frame([m0[0]!, m0[1]!, m0[2]!, 0, m0[4]!, m0[5]!, m0[6]!, 0, m0[8]!, m0[9]!, m0[10]!, 0]);
    const built = sharedIonicCapital(orient, Math.round(colours.getX(start[firstId]!) * 255), (y) => skyOf(firstId, y), m0[11]!);
    ionicBounds = built.bounds;
    capitals = { geometry: built.geometry, places: [] };
  }

  const groups = sites.map(([name, ...m], id) => {
    if (name === "ionic" && capitals && ionicBounds) {
      const offset: readonly [number, number, number] = [m[3]!, m[11]!, -m[7]!];
      const seed = Math.round(colours.getZ(start[id]!) * 255) % portraitSeed;
      const place: CapitalPlace = { offset, seed, visible: false };
      capitals.places.push(place);
      parts[id]!.capital = place;
      parts[id]!.bounds.copy(ionicBounds).translate(new Vector3(offset[0], offset[1], offset[2]));
      return { levels: [] as BufferGeometry[], place: frame(m), slot: undefined as number | undefined };
    }
    const replacement = portraits?.get(name);
    const sharedPose = poses.get(name);
    const levels = replacement?.levels ?? (sharedPose ? [sharedPose] : []);
    for (const pose of levels) {
      total += pose.getAttribute("position").count;
      corners += pose.index!.count;
    }
    return { levels, place: frame(m), slot: replacement?.slot, gable: isGable(name) };
  });
  const pos = new Float32Array(total * 3), norm = new Int8Array(total * 3), tangent = new Uint16Array(total * 4);
  const uv = new Uint16Array(total * 2), tint = new Uint8Array(total * 4), index = new Uint32Array(corners);
  const v = new Vector3(), n = new Vector3(), t = new Vector3();
  let first = 0, next = 0;
  for (const [id, { levels, place, slot, gable }] of groups.entries()) {
    const part = parts[id]!;
    if (part.ionic) continue;
    const rotation = new Matrix3().getNormalMatrix(place);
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
        n.fromBufferAttribute(a["normal"]!, i).applyNormalMatrix(rotation).normalize();
        norm[k * 3] = packInt8(n.x); norm[k * 3 + 1] = packInt8(n.y); norm[k * 3 + 2] = packInt8(n.z);
        if (tan && tex) {
          t.fromBufferAttribute(tan, i).transformDirection(place);
          tangent[k * 4] = DataUtils.toHalfFloat(t.x);
          tangent[k * 4 + 1] = DataUtils.toHalfFloat(t.y);
          tangent[k * 4 + 2] = DataUtils.toHalfFloat(t.z);
          tangent[k * 4 + 3] = DataUtils.toHalfFloat(tan.getW(i) * (1 + (light?.getX(i) ?? 1)));
          uv[k * 2] = packUint16(tex.getX(i));
          uv[k * 2 + 1] = packUint16(tex.getY(i));
        }
        tint[k * 4] = finish;
        tint[k * 4 + 1] = Math.round((gable ? (light ? light.getX(i) : 1) : skyOf(id, v.y) * (!tan && light ? light.getX(i) : 1)) * 255);
        tint[k * 4 + 2] = seed;
        tint[k * 4 + 3] = 254;
      }
      for (let i = 0; i < pose.index!.count; i++) index[next++] = first + pose.index!.getX(i);
      part.ranges.push([begin, next]);
      // Keep every level on the same ledge, even when packing rounds the feet differently.
      const lift = lo[id]! - bounds.min.y;
      for (let k = first; k < first + point.count; k++) pos[k * 3 + 1]! += lift;
      bounds.min.y += lift;
      bounds.max.y += lift;
      part.bounds.union(bounds);
      first += point.count;
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(pos, 3));
  geometry.setAttribute("normal", new BufferAttribute(norm, 3, true));
  geometry.setAttribute("tangent", new Float16BufferAttribute(tangent, 4));
  geometry.setAttribute("uv", new BufferAttribute(uv, 2, true));
  geometry.setAttribute("color", new BufferAttribute(tint, 4, true));
  const detail = new BufferAttribute(index.slice(), 1);
  geometry.setIndex(detail);
  let at = stop;
  for (const part of parts) {
    order.set(part.coarse, at);
    at += part.coarse.length;
  }
  old.set(order);
  old.clearUpdateRanges();
  old.addUpdateRange(0, stop);
  old.needsUpdate = true;

  // Only rewrite the two visible index ranges when an edge of the fade passes a figure.
  // Both surfaces draw in the overlap. The shader chooses complementary samples.
  const centre = new Vector3();
  function select(eye: Vector3 | undefined) {
    let changed = false;
    for (const part of parts) {
      const box = part.bounds;
      if (!part.ranges.length && !part.capital) continue;
      const gap = eye ? box.distanceToPoint(eye) : Infinity;
      const state = part.ionic ? (gap < 6 ? 2 : 0) : gap >= part.fade[1] ? 0 :
        box.getCenter(centre).distanceTo(eye!) + centre.distanceTo(box.max) < part.fade[0] ? 2 : 1;
      const distance = state && part.ranges.length > 1 ? gap : 0;
      const level = distance < 10 ? 0 : distance < 25 ? 1 : 2;
      if (part.state !== state || part.level !== level) changed = true;
      part.level = level;
      part.state = state;
      if (part.capital) part.capital.visible = state > 0;
    }
    if (!changed) return;
    let far = stop, near = 0, active = false;
    for (const { state, coarse, ranges, level, capital } of parts) {
      if (state < 2) {
        old.set(coarse, far);
        far += coarse.length;
      }
      if (state && capital) active = true;
      if (state && ranges.length) {
        const [firstIdx, endIdx] = ranges[level]!;
        detail.set(index.subarray(firstIdx, endIdx), near);
        near += endIdx - firstIdx;
        active = true;
      }
    }
    base.setDrawRange(0, active ? far : Infinity);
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
  return { geometry, stop, select, capitals };
}

function shiftMaterial(base: RawShaderMaterial, shift: readonly number[]): RawShaderMaterial {
  return new RawShaderMaterial({
    name: base.name, vertexShader: base.vertexShader, fragmentShader: base.fragmentShader, glslVersion: base.glslVersion,
    defines: base.defines, uniforms: { ...base.uniforms, castShift: { value: shift } }, side: base.side, blending: base.blending,
  });
}

function removeTexture(textures: Texture[], tex: Texture) {
  const at = textures.indexOf(tex);
  if (at >= 0) textures.splice(at, 1);
}

export function nearbyCarvings(building: Mesh, city: CityUniforms, materials: RawShaderMaterial[], textures: Texture[], load = casts) {
  const sites = building.userData["casts"] as Placement[] | undefined;
  if (!sites?.length) return;
  let close: Mesh | undefined, select: ReturnType<typeof fittedCarvings>["select"] | undefined;
  let capitals: SharedCapitals | undefined;
  let capitalMeshes: { mesh: Mesh; place: CapitalPlace; mats: RawShaderMaterial[] }[] = [];
  let ownedTextures: Texture[] = [], castTex: Texture | undefined, holdsShared = false;
  let pending = false, disposed = false, epoch = 0;
  const useShared = load === casts;
  const inverse = new Matrix4(), local = new Vector3();
  const centres = sites.map(([, ...m]) => new Vector3(0, 0, .5).applyMatrix4(frame(m)));
  const base = building.geometry;

  const release = () => {
    epoch++; pending = false;
    select?.(undefined); select = undefined;
    if (close) { building.remove(close); close.geometry.dispose(); close = undefined; }
    for (const { mesh, mats } of capitalMeshes) { building.remove(mesh); for (const mat of mats) mat.dispose(); }
    capitalMeshes = [];
    capitals?.geometry.dispose(); capitals = undefined;
    for (const tex of ownedTextures) { removeTexture(textures, tex); tex.dispose(); }
    ownedTextures = [];
    if (castTex) {
      removeTexture(textures, castTex);
      if (holdsShared) {
        holdsShared = false;
        if ((sharedUses = Math.max(0, sharedUses - 1)) === 0 && shared) {
          shared.normal.dispose();
          for (const g of shared.poses.values()) g.dispose();
          shared = undefined;
        }
      } else castTex.dispose();
      castTex = undefined;
    }
    for (const mat of materials) {
      if (mat.uniforms["castNormal"]) mat.uniforms["castNormal"].value = null;
      for (const key of portraitMaps) if (mat.uniforms[key]) mat.uniforms[key].value = null;
    }
  };

  base.addEventListener("dispose", () => {
    disposed = true;
    release();
  });

  const put = async () => {
    const ticket = ++epoch;
    const kit = await load(portraitGroup(building.name));
    if (!kit) { pending = false; return; }
    if (disposed || ticket !== epoch) {
      if (useShared) {
        for (const p of kit.portraits?.values() ?? []) p.normal?.dispose();
        if (sharedUses === 0 && shared && kit.normal === shared.normal) {
          shared.normal.dispose();
          for (const g of shared.poses.values()) g.dispose();
          shared = undefined;
        }
      }
      return;
    }
    const fitted = fittedCarvings(base, sites, kit.poses, kit.portraits);
    const used = new Set(sites.map(([name]) => name));
    for (const [name, { normal, slot }] of kit.portraits ?? []) {
      if (!normal || !used.has(name)) continue;
      ownedTextures.push(normal);
      textures.push(normal);
      for (const mat of materials) mat.uniforms[portraitMaps[slot]!] = { value: normal };
    }
    select = fitted.select;
    castTex = kit.normal;
    if (useShared) {
      holdsShared = true;
      sharedUses++;
    }
    if (!textures.includes(castTex)) textures.push(castTex);
    for (const mat of materials) {
      if (mat.uniforms["castNormal"]) mat.uniforms["castNormal"].value = castTex;
      if (mat.uniforms["castEye"]) mat.uniforms["castEye"].value = local;
    }
    close = new Mesh(fitted.geometry, building.material);
    close.visible = false;
    close.frustumCulled = false;
    building.add(close);
    if (fitted.capitals) {
      capitals = fitted.capitals;
      capitalMeshes = capitals.places.map((place) => {
        const shift = [...place.offset, place.seed];
        const mats = materials.map((mat) => shiftMaterial(mat, shift));
        const mesh = new Mesh(capitals!.geometry, mats[0]);
        mesh.visible = false;
        mesh.frustumCulled = false;
        building.add(mesh);
        return { mesh, place, mats };
      });
    }
  };

  const sync = () => {
    const eye = city["viewEye"]?.value as number[] | undefined;
    if (eye?.[3]) local.fromArray(eye).applyMatrix4(inverse.copy(building.matrixWorld).invert());
    else local.set(0, -1000, 0);
    const near = !!eye?.[3] && centres.some((point, i) => point.distanceToSquared(local) < loadMetres(sites[i]![0]) ** 2);
    const far = !eye?.[3] || centres.every((point) => point.distanceToSquared(local) > EVICT_METRES ** 2);
    if (close && select) {
      if (far) { release(); return; }
      select(near ? local : undefined);
      close.visible = near && close.geometry.drawRange.count > 0;
      close.material = building.material;
      const matIdx = Math.max(0, materials.indexOf(building.material as RawShaderMaterial));
      for (const item of capitalMeshes) {
        item.mesh.visible = near && item.place.visible;
        item.mesh.material = item.mats[matIdx] ?? item.mats[0]!;
      }
    } else if (near && !pending) {
      pending = true;
      // The packed silhouettes remain in place when the optional close library is unavailable.
      void put().catch(() => { pending = false; });
    }
  };
  return Object.assign(sync, { release });
}
