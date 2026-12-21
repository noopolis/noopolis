// Checks how one garment layer of a customizable base hides under another on the posed rig, in plain Node: the base
// parsed with its pictures left out (Node has no image decoder), the person's look applied (person-custom.ts), the
// rig posed from a standing look's bone matrices as the live layer poses it (person-glb-layer.ts), every vertex
// skinned by three.js, then the meshes drawn into a small software depth buffer to count what each camera sees.
import { readFile } from "node:fs/promises";
import { Box3, BufferAttribute, PerspectiveCamera, Quaternion, Ray, SkinnedMesh, Vector3, type Object3D } from "three";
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
export function untexturedBase(id: "custom/man" | "custom/woman"): Promise<PersonCharacter> {
  return untexturedCharacter(`${id.replace("/", "-")}.glb`);
}

/** A committed character file (`characters/<file>`), parsed without its pictures. */
export async function untexturedCharacter(file: string): Promise<PersonCharacter> {
  return parsePersonGlb(await untexturedBytes(file));
}

/** A committed character file's bytes with its pictures left out, as a character source would hand them over. */
export async function untexturedBytes(file: string): Promise<Uint8Array> {
  const bytes = new Uint8Array(await readFile(new URL(`characters/${file}`, import.meta.url)));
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
  return out;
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
 * the face's normal meets `outer` within `reach`. Read from the base itself, unposed, as drawn (so a part bound in
 * another pose is read where it draws at rest). */
export function coveredArmFaces(base: Object3D, inner: string, outer: string, share = .1, reach = .07): Set<number> {
  base.updateMatrixWorld(true);
  const im = skinned(base, inner), om = skinned(base, outer), names = im.skeleton.bones.map((b) => b.name);
  const arm = new Set(["upperarmL", "upperarmR"].map((n) => names.indexOf(n)));
  const drawn = (mesh: SkinnedMesh) => new BufferAttribute(drawnPositions(mesh), 3);
  const ip = drawn(im), ii = im.geometry.getIndex(), op = drawn(om), oi = om.geometry.getIndex();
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
 * buffer (a software rasterizer, so it runs in plain Node). With `side` "back", only the pixels where the camera sees
 * the face's inner side: a garment fold turned over. */
export function seenFaces(scene: Object3D, meshes: readonly string[], part: string, camera: PerspectiveCamera, size = 600,
  side: "any" | "back" = "any"): Map<number, number> {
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
        if (z < depth[at]!) { depth[at] = z; owner[at] = name === part && (side === "any" || area > 0) ? t : -2 - m; }
      }
    }
  });
  const seen = new Map<number, number>();
  for (const t of owner) if (t >= 0) seen.set(t, (seen.get(t) ?? 0) + 1);
  return seen;
}

const welded = (mesh: SkinnedMesh): { faces: number[][] } => {
  const p = mesh.geometry.getAttribute("position"), index = mesh.geometry.getIndex(), ids = new Map<string, number>(), rep: number[] = [];
  if (!index) throw new Error("indexed garments expected");
  for (let v = 0; v < p.count; v++) {
    const key = [p.getX(v), p.getY(v), p.getZ(v)].map((x) => Math.round(x * 1e5)).join(",");
    if (!ids.has(key)) ids.set(key, v);
    rep.push(ids.get(key)!);
  }
  const faces = Array.from({ length: index.count / 3 }, (_, t) => [0, 1, 2].map((k) => rep[index.getX(t * 3 + k)]!));
  return { faces };
};

/** Open edges of a garment (on one face only, coincident vertices taken as one) that lie at the armholes: between
 * 0.15 and 0.3 m to either side of the middle and 1.2 to 1.5 m up as drawn at rest, where the neck, hem and cuff
 * openings are not. */
export function armholeOpenEdges(base: Object3D, name: string): number {
  base.updateMatrixWorld(true);
  const mesh = skinned(base, name), at = drawnPositions(mesh), { faces } = welded(mesh), count = new Map<string, number>();
  const pos = (v: number) => new Vector3().fromArray(at, v * 3);
  for (const f of faces) for (const [a, b] of [[f[0]!, f[1]!], [f[1]!, f[2]!], [f[2]!, f[0]!]] as const) {
    const key = a < b ? `${a} ${b}` : `${b} ${a}`;
    count.set(key, (count.get(key) ?? 0) + 1);
  }
  let open = 0;
  for (const [key, n] of count) {
    if (n !== 1) continue;
    const mid = key.split(" ").map(Number).map(pos).reduce((s, v) => s.add(v), new Vector3()).multiplyScalar(.5);
    if (Math.abs(mid.x) > .15 && Math.abs(mid.x) < .3 && mid.y > 1.2 && mid.y < 1.5) open++;
  }
  return open;
}

/** Edges of a garment's arm (upper arm weight 0.05 or more) that fold more than `degrees` further posed than at rest:
 * a kink in its outline. `rest` and `posed` are the same garment in two scenes. */
export function foldedArmEdges(rest: Object3D, posed: Object3D, name: string, degrees = 45): number {
  const r = skinned(rest, name), p = skinned(posed, name), { faces } = welded(r), names = r.skeleton.bones.map((b) => b.name);
  const arm = new Set(["upperarmL", "upperarmR"].map((n) => names.indexOf(n)));
  const si = r.geometry.getAttribute("skinIndex"), sw = r.geometry.getAttribute("skinWeight"), index = r.geometry.getIndex()!;
  const armWeight = (v: number) => { let w = 0; for (let k = 0; k < 4; k++) if (arm.has(si.getComponent(v, k))) w += sw.getComponent(v, k); return w; };
  const normals = (x: Float32Array) => faces.map((_, t) => {
    const [a, b, c] = [0, 1, 2].map((k) => new Vector3().fromArray(x, index.getX(t * 3 + k) * 3));
    return b!.sub(a!).cross(c!.sub(a!)).normalize();
  });
  const n0 = normals(drawnPositions(r)), n1 = normals(drawnPositions(p)), byEdge = new Map<string, number[]>();
  faces.forEach((f, t) => {
    if ([0, 1, 2].reduce((s, k) => s + armWeight(index.getX(t * 3 + k)), 0) / 3 < .05) return;
    for (const [a, b] of [[f[0]!, f[1]!], [f[1]!, f[2]!], [f[2]!, f[0]!]] as const) {
      const key = a < b ? `${a} ${b}` : `${b} ${a}`;
      byEdge.set(key, [...(byEdge.get(key) ?? []), t]);
    }
  });
  let folded = 0;
  for (const ts of byEdge.values()) {
    if (ts.length !== 2) continue;
    const [s, t] = ts as [number, number], angle = (n: Vector3[]) => n[s]!.angleTo(n[t]!) * 180 / Math.PI;
    if (angle(n1) - angle(n0) > degrees) folded++;
  }
  return folded;
}

/** Faces of a garment on the arm: mean upper arm weight `share` or more over their corners. */
export function armFaces(base: Object3D, name: string, share = .05): Set<number> {
  const m = skinned(base, name), names = m.skeleton.bones.map((b) => b.name), index = m.geometry.getIndex()!;
  const arm = new Set(["upperarmL", "upperarmR"].map((n) => names.indexOf(n)));
  const si = m.geometry.getAttribute("skinIndex"), sw = m.geometry.getAttribute("skinWeight"), out = new Set<number>();
  for (let t = 0; t < index.count / 3; t++) {
    let w = 0;
    for (let c = 0; c < 3; c++) for (let k = 0; k < 4; k++) if (arm.has(si.getComponent(index.getX(t * 3 + c), k))) w += sw.getComponent(index.getX(t * 3 + c), k);
    if (w / 3 >= share) out.add(t);
  }
  return out;
}
