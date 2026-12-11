// Lossless EXT_meshopt_compression for the close body kit. Keep index order for the per-corner shade and skin data.
import { readFileSync, writeFileSync } from "node:fs";
import { MeshoptEncoder } from "meshoptimizer";

const file = process.argv[2];
if (!file) throw new Error("Expected the close GLB path");
const bytes = readFileSync(file);
const end = 20 + bytes.readUInt32LE(12);
const doc = JSON.parse(bytes.toString("utf8", 20, end));
const bin = bytes.subarray(end + 8);
const extension = "EXT_meshopt_compression";
const packed = [];
let length = 0;
await MeshoptEncoder.ready;
for (const view of doc.bufferViews) {
  const offset = view.byteOffset;
  const index = view.target === 34963;
  const byteStride = index ? 2 : view.byteStride ?? 4;
  const count = view.byteLength / byteStride;
  const mode = index ? "INDICES" : "ATTRIBUTES";
  const source = bin.subarray(offset, offset + view.byteLength);
  const data = MeshoptEncoder.encodeGltfBuffer(source, count, byteStride, mode, 0);
  view.buffer = 1;
  view.extensions = { [extension]: { buffer: 0, byteOffset: length, byteLength: data.length, byteStride, count, mode } };
  const padding = (4 - data.length % 4) % 4;
  packed.push(data, Buffer.alloc(padding));
  length += data.length + padding;
}
doc.extensionsUsed.push(extension);
doc.extensionsRequired.push(extension);
doc.buffers = [{ byteLength: length }, { byteLength: bin.length, extensions: { [extension]: { fallback: true } } }];
const json = Buffer.from(JSON.stringify(doc));
const text = Buffer.concat([json, Buffer.alloc((4 - json.length % 4) % 4, 32)]);
/** @param {...number} values */
const words = (...values) => {
  const buffer = Buffer.alloc(values.length * 4);
  values.forEach((value, i) => buffer.writeUInt32LE(value, i * 4));
  return buffer;
};
writeFileSync(file, Buffer.concat([words(0x46546c67, 2, 28 + text.length + length, text.length, 0x4e4f534a),
  text, words(length, 0x004e4942), ...packed]));
