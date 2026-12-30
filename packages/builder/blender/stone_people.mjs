// Posed stone figures start with the same skin, hands, face and hair as the close pedestrians.
import { readFileSync } from "node:fs";
import { MeshoptDecoder } from "meshoptimizer";
import { drawHair, drawBeard } from "../src/worlds/shared/three/look-person-hair.ts";

const file = readFileSync(new URL("../src/worlds/shared/three/bodies/people-near.glb", import.meta.url));
const end = 20 + file.readUInt32LE(12), doc = JSON.parse(file.toString("utf8", 20, end));
await MeshoptDecoder.ready;
function unpack(index) {
  const { bufferView, componentType, type } = doc.accessors[index];
  const { count, byteStride, byteOffset, byteLength, mode, filter } = doc.bufferViews[bufferView].extensions.EXT_meshopt_compression;
  const bytes = new Uint8Array(count * byteStride);
  const start = end + 8 + (byteOffset ?? 0);
  MeshoptDecoder.decodeGltfBuffer(bytes, count, byteStride, file.subarray(start, start + byteLength), mode, filter);
  const Type = { 5121: Uint8Array, 5122: Int16Array, 5123: Uint16Array, 5125: Uint32Array }[componentType];
  const values = new Type(bytes.buffer), stride = byteStride / Type.BYTES_PER_ELEMENT;
  if (type === "SCALAR") return Array.from(values);
  return Array.from({ length: count }, (_, i) => Array.from(values.subarray(stride * i, stride * i + (type === "VEC3" ? 3 : 4))));
}

function part(name) {
  const node = doc.nodes.find(n => n.name === name), mesh = doc.meshes[node.mesh];
  const { attributes, indices } = mesh.primitives[0];
  const points = unpack(attributes.POSITION).map(p => p.map((c, i) => c * node.scale[i] / 32767));
  return { points, faces: unpack(indices), skin: unpack(attributes.COLOR_0) };
}

function locks(style) {
  const points = [], faces = [];
  const sink = { face(p) {
    const start = points.length;
    points.push(...p);
    for (let i = 1; i < p.length - 1; ++i) faces.push(start, start + i, start + i + 1);
  } };
  const skull = { age: "adult", shape: "oval", soft: style === "long", waves: true };
  if (style === "beard") drawBeard(sink, skull, "full");
  else drawHair(sink, skull, style, "none", true);
  return { points, faces };
}

const kit = Object.fromEntries(["figure", "legs", "arms-bare", "head"].map(name => [name, part(name)]));
for (const style of ["curly", "long", "beard"]) kit[style] = locks(style);
process.stdout.write(JSON.stringify(kit));
