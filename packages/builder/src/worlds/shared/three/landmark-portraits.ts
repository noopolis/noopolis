// Individually fitted groups. Unlike library poses these carry metres, a foot or seat origin,
// and a shared tangent map for their three resolutions. The animal and rider are one casting.
import { Mesh, MeshStandardMaterial, type BufferGeometry, type Texture } from "three";
import { loadLandmarkFile } from "#landmark-models";

const names = ["poet", "panther", "lyre", "drama", "tablet", "scroll", "lion", "gable"] as const;
export const portraitSeed = 256 - names.length;
export const portraitMaps = names.map((_, slot) => "portrait" + slot);
export const portraitSample = portraitMaps.map((map, slot) =>
  `vKind.y==${portraitSeed + slot}?texture(${map},vCastUV):`).join("");

export interface Portrait {
  levels: BufferGeometry[];
  normal: Texture;
  slot: number;
}

export function portrait(name: string, meshes: Mesh[], normal: Texture): Portrait {
  const slot = names.findIndex(key => key === name);
  const levels = ["near", "middle", "far"].map(level => {
    const shape = meshes.find(m => m.name === name + "-" + level)!.geometry;
    if (level !== "far" && !shape.hasAttribute("tangent")) shape.computeTangents();
    return shape;
  });
  return { levels, normal, slot };
}

async function read(name: string): Promise<Portrait | undefined> {
  const bytes = await loadLandmarkFile("portico-" + name);
  if (!bytes) return;
  const [{ GLTFLoader }, { MeshoptDecoder }] = await Promise.all([
    import("three/examples/jsm/loaders/GLTFLoader.js"),
    import("three/examples/jsm/libs/meshopt_decoder.module.js"),
  ]);
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  const { scene } = await loader.parseAsync(Uint8Array.from(bytes).buffer, "");
  const meshes = scene.children.filter((m): m is Mesh => m instanceof Mesh);
  let normal: Texture | undefined;
  for (const mesh of meshes) if (mesh.material instanceof MeshStandardMaterial) {
    normal ??= mesh.material.normalMap ?? undefined;
    mesh.material.dispose();
  }
  return normal && portrait(name, meshes, normal);
}

export async function readPortraits() {
  const result = new Map<string, Portrait>();
  await Promise.all(names.map(async (name) => {
    // A missing file leaves just this site with its distant silhouette.
    const group = await read(name).catch(() => undefined);
    if (group) result.set(name, group);
  }));
  return result;
}
