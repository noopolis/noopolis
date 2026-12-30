// Posed stone figures start with the same skin, hands, face and hair as the close pedestrians.
import { readFileSync } from "node:fs";
import { MeshoptDecoder } from "meshoptimizer";
import { drawHair, drawBeard } from "../src/worlds/shared/three/look-person-hair.ts";

const file = readFileSync(new URL("../src/worlds/shared/three/bodies/people-near.glb", import.meta.url));
const end = 20 + file.readUInt32LE(12), doc = JSON.parse(file.toString("utf8", 20, end));
await MeshoptDecoder.ready;
function unpack(index, source = doc, glb = file, offset = end) {
  const { bufferView, componentType, type } = source.accessors[index];
  const { count, byteStride, byteOffset, byteLength, mode, filter } = source.bufferViews[bufferView].extensions.EXT_meshopt_compression;
  const bytes = new Uint8Array(count * byteStride);
  const start = offset + 8 + (byteOffset ?? 0);
  MeshoptDecoder.decodeGltfBuffer(bytes, count, byteStride, glb.subarray(start, start + byteLength), mode, filter);
  const Type = { 5121: Uint8Array, 5122: Int16Array, 5123: Uint16Array, 5125: Uint32Array, 5126: Float32Array }[componentType];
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
// Retain the eyelids, lips and ear contours of the full character heads. They use +Z forward.
function portrait(id) {
  const data = readFileSync(new URL("../src/worlds/shared/three/characters/" + id + ".glb", import.meta.url));
  const stop = 20 + data.readUInt32LE(12), asset = JSON.parse(data.toString("utf8", 20, stop));
  const read = index => unpack(index, asset, data, stop);
  const points = [], faces = [];
  for (const name of ["Skin", "Eyes", "Brows"]) {
    const { indices, attributes } = asset.meshes.find(m => m.name === name).primitives[0];
    const at = points.length;
    for (const corner of read(indices)) faces.push(at + corner);
    for (const [x, y, z] of read(attributes.POSITION)) points.push([.01 + z * .68, .908 + y * .68, -x * .68]);
  }
  return { points, faces };
}
kit.profile = portrait("almagro-julian");
kit.muse = portrait("almagro-ines");
process.stdout.write(JSON.stringify(kit));
