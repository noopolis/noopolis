// Posed stone figures start with the same bodies, hands and faces as the close pedestrians.
import { readFileSync } from "node:fs";
import { MeshoptDecoder } from "meshoptimizer";

interface Compressed {
  count: number;
  byteStride: number;
  byteOffset?: number;
  byteLength: number;
  mode: string;
  filter?: string;
}
interface Parts {
  nodes: { name: string; mesh: number; scale: number[] }[];
  meshes: { name: string; primitives: { indices: number; attributes: { POSITION: number; COLOR_0: number } }[] }[];
  accessors: { bufferView: number; componentType: keyof typeof types }[];
  bufferViews: { extensions: { EXT_meshopt_compression: Compressed } }[];
}
const types = { 5121: Uint8Array, 5122: Int16Array, 5123: Uint16Array, 5125: Uint32Array, 5126: Float32Array };

function parts(path: string) {
  const file = readFileSync(new URL("../src/worlds/shared/three/" + path + ".glb", import.meta.url));
  const end = 20 + file.readUInt32LE(12), doc = JSON.parse(file.toString("utf8", 20, end)) as Parts;
  function unpack(index: number) {
    const { bufferView, componentType } = doc.accessors[index]!;
    const chunk = doc.bufferViews[bufferView]!.extensions.EXT_meshopt_compression;
    const { count, byteStride, byteOffset, byteLength, mode, filter } = chunk;
    const bytes = new Uint8Array(count * byteStride);
    const start = end + 8 + (byteOffset ?? 0);
    MeshoptDecoder.decodeGltfBuffer(bytes, count, byteStride, file.subarray(start, start + byteLength), mode, filter);
    const Type = types[componentType];
    return { values: new Type(bytes.buffer), count, stride: byteStride / Type.BYTES_PER_ELEMENT };
  }
  function rows(index: number, width: number) {
    const { values, count, stride } = unpack(index);
    return Array.from({ length: count }, (_, i) => Array.from(values.subarray(stride * i, stride * i + width)));
  }
  return { doc, rows, faces: (index: number) => Array.from(unpack(index).values) };
}

await MeshoptDecoder.ready;
// Use the far level of the fitted sculpture for its permanent shadow and distant silhouette.
if (process.argv.includes("--portico")) {
  const groups = process.argv.slice(process.argv.indexOf("--portico") + 1).map(name => {
    const file = parts("landmarks/portico-" + name);
    const { indices, attributes } = file.doc.meshes.find(m => m.name === name + "-far")!.primitives[0]!;
    return [name, { points: file.rows(attributes.POSITION, 3), faces: file.faces(indices) }];
  });
  process.stdout.write(JSON.stringify(Object.fromEntries(groups)));
} else {
  const body = parts("bodies/people-near");
  const kit = Object.fromEntries(["figure", "legs", "arms-bare", "head"].map(name => [name, part(body, name)]));
  process.stdout.write(JSON.stringify({ ...kit, profile: portrait("almagro-julian"), muse: portrait("almagro-ines") }));
}
function part(body: ReturnType<typeof parts>, name: string) {
  const node = body.doc.nodes.find(n => n.name === name)!;
  const { attributes, indices } = body.doc.meshes[node.mesh]!.primitives[0]!;
  const points = body.rows(attributes.POSITION, 3).map(p => p.map((c, i) => c * node.scale[i]! / 32767));
  return { points, faces: body.faces(indices), skin: body.rows(attributes.COLOR_0, 4) };
}

// Retain the eyelids, lips and ear contours of the full character heads. They use +Z forward.
function portrait(id: string) {
  const head = parts("characters/" + id);
  const points: number[][] = [], faces: number[] = [];
  for (const name of ["Skin", "Eyes", "Brows"]) {
    const { indices, attributes } = head.doc.meshes.find(m => m.name === name)!.primitives[0]!;
    const at = points.length;
    for (const corner of head.faces(indices)) faces.push(at + corner);
    for (const [x, y, z] of head.rows(attributes.POSITION, 3)) points.push([.01 + z! * .68, .908 + y! * .68, -x! * .68]);
  }
  return { points, faces };
}
