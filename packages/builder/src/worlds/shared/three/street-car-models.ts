// Loads the street vehicle models and joins the parts of each into one body, with clear glass apart where it is near.
import { BufferAttribute, BufferGeometry, Mesh, Vector3, type Material } from "three";
import { loadModelFile } from "#body-models";
import type { StreetCarId } from "./street-car-catalog.ts";
import { GLASS_PART, streetCarPart } from "./street-car-paint.ts";

export type CarLod = "near" | "mid" | "far";
export interface CarModel { readonly body: BufferGeometry; readonly glass: BufferGeometry | null }

function join(meshes: readonly Mesh[]): BufferGeometry {
  let corners = 0, count = 0;
  for (const { geometry } of meshes) { corners += geometry.getAttribute("position").count; count += geometry.getIndex()?.count ?? geometry.getAttribute("position").count; }
  const position = new Float32Array(corners * 3), normal = new Int8Array(corners * 4), part = new Uint8Array(corners), index = new Uint32Array(count), v = new Vector3();
  let at = 0, i = 0;
  for (const { geometry, material, matrixWorld } of meshes) {
    const p = geometry.getAttribute("position"), n = geometry.getAttribute("normal"), order = geometry.getIndex(), row = streetCarPart((material as Material).name);
    for (let k = 0; k < (order?.count ?? p.count); k++) index[i++] = at + (order ? order.getX(k) : k);
    for (let k = 0; k < p.count; k++, at++) {
      v.fromBufferAttribute(p, k).applyMatrix4(matrixWorld).toArray(position, at * 3);
      v.fromBufferAttribute(n, k).transformDirection(matrixWorld).multiplyScalar(127);
      normal.set([Math.round(v.x), Math.round(v.y), Math.round(v.z)], at * 4);
      part[at] = row;
    }
  }
  const out = new BufferGeometry();
  out.setAttribute("position", new BufferAttribute(position, 3));
  out.setAttribute("normal", new BufferAttribute(normal, 4, true));
  out.setAttribute("carPart", new BufferAttribute(part, 1));
  out.setIndex(new BufferAttribute(index, 1));
  return out;
}

export async function loadCarModel(id: StreetCarId, lod: CarLod, clearGlass: boolean): Promise<CarModel> {
  const [bytes, { GLTFLoader }, { MeshoptDecoder }] = await Promise.all([
    loadModelFile(`street-cars/${id}-${lod}`),
    import("three/examples/jsm/loaders/GLTFLoader.js"),
    import("three/examples/jsm/libs/meshopt_decoder.module.js"),
  ]);
  await MeshoptDecoder.ready;
  const { scene } = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(Uint8Array.from(bytes).buffer, ""), meshes: Mesh[] = [];
  scene.updateMatrixWorld(true);
  scene.traverse((o) => { if (o instanceof Mesh) meshes.push(o); });
  const clear = (m: Mesh): boolean => clearGlass && streetCarPart((m.material as Material).name) === GLASS_PART;
  const glass = meshes.filter(clear), model = { body: join(meshes.filter((m) => !clear(m))), glass: glass.length ? join(glass) : null };
  for (const { geometry, material } of meshes) { geometry.dispose(); (material as Material).dispose(); }
  return model;
}
