// Individually fitted groups. Unlike library poses these carry metres, a foot or seat origin,
// and a shared tangent map for their three resolutions. The animal and rider are one casting.
import { Matrix4, Mesh, MeshStandardMaterial, type BufferGeometry, type Texture } from "three";
import { loadLandmarkFile } from "#landmark-models";

const seats = [
  ["poet", 54.5, -.6, 3.06, 0],
  ["panther", 35.9, -13.325, 5.43, 0],
  ["lyre", 54.5 + 1.2 / Math.SQRT2, -.6 - 1.2 / Math.SQRT2, 1.075, -Math.PI / 4 - .17],
] as const;

export interface Portrait {
  levels: BufferGeometry[];
  place: Matrix4;
  normal: Texture;
  slot: number;
}

export function portrait(name: string, meshes: Mesh[], normal: Texture): Portrait {
  const slot = seats.findIndex(row => row[0] === name);
  const [, u, v, h, turn] = seats[slot]!;
  // +Z is forward, +X is the sitter's left. In the hall +X is east and -Z is north.
  const place = new Matrix4().makeRotationY(Math.PI / 2 + turn).setPosition(u, h, -v);
  const levels = ["near", "middle", "far"].map(level => {
    const shape = meshes.find(m => m.name === name + "-" + level)!.geometry;
    if (level !== "far" && !shape.hasAttribute("tangent")) shape.computeTangents();
    return shape;
  });
  return { levels, place, normal, slot };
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
  await Promise.all(seats.map(async ([name]) => {
    // A missing file leaves just this site with its library casting.
    const group = await read(name).catch(() => undefined);
    if (group) result.set(name, group);
  }));
  return result;
}
