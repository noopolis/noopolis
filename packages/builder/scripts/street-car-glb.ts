// The files on both sides of blender/build_cars.py: `open <near.glb> <open.json>` lays a street car out as plain numbers,
// `close <raw.json> <close.glb>` thins the built parts, packs each corner into 16 bytes and compresses them with
// EXT_meshopt_compression. Corners carry the light worked out for them as COLOR_0: its side in the car and how much.
import { readFileSync, writeFileSync } from "node:fs";
import { MeshoptDecoder, MeshoptEncoder, MeshoptSimplifier } from "meshoptimizer";

interface Raw { readonly p: number[]; readonly n: number[]; readonly l: number[]; readonly i: number[] }
type Group = Readonly<Record<string, Raw>>;

// How far a thinned part may leave its shape (m). The measured body and flat print stay as they are.
const LOOSE: Readonly<Record<string, number>> = { car_cloth: .0009, car_fabric: .0010, car_plastic: .0006, car_dash: .0007, car_steel: .0006, car_lining: .0008, car_carpet: .0012, car_tyre: .0007, car_rim: .0006, car_webbing: .0008, car_piping: .0008, car_rubber: .0006, car_disc: .0008, car_bowl: .0008, car_trim: .0004 };
// The step in which corners are placed (m): finer ones show nowhere and pack worse.
const STEP = .0002;
const EXTENSION = "EXT_meshopt_compression";

interface Gltf {
  readonly nodes: readonly { readonly mesh?: number; readonly children?: readonly number[]; readonly translation?: readonly number[]; readonly rotation?: readonly number[]; readonly scale?: readonly number[] }[];
  readonly scenes: readonly { readonly nodes: readonly number[] }[];
  readonly meshes: readonly { readonly primitives: readonly { readonly attributes: Readonly<Record<string, number>>; readonly indices: number; readonly material: number }[] }[];
  readonly materials: readonly { readonly name: string }[];
  readonly accessors: readonly { readonly bufferView: number; readonly byteOffset?: number; readonly componentType: number; readonly count: number; readonly normalized?: boolean }[];
  readonly bufferViews: readonly { readonly byteOffset?: number; readonly byteLength: number; readonly byteStride?: number; readonly extensions?: Readonly<Record<string, { readonly byteOffset?: number; readonly byteLength: number; readonly byteStride: number; readonly count: number; readonly mode: string; readonly filter?: string }>> }[];
}
type Place = (at: readonly number[]) => number[];

async function open(from: string, to: string): Promise<void> {
  await MeshoptDecoder.ready;
  const file = readFileSync(from), text = file.readUInt32LE(12), gltf = JSON.parse(file.toString("utf8", 20, 20 + text)) as Gltf, bin = file.subarray(28 + text);
  const views = gltf.bufferViews.map(({ extensions, ...plain }) => {
    const packed = extensions?.[EXTENSION];
    if (!packed) return { data: new DataView(Uint8Array.from(bin.subarray(plain.byteOffset ?? 0, (plain.byteOffset ?? 0) + plain.byteLength)).buffer), stride: plain.byteStride };
    const { byteOffset = 0, byteLength, byteStride, count, mode, filter } = packed, out = new Uint8Array(count * byteStride);
    MeshoptDecoder.decodeGltfBuffer(out, count, byteStride, bin.subarray(byteOffset, byteOffset + byteLength), mode, filter);
    return { data: new DataView(out.buffer), stride: byteStride };
  });
  const read = (accessor: number, size: number): number[] => {
    const { bufferView, byteOffset = 0, componentType, count, normalized } = gltf.accessors[accessor]!, { data, stride } = views[bufferView]!;
    const one = (at: number): number => componentType === 5126 ? data.getFloat32(at, true) : componentType === 5125 ? data.getUint32(at, true) : componentType === 5123 ? data.getUint16(at, true) / (normalized ? 65535 : 1) : componentType === 5122 ? data.getInt16(at, true) / (normalized ? 32767 : 1) : data.getInt8(at) / (normalized ? 127 : 1);
    const bytes = componentType >= 5125 ? 4 : componentType >= 5122 ? 2 : 1;
    return Array.from({ length: count * size }, (_, k) => one(byteOffset + Math.floor(k / size) * (stride ?? size * bytes) + k % size * bytes));
  };
  const out: Record<string, { p: number[]; i: number[] }> = {};
  const visit = (index: number, outer: Place): void => {
    const { mesh, children = [], translation: t = [0, 0, 0], rotation: [x, y, z, w] = [0, 0, 0, 1], scale: s = [1, 1, 1] } = gltf.nodes[index]!;
    const place: Place = (at) => {
      const [a, b, c] = [at[0]! * s[0]!, at[1]! * s[1]!, at[2]! * s[2]!], [u, v, q] = [2 * (y! * c - z! * b), 2 * (z! * a - x! * c), 2 * (x! * b - y! * a)];
      return outer([a + w! * u + y! * q - z! * v + t[0]!, b + w! * v + z! * u - x! * q + t[1]!, c + w! * q + x! * v - y! * u + t[2]!]);
    };
    for (const { attributes, indices, material } of mesh === undefined ? [] : gltf.meshes[mesh]!.primitives) {
      const flat = read(attributes["POSITION"]!, 3), p: number[] = [];
      for (let k = 0; k < flat.length; k += 3) p.push(...place(flat.slice(k, k + 3)).map((n) => Math.round(n * 1e5) / 1e5));
      out[gltf.materials[material]!.name] = { p, i: read(indices, 1) };
    }
    for (const child of children) visit(child, place);
  };
  for (const node of gltf.scenes[0]!.nodes) visit(node, (at) => [...at]);
  writeFileSync(to, JSON.stringify(out));
}

function thinned({ p, n, i }: Raw, name: string): Uint32Array {
  const index = Uint32Array.from(i), error = LOOSE[name];
  if (!error) return index;
  const [kept] = MeshoptSimplifier.simplifyWithAttributes(index, Float32Array.from(p), 3, Float32Array.from(n), 3, [.0011, .0011, .0011], null, 0, error, ["ErrorAbsolute", "LockBorder"]);
  return kept;
}

async function pack(from: string, to: string, cabin: boolean): Promise<void> {
  await Promise.all([MeshoptEncoder.ready, MeshoptSimplifier.ready]);
  const { wheelX, hubs, groups } = JSON.parse(readFileSync(from, "utf8")) as { wheelX: number; hubs: [number, number, number, number][]; groups: Record<"whole" | "pair" | "wheel", Group> };
  const parts = Object.values(groups).flatMap((group, mesh) => Object.entries(group).map(([name, raw]) => ({ name, raw, mesh })));
  const stride = cabin ? 16 : 12;
  const reach = STEP * 32767, round = (x: number, most: number): number => Math.max(-most, Math.min(most, Math.round(x)));
  const corners: Uint8Array[] = [], order: Uint8Array[] = [], accessors: object[] = [], primitives: object[][] = cabin ? [[], [], []] : [[]], materials: object[] = [];
  let first = 0, start = 0;
  for (const { name, raw, mesh } of parts) {
    const index = thinned(raw, name.replace(/@.*/, "")), [remap, count] = MeshoptEncoder.reorderMesh(index, true, true);
    const data = new DataView(new ArrayBuffer(count * stride));
    if (count > 65535) throw new Error(`${name} has ${count} corners, more than 16 bits can name`);
    const low = [Infinity, Infinity, Infinity], high = [-Infinity, -Infinity, -Infinity];
    remap.forEach((at, k) => {
      if (at === 0xffffffff) return;
      for (let a = 0; a < 3; a++) {
        const q = round(raw.p[k * 3 + a]! / reach * 32767, 32767);
        low[a] = Math.min(low[a]!, q); high[a] = Math.max(high[a]!, q);
        data.setInt16(at * stride + a * 2, q, true);
        data.setInt8(at * stride + 8 + a, round(raw.n[k * 3 + a]! * 127, 127));
        if (cabin) data.setUint8(at * stride + 12 + a, Math.round(raw.l[k * 4 + a]! * 127 + 128));
      }
      if (cabin) data.setUint8(at * stride + 15, Math.round(Math.sqrt(raw.l[k * 4 + 3]!) * 255));
    });
    corners.push(new Uint8Array(data.buffer)); order.push(new Uint8Array(Uint16Array.from(index).buffer));
    const at = accessors.length, byteOffset = first * stride;
    accessors.push(
      { bufferView: 0, byteOffset, componentType: 5122, normalized: true, count, type: "VEC3", min: low, max: high },
      { bufferView: 0, byteOffset: byteOffset + 8, componentType: 5120, normalized: true, count, type: "VEC3" },
      ...(cabin ? [{ bufferView: 0, byteOffset: byteOffset + 12, componentType: 5121, normalized: true, count, type: "VEC4" }] : []),
      { bufferView: 1, byteOffset: start * 2, componentType: 5123, count: index.length, type: "SCALAR" });
    primitives[mesh]!.push({ attributes: { POSITION: at, NORMAL: at + 1, ...(cabin && { COLOR_0: at + 2 }) }, indices: accessors.length - 1, material: materials.length });
    materials.push({ name });
    first += count; start += index.length;
  }
  // All corners are one stream and all triangles another: a view for each part would cost more than its smallest parts.
  const packed: Uint8Array[] = [];
  let length = 0, plain = 0;
  const views = ([[corners, first, stride, "ATTRIBUTES", 34962], [order, start, 2, "TRIANGLES", 34963]] as const).map(([source, count, byteStride, mode, target]) => {
    const data = MeshoptEncoder.encodeGltfBuffer(Buffer.concat(source), count, byteStride, mode, 0), gap = (4 - data.length % 4) % 4, byteLength = count * byteStride;
    const out = { buffer: 1, byteOffset: plain, byteLength, ...(mode === "ATTRIBUTES" && { byteStride }), target, extensions: { [EXTENSION]: { buffer: 0, byteOffset: length, byteLength: data.length, byteStride, count, mode } } };
    packed.push(data, new Uint8Array(gap));
    length += data.length + gap; plain += byteLength + (4 - byteLength % 4) % 4;
    return out;
  });
  // The right side shows the left one's parts mirrored, and all four wheels are one: a node each.
  const node = (mesh: number, side = 1, translation?: number[]): object => ({ name: "street_car", mesh, scale: [reach * side, reach, reach], ...(translation && { translation }) });
  const [hub = [0, 0, 0, 1]] = hubs, nodes = !cabin ? [node(0)] : [node(0), node(1), node(1, -1), ...hubs.map(([x, y, z, side]) => node(2, side, [x - hub[0] * side, y - hub[1], z - hub[2]]))];
  const document = { asset: { version: "2.0" }, scene: 0, scenes: [{ nodes: nodes.map((_, i) => i), extras: { wheelX } }], nodes, meshes: primitives.map((own) => ({ name: "car_mesh", primitives: own })), materials, accessors, bufferViews: views,
    buffers: [{ byteLength: length }, { byteLength: plain, extensions: { [EXTENSION]: { fallback: true } } }], extensionsUsed: ["KHR_mesh_quantization", EXTENSION], extensionsRequired: ["KHR_mesh_quantization", EXTENSION] };
  const json = Buffer.from(JSON.stringify(document)), text = Buffer.concat([json, Buffer.alloc((4 - json.length % 4) % 4, 32)]);
  const words = (...values: number[]): Buffer => { const out = Buffer.alloc(values.length * 4); values.forEach((value, i) => out.writeUInt32LE(value, i * 4)); return out; };
  writeFileSync(to, Buffer.concat([words(0x46546c67, 2, 28 + text.length + length, text.length, 0x4e4f534a), text, words(length, 0x004e4942), ...packed]));
  console.log(`${parts.length} parts, ${start / 3} triangles, ${Math.round((28 + text.length + length) / 1024)} KB`);
}

const [what, from, to] = process.argv.slice(2);
if (!from || !to || what !== "open" && what !== "close" && what !== "distance") throw new Error("Expected: open <near.glb> <open.json>, or close|distance <raw.json> <out.glb>");
if (what === "open") await open(from, to);
else await pack(from, to, what === "close");
