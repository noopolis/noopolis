// Individually fitted groups. Unlike library poses these carry metres, a foot or seat origin,
// and a shared tangent map for their three resolutions. The animal and rider are one casting.
import { Float32BufferAttribute, Mesh, MeshStandardMaterial, Vector3, type BufferGeometry, type Texture } from "three";
import { loadLandmarkFile } from "#landmark-models";
import { phoneTier } from "./quality.ts";

const names = ["poet", "panther", "lyre", "drama", "tablet", "scroll", "lion", "gable"] as const;
const towerGroups = { french: ["french-gable"], german: ["german-gable"] } as const;
export type PortraitGroup = "hall" | keyof typeof towerGroups;
/** Metres between which a relief turns from its simple shape into its close one. A gable is 23 m wide and needs the room. */
export const castFade = [26, 30] as const, gableFade = [40, 48] as const;
export const portraitSeed = 256 - names.length;
export const portraitMaps = names.map((_, slot) => "portrait" + slot);
export const portraitSample = portraitMaps.map((map, slot) =>
  `vKind.y==${portraitSeed + slot}?texture(${map},vCastUV):`).join("");

export interface Portrait {
  levels: BufferGeometry[];
  normal?: Texture;
  slot: number;
}

function slotOf(name: string): number {
  const hall = names.findIndex(key => key === name);
  if (hall >= 0) return hall;
  return name === "french-gable" || name === "german-gable" ? 0 : -1;
}

function cleanTangents(shape: BufferGeometry): void {
  const n = shape.getAttribute("normal"), t = shape.getAttribute("tangent");
  if (!n || !t) return;
  let pos = 0, neg = 0;
  for (let i = 0; i < n.count; i++) {
    const w = t.getW(i);
    if (Number.isFinite(w) && w < -0.5) neg++; else pos++;
  }
  const unified = Math.max(pos, neg) > n.count * 0.8 ? (pos >= neg ? 1 : -1) : 0;
  const nv = new Vector3(), tv = new Vector3(), up = new Vector3();
  for (let i = 0; i < n.count; i++) {
    nv.fromBufferAttribute(n, i);
    if (!Number.isFinite(nv.x) || !Number.isFinite(nv.y) || !Number.isFinite(nv.z) || nv.lengthSq() < 1e-6) {
      nv.set(0, 0, 1);
      n.setXYZ(i, 0, 0, 1);
    } else nv.normalize();
    tv.fromBufferAttribute(t, i);
    const w = t.getW(i);
    const sign = unified || (!Number.isFinite(w) || Math.abs(w) < 0.5 ? 1 : Math.sign(w));
    tv.addScaledVector(nv, -nv.dot(tv));
    if (!Number.isFinite(tv.x) || !Number.isFinite(tv.y) || !Number.isFinite(tv.z) || tv.lengthSq() < 1e-4) {
      up.set(Math.abs(nv.y) < 0.9 ? 0 : 1, Math.abs(nv.y) < 0.9 ? 1 : 0, 0);
      tv.crossVectors(up, nv).normalize();
    } else tv.normalize();
    t.setXYZW(i, tv.x, tv.y, tv.z, sign);
  }
}

export function portrait(name: string, meshes: Mesh[], normal?: Texture): Portrait {
  const slot = slotOf(name);
  // The file of a gable holds only its close shape: a second one would change before the eyes of a visitor.
  const levels = ["near", "middle", "far"].flatMap(level => {
    const shape = meshes.find(m => m.name === name + "-" + level)?.geometry;
    if (!shape) return [];
    if (level !== "far") {
      if (!shape.hasAttribute("tangent")) shape.computeTangents();
      cleanTangents(shape);
    }
    return shape;
  });
  return { levels, ...(normal ? { normal } : {}), slot };
}

async function parseGlb(bytes: Uint8Array) {
  const [{ GLTFLoader }, { MeshoptDecoder }] = await Promise.all([
    import("three/examples/jsm/loaders/GLTFLoader.js"),
    import("three/examples/jsm/libs/meshopt_decoder.module.js"),
  ]);
  await MeshoptDecoder.ready;
  return new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(Uint8Array.from(bytes).buffer, "");
}

async function read(name: string): Promise<Portrait | undefined> {
  const bytes = await loadLandmarkFile("portico-" + name);
  if (!bytes) return;
  const { scene } = await parseGlb(bytes);
  const meshes = scene.children.filter((m): m is Mesh => m instanceof Mesh);
  let normal: Texture | undefined;
  for (const mesh of meshes) if (mesh.material instanceof MeshStandardMaterial) {
    normal ??= mesh.material.normalMap ?? undefined;
    mesh.material.dispose();
  }
  return normal && portrait(name, meshes, normal);
}

async function readPhone(group: PortraitGroup): Promise<Map<string, Portrait>> {
  const result = new Map<string, Portrait>();
  const file = group === "hall" ? "portico-phone" : "tower-gables-phone";
  const wanted = new Set<string>(group === "hall" ? names : towerGroups[group]);
  const bytes = await loadLandmarkFile(file).catch(() => undefined);
  if (!bytes) return result;
  const { scene } = await parseGlb(bytes);
  const point = new Vector3();
  for (const child of scene.children) {
    if (!(child instanceof Mesh)) continue;
    for (const mat of [child.material].flat()) mat.dispose();
    if (!wanted.has(child.name)) { child.geometry.dispose(); continue; }
    const slot = slotOf(child.name);
    if (slot < 0) continue;
    child.updateMatrix();
    const src = child.geometry.getAttribute("position"), pos = new Float32Array(src.count * 3);
    for (let i = 0; i < src.count; i++) point.fromBufferAttribute(src, i).applyMatrix4(child.matrix).toArray(pos, i * 3);
    child.geometry.setAttribute("position", new Float32BufferAttribute(pos, 3));
    result.set(child.name, { levels: [child.geometry], slot });
  }
  return result;
}

export async function readPortraits(phone = phoneTier(), group: PortraitGroup = "hall") {
  if (phone) return readPhone(group);
  const list: readonly string[] = group === "hall" ? names : towerGroups[group];
  const result = new Map<string, Portrait>();
  await Promise.all(list.map(async (name) => {
    // A missing file leaves just this site with its distant silhouette.
    const groupItem = await read(name).catch(() => undefined);
    if (groupItem) result.set(name, groupItem);
  }));
  return result;
}
