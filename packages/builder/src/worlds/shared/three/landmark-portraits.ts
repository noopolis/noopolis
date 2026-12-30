// Individually fitted groups. Unlike library poses these carry metres, a foot or seat origin,
// and a shared tangent map for their three resolutions. The animal and rider are one casting.
import { Float32BufferAttribute, Mesh, MeshStandardMaterial, Vector3, type BufferGeometry, type Texture } from "three";
import { loadLandmarkFile } from "#landmark-models";
import { phoneTier } from "./quality.ts";

const names = ["poet", "panther", "lyre", "drama", "tablet", "scroll", "lion", "gable"] as const;
export const portraitSeed = 256 - names.length;
export const portraitMaps = names.map((_, slot) => "portrait" + slot);
export const portraitSample = portraitMaps.map((map, slot) =>
  `vKind.y==${portraitSeed + slot}?texture(${map},vCastUV):`).join("");

export interface Portrait {
  levels: BufferGeometry[];
  normal?: Texture;
  slot: number;
}

export function portrait(name: string, meshes: Mesh[], normal?: Texture): Portrait {
  const slot = names.findIndex(key => key === name);
  const levels = ["near", "middle", "far"].map(level => {
    const shape = meshes.find(m => m.name === name + "-" + level)!.geometry;
    if (level !== "far" && !shape.hasAttribute("tangent")) shape.computeTangents();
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

async function readPhone(): Promise<Map<string, Portrait>> {
  const result = new Map<string, Portrait>();
  const bytes = await loadLandmarkFile("portico-phone").catch(() => undefined);
  if (!bytes) return result;
  const { scene } = await parseGlb(bytes);
  const point = new Vector3();
  for (const child of scene.children) {
    if (!(child instanceof Mesh)) continue;
    for (const mat of [child.material].flat()) mat.dispose();
    const slot = names.findIndex(key => key === child.name);
    if (slot < 0) continue;
    child.updateMatrix();
    const src = child.geometry.getAttribute("position"), pos = new Float32Array(src.count * 3);
    for (let i = 0; i < src.count; i++) point.fromBufferAttribute(src, i).applyMatrix4(child.matrix).toArray(pos, i * 3);
    child.geometry.setAttribute("position", new Float32BufferAttribute(pos, 3));
    result.set(child.name, { levels: [child.geometry], slot });
  }
  return result;
}

export async function readPortraits(phone = phoneTier()) {
  if (phone) return readPhone();
  const result = new Map<string, Portrait>();
  await Promise.all(names.map(async (name) => {
    // A missing file leaves just this site with its distant silhouette.
    const group = await read(name).catch(() => undefined);
    if (group) result.set(name, group);
  }));
  return result;
}
