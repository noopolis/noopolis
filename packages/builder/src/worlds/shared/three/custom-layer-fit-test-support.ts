// Checks how one garment layer of a customizable base hides under another on the posed rig, in plain Node: the base
// parsed with its pictures left out (Node has no image decoder), the person's look applied (person-custom.ts), the
// rig posed from a standing look's bone matrices as the live layer poses it (person-glb-layer.ts), every vertex
// skinned by three.js, then the meshes drawn into a small software depth buffer to count what each camera sees.
import { readFile } from "node:fs/promises";
import { Box3, PerspectiveCamera, Quaternion, Ray, SkinnedMesh, Vector3, type Object3D } from "three";
import { clone } from "three/examples/jsm/utils/SkeletonUtils.js";
import type { CustomLook } from "@noopolis/model";
import { restLegLength, rigTargets, type MeshSkin } from "../layout/index.ts";
import { lookModel } from "./body-look-models.ts";
import { preloadBodyModels } from "./body-models.ts";
import { applyCustomLook } from "./person-custom.ts";
import { glbJson, parsePersonGlb, type PersonCharacter } from "./person-glb.ts";
import { personRig, poseRig } from "./person-glb-rig.ts";
import { peopleMotion } from "./people-motion.ts";

/** A committed customizable base, parsed without its pictures. */
export async function untexturedBase(id: "custom/man" | "custom/woman"): Promise<PersonCharacter> {
  const bytes = new Uint8Array(await readFile(new URL(`characters/${id.replace("/", "-")}.glb`, import.meta.url)));
  const doc = glbJson(bytes) as ReturnType<typeof glbJson> & { materials?: Record<string, unknown>[] };
  for (const key of ["textures", "images", "samplers"]) Reflect.deleteProperty(doc, key);
  for (const m of doc.materials ?? []) {
    const pbr = m["pbrMetallicRoughness"];
    if (pbr && typeof pbr === "object") for (const key of ["baseColorTexture", "metallicRoughnessTexture"]) Reflect.deleteProperty(pbr, key);
    for (const key of ["normalTexture", "occlusionTexture", "emissiveTexture"]) Reflect.deleteProperty(m, key);
  }
  const text = new TextEncoder().encode(JSON.stringify(doc)), padded = new Uint8Array(Math.ceil(text.length / 4) * 4).fill(32);
  padded.set(text);
  const rest = bytes.subarray(20 + new DataView(bytes.buffer, bytes.byteOffset).getUint32(12, true));
  const out = new Uint8Array(20 + padded.length + rest.length), view = new DataView(out.buffer);
  out.set(bytes.subarray(0, 12));
  view.setUint32(8, out.length, true); view.setUint32(12, padded.length, true); view.setUint32(16, 0x4e4f534a, true);
  out.set(padded, 20); out.set(rest, 20 + padded.length);
  return parsePersonGlb(out);
}

/** A standing pose of a person look's skin (its rest and measures, as the live look has them): `step` and `passing`
 * as the walk drives them (0 and 1 stand still), `turn` the head (radians). */
export interface FitPose { skin: Pick<MeshSkin, "rest" | "measures">; step?: number; passing?: number; turn?: number }

/** The standing look's skin of person `id`, from the authored body models (loaded here as the live view loads them). */
export async function standingSkin(id: string): Promise<Pick<MeshSkin, "rest" | "measures">> {
  await preloadBodyModels(["people-mid", "people-near"]);
  const model = lookModel("person", id, "standing", false), skin = model?.close[0]?.skin ?? model?.near[0]?.skin;
  if (!skin) throw new Error("no standing skin for " + id);
  return skin;
}

/** A clone of the base wearing `look`, posed as the live layer poses a standing person. */
export function posedWearer(base: PersonCharacter, look: CustomLook, pose?: FitPose): Object3D {
  const custom = base.info.customization;
  if (!custom) throw new Error("not a customizable base");
  const wearer = clone(base.scene);
  applyCustomLook(wearer, custom, look);
  if (!pose) { wearer.updateMatrixWorld(true); return wearer; }
  const rig = personRig(wearer), rest = pose.skin.rest;
  const motion = peopleMotion(pose.skin, pose.step ?? 0, pose.passing ?? 1, [], {});
  poseRig(rig, rigTargets(rest, motion), rig.legLength / restLegLength(rest));
  if (pose.turn) {
    const half = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), pose.turn / 2);
    rig.bones.get("neck01")?.quaternion.premultiply(half);
    rig.bones.get("head")?.quaternion.premultiply(half);
  }
  wearer.updateMatrixWorld(true);
  return wearer;
}

const skinned = (scene: Object3D, name: string): SkinnedMesh => {
  const found = scene.getObjectByName(name);
  if (!(found instanceof SkinnedMesh)) throw new Error("no skinned mesh " + name);
  return found;
};

/** Every vertex of a skinned mesh where it draws now, in the scene's frame. */
export function drawnPositions(mesh: SkinnedMesh): Float32Array {
  const count = mesh.geometry.getAttribute("position").count, out = new Float32Array(count * 3), v = new Vector3();
  for (let i = 0; i < count; i++) {
    mesh.getVertexPosition(i, v).applyMatrix4(mesh.matrixWorld);
    v.toArray(out, i * 3);
  }
  return out;
}

/** Faces of `inner` on the arm (upper arm weight `share` or more) that `outer` covers at rest: the line out along
 * the face's normal meets `outer` within `reach`. Read from the base itself, unposed. */
export function coveredArmFaces(base: Object3D, inner: string, outer: string, share = .1, reach = .07): Set<number> {
  const im = skinned(base, inner), om = skinned(base, outer), names = im.skeleton.bones.map((b) => b.name);
  const arm = new Set(["upperarmL", "upperarmR"].map((n) => names.indexOf(n)));
  const ip = im.geometry.getAttribute("position"), ii = im.geometry.getIndex(), op = om.geometry.getAttribute("position"), oi = om.geometry.getIndex();
  const si = im.geometry.getAttribute("skinIndex"), sw = im.geometry.getAttribute("skinWeight");
  if (!ii || !oi) throw new Error("indexed garments expected");
  const armWeight = (v: number): number => {
    let w = 0;
    for (let k = 0; k < 4; k++) if (arm.has(si.getComponent(v, k))) w += sw.getComponent(v, k);
    return w;
  };
  const tri = (pos: typeof ip, idx: typeof ii, t: number): [Vector3, Vector3, Vector3] =>
    [0, 1, 2].map((k) => new Vector3().fromBufferAttribute(pos, idx.getX(t * 3 + k))) as [Vector3, Vector3, Vector3];
  const outerTris = Array.from({ length: oi.count / 3 }, (_, t) => tri(op, oi, t));
  const boxes = outerTris.map(([a, b, c]) => new Box3().setFromPoints([a, b, c]).expandByScalar(1e-4));
  const out = new Set<number>(), ray = new Ray(), hit = new Vector3(), reachBox = new Box3();
  for (let f = 0; f < ii.count / 3; f++) {
    const corners = [0, 1, 2].map((k) => ii.getX(f * 3 + k));
    if (corners.reduce((sum, v) => sum + armWeight(v), 0) / 3 < share) continue;
    const [a, b, c] = tri(ip, ii, f);
    ray.origin.copy(a).add(b).add(c).divideScalar(3);
    ray.direction.copy(b).sub(a).cross(c.clone().sub(a)).normalize();
    reachBox.makeEmpty().expandByPoint(ray.origin).expandByPoint(ray.origin.clone().addScaledVector(ray.direction, reach));
    for (let t = 0; t < outerTris.length; t++) {
      if (!boxes[t]!.intersectsBox(reachBox)) continue;
      const [x, y, z] = outerTris[t]!;
      if (ray.intersectTriangle(x, y, z, false, hit) && hit.distanceTo(ray.origin) < reach) { out.add(f); break; }
    }
  }
  return out;
}

/** The cameras of the fit checks: `yaws` around the body at 2.4 m, at shoulder height, looking 0.15 m below it. */
export function fitCameras(scene: Object3D, yaws: readonly number[]): PerspectiveCamera[] {
  const shoulder = scene.getObjectByName("upperarmL")?.getWorldPosition(new Vector3()).y ?? 1.4;
  return yaws.map((yaw) => {
    const camera = new PerspectiveCamera(24, 1, .05, 20);
    camera.position.set(Math.sin(yaw) * 2.4, shoulder, Math.cos(yaw) * 2.4);
    camera.lookAt(0, shoulder - .15, 0);
    camera.updateMatrixWorld(true);
    return camera;
  });
}

/** How many pixels of each face of `part` a camera sees, drawing the named meshes as posed into a `size` square depth
 * buffer (a software rasterizer, so it runs in plain Node). */
export function seenFaces(scene: Object3D, meshes: readonly string[], part: string, camera: PerspectiveCamera, size = 600): Map<number, number> {
  const depth = new Float32Array(size * size).fill(Infinity), owner = new Int32Array(size * size).fill(-1);
  const view = camera.projectionMatrix.clone().multiply(camera.matrixWorldInverse), v = new Vector3();
  meshes.forEach((name, m) => {
    const mesh = skinned(scene, name), p = drawnPositions(mesh), index = mesh.geometry.getIndex();
    if (!index) throw new Error("indexed garments expected");
    const sx = new Float32Array(p.length / 3), sy = new Float32Array(p.length / 3), sz = new Float32Array(p.length / 3);
    for (let i = 0; i < sx.length; i++) {
      v.fromArray(p, i * 3).applyMatrix4(view);
      sx[i] = (v.x * .5 + .5) * size; sy[i] = (.5 - v.y * .5) * size; sz[i] = v.z;
    }
    for (let t = 0; t < index.count / 3; t++) {
      const a = index.getX(t * 3), b = index.getX(t * 3 + 1), c = index.getX(t * 3 + 2);
      const area = (sx[b]! - sx[a]!) * (sy[c]! - sy[a]!) - (sx[c]! - sx[a]!) * (sy[b]! - sy[a]!);
      if (Math.abs(area) < 1e-9) continue;
      const x0 = Math.max(0, Math.floor(Math.min(sx[a]!, sx[b]!, sx[c]!))), x1 = Math.min(size - 1, Math.ceil(Math.max(sx[a]!, sx[b]!, sx[c]!)));
      const y0 = Math.max(0, Math.floor(Math.min(sy[a]!, sy[b]!, sy[c]!))), y1 = Math.min(size - 1, Math.ceil(Math.max(sy[a]!, sy[b]!, sy[c]!)));
      for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
        const px = x + .5, py = y + .5;
        const wa = ((sx[b]! - px) * (sy[c]! - py) - (sx[c]! - px) * (sy[b]! - py)) / area;
        const wb = ((sx[c]! - px) * (sy[a]! - py) - (sx[a]! - px) * (sy[c]! - py)) / area;
        const wc = 1 - wa - wb;
        if (wa < 0 || wb < 0 || wc < 0) continue;
        const z = wa * sz[a]! + wb * sz[b]! + wc * sz[c]!, at = y * size + x;
        if (z < depth[at]!) { depth[at] = z; owner[at] = name === part ? t : -2 - m; }
      }
    }
  });
  const seen = new Map<number, number>();
  for (const t of owner) if (t >= 0) seen.set(t, (seen.get(t) ?? 0) + 1);
  return seen;
}
