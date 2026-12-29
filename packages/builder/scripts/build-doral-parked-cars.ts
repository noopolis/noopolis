// Light copies of the finished arrival cars for the full car parks: for each kind one model to stand beside, one for the rows around
// and one far model under 300 triangles. Writes public/doral-scene/doral-parked.glb: metres, front along +z, wheels at 0. COLOR_0 is 1 for paint, darker for glass and tyres.
// Usage: node --conditions=noopolis-source packages/builder/scripts/build-doral-parked-cars.ts
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { MeshoptSimplifier } from "meshoptimizer";

const builder = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const parts = resolve(process.env["DORAL_PARTS"] ?? "");

interface Accessor { bufferView: number; byteOffset?: number; componentType: number; count: number; normalized?: boolean; type: string }
interface GltfNode { mesh?: number; children?: number[]; matrix?: number[]; translation?: [number, number, number]; rotation?: [number, number, number, number]; scale?: [number, number, number] }
interface Gltf {
  accessors: Accessor[]; bufferViews: { byteOffset?: number; byteStride?: number }[]; nodes: GltfNode[]; scenes: { nodes: number[] }[];
  meshes: { extras?: { parts?: string[] }; primitives: { attributes: Record<string, number>; indices: number; material?: number }[] }[]; materials?: { name: string }[];
}
type Group = { shade: number; share: number; xyz: number[] };

type Vec = readonly [number, number, number];
/** A place in space as in the file: 16 numbers, column by column. */
type Place = readonly number[];
const STILL: Place = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
const under = (a: Place, b: Place): Place => b.map((_, i) => [0, 1, 2, 3].reduce((sum, k) => sum + a[k * 4 + i % 4]! * b[i - i % 4 + k]!, 0));
const moved = (m: Place, xyz: ArrayLike<number>, i: number): Vec => {
  const x = xyz[i]!, y = xyz[i + 1]!, z = xyz[i + 2]!, row = (k: number): number => m[k]! * x + m[k + 4]! * y + m[k + 8]! * z + m[k + 12]!;
  return [row(0), row(1), row(2)];
};
const placeOf = ({ matrix, translation: [tx, ty, tz] = [0, 0, 0], rotation: [x, y, z, w] = [0, 0, 0, 1], scale: [a, b, c] = [1, 1, 1] }: GltfNode): Place => matrix ?? [
  (1 - 2 * (y * y + z * z)) * a, 2 * (x * y + w * z) * a, 2 * (x * z - w * y) * a, 0,
  2 * (x * y - w * z) * b, (1 - 2 * (x * x + z * z)) * b, 2 * (y * z + w * x) * b, 0,
  2 * (x * z + w * y) * c, 2 * (y * z - w * x) * c, (1 - 2 * (x * x + y * y)) * c, 0, tx, ty, tz, 1];

const READ = { 5120: ["getInt8", 1, 127], 5121: ["getUint8", 1, 255], 5122: ["getInt16", 2, 32767], 5123: ["getUint16", 2, 65535], 5125: ["getUint32", 4, 1], 5126: ["getFloat32", 4, 1] } as const;

function readModel(file: string, groupOf: (name: string) => readonly [shade: number, share: number] | null): Group[] {
  const raw = readFileSync(file), jsonLength = raw.readUInt32LE(12), doc = JSON.parse(raw.toString("utf8", 20, 20 + jsonLength)) as Gltf;
  const bin = new DataView(raw.buffer, raw.byteOffset + 28 + jsonLength);
  const values = (index: number): number[] => {
    const a = doc.accessors[index]!, v = doc.bufferViews[a.bufferView]!, n = a.type === "VEC3" ? 3 : a.type === "VEC4" ? 4 : a.type === "VEC2" ? 2 : 1;
    const [read, size, top] = READ[a.componentType as keyof typeof READ], step = v.byteStride ?? n * size, start = (v.byteOffset ?? 0) + (a.byteOffset ?? 0), out: number[] = [];
    for (let i = 0; i < a.count; i++) for (let k = 0; k < n; k++) out.push(bin[read](start + i * step + k * size, true) / (a.normalized ? top : 1));
    return out;
  };
  const groups = new Map<string, Group>();
  const visit = (index: number, parent: Place): void => {
    const node = doc.nodes[index]!, world = under(parent, placeOf(node));
    for (const prim of node.mesh === undefined ? [] : doc.meshes[node.mesh]!.primitives) {
      const names = doc.meshes[node.mesh!]!.extras?.parts, pos = values(prim.attributes["POSITION"]!), index_ = values(prim.indices);
      const part = names && prim.attributes["_PART"] !== undefined ? values(prim.attributes["_PART"]) : null;
      for (let i = 0; i < index_.length; i += 3) {
        const name = part ? names![part[index_[i]!]!]! : doc.materials![prim.material!]!.name.toLowerCase(), kind = groupOf(name);
        if (!kind) continue;
        const key = kind.join(), group = groups.get(key) ?? { shade: kind[0], share: kind[1], xyz: [] };
        groups.set(key, group);
        for (let k = 0; k < 3; k++) group.xyz.push(...moved(world, pos, index_[i + k]! * 3));
      }
    }
    for (const child of node.children ?? []) visit(child, world);
  };
  for (const root of doc.scenes[0]!.nodes) visit(root, STILL);
  return [...groups.values()];
}

/** Joins equal corners, so that the simplifier sees one surface. */
function weld(xyz: readonly number[]): { pos: Float32Array; index: Uint32Array } {
  const seen = new Map<string, number>(), pos: number[] = [], index: number[] = [];
  for (let i = 0; i < xyz.length; i += 3) {
    const key = `${Math.round(xyz[i]! * 200)},${Math.round(xyz[i + 1]! * 200)},${Math.round(xyz[i + 2]! * 200)}`;
    let at = seen.get(key);
    if (at === undefined) { at = pos.length / 3; seen.set(key, at); pos.push(xyz[i]!, xyz[i + 1]!, xyz[i + 2]!); }
    index.push(at);
  }
  return { pos: new Float32Array(pos), index: new Uint32Array(index.filter((_, i) => { const t = i - i % 3; return new Set([index[t], index[t + 1], index[t + 2]]).size === 3; })) };
}

type Mesh = { name: string; pos: number[]; shade: number[]; index: number[] };
const STATIONS = 14;
/** Ten points around a cross-section, in shares of its half width and half height: roof, shoulder, belt, sill and floor on both sides. */
const AROUND = [[0.62, 1], [0.86, 0.72], [1, 0.08], [1, -0.55], [0.7, -1], [-0.7, -1], [-1, -0.55], [-1, 0.08], [-0.86, 0.72], [-0.62, 1]] as const, FLOOR = 4;

/** The far model: a skin of flat patches around the close one, each patch paint or dark as the surface below it. */
function skin(name: string, near: Mesh, length: number): Mesh {
  const out: Mesh = { name, pos: [], shade: [], index: [] };
  type Cut = readonly [x0: number, y0: number, x1: number, y1: number, shade: number];
  const section = (z: number): Cut[] => {
    const cuts: Cut[] = [];
    for (let t = 0; t < near.index.length; t += 3) {
      const cut: number[] = [];
      for (let k = 0; k < 3; k++) {
        const a = near.index[t + k]! * 3, b = near.index[t + (k + 1) % 3]! * 3, za = near.pos[a + 2]! - z, zb = near.pos[b + 2]! - z, m = za / (za - zb);
        if (za * zb < 0) cut.push(near.pos[a]! + (near.pos[b]! - near.pos[a]!) * m, near.pos[a + 1]! + (near.pos[b + 1]! - near.pos[a + 1]!) * m);
      }
      if (cut.length === 4) cuts.push([cut[0]!, cut[1]!, cut[2]!, cut[3]!, near.shade[near.index[t]!]!]);
    }
    return cuts;
  };
  /** Outermost point of a cross-section on the way from its middle to a point around it. */
  const reach = (cuts: readonly Cut[], px: number, py: number): [x: number, y: number, shade: number] => {
    const ys = cuts.flatMap(c => [c[1], c[3]]), low = Math.min(...ys), high = Math.max(...ys), core = (low + high) / 2, wide = Math.max(...cuts.flatMap(c => [Math.abs(c[0]), Math.abs(c[2])]));
    const dx = px * wide, dy = py * (high - low) / 2;
    let far = 0, shade = DARK;
    for (const [x0, y0, x1, y1, own] of cuts) {
      const s0 = x0 * dy - (y0 - core) * dx, s1 = x1 * dy - (y1 - core) * dx, m = s0 / (s0 - s1);
      if (s0 * s1 > 0 || s0 === s1) continue;
      const way = ((x0 + (x1 - x0) * m) * dx + (y0 + (y1 - y0) * m - core) * dy) / (dx * dx + dy * dy);
      if (way > far) { far = way; shade = own; }
    }
    far = Math.max(far, 0.72);
    return [dx * far, core + dy * far, shade];
  };
  const patch = (corners: readonly (readonly [number, number, number])[], shade: number): void => {
    const at = out.pos.length / 3;
    for (const c of corners) { out.pos.push(...c); out.shade.push(shade); }
    for (let k = 2; k < corners.length; k++) out.index.push(at, at + k - 1, at + k);
  };
  const zAt = (i: number): number => (i / STATIONS - 0.5) * length * 0.97;
  const rings = Array.from({ length: STATIONS + 1 }, (_, i) => { const cuts = section(zAt(i)); return AROUND.map(([px, py]) => { const [x, y] = reach(cuts, px, py); return [x, y, zAt(i)] as const; }); });
  for (let i = 0; i < STATIONS; i++) {
    const cuts = section((zAt(i) + zAt(i + 1)) / 2);
    AROUND.forEach(([px, py], k) => {
      if (k === FLOOR) return; // nobody sees the floor
      const n = (k + 1) % AROUND.length, [, , shade] = reach(cuts, (px + AROUND[n]![0]) / 2, (py + AROUND[n]![1]) / 2);
      patch([rings[i]![k]!, rings[i + 1]![k]!, rings[i + 1]![n]!, rings[i]![n]!], shade);
    });
  }
  patch([...rings[0]!].reverse(), 0.6); patch(rings[STATIONS]!, 0.6);
  return out;
}

/** Shade and share of the triangles of each part, null for parts nobody sees. close: the finer source of the model to stand beside. */
interface Kind { name: string; near: string; close?: string; length: number; turn: number; groupOf: (name: string) => readonly [number, number] | null }
const DARK = 0.055, CLOSE_FACES = 7000, NEAR_FACES = 1500, KINDS: readonly Kind[] = [
  { name: "sedan", near: `${parts}/sedan-black/sedan-black-middle.glb`, close: `${parts}/sedan-black/sedan-black-near.glb`, length: 4.9, turn: 0,
    groupOf: (m) => (/mat_body/.test(m) ? [1, 0.66] : /mat_glass$/.test(m) ? [DARK, 0.14] : /mat_tires/.test(m) ? [DARK * 0.9, 0.20] : /lights_glass$/.test(m) ? [0.5, 0.08] : /mat_wheels/.test(m) ? [0.4, 0.20] : null) },
  { name: "suv", near: `${parts}/suburban-escort/suburban-escort-middle.glb`, length: 5.6, turn: 0,
    groupOf: (m) => (/paint/.test(m) ? [1, 0.70] : /glass|windshield|grille/.test(m) ? [DARK, 0.10] : /tire/.test(m) ? [DARK * 0.9, 0.20] : /rim|led_head/.test(m) && !/trim/.test(m) ? [0.4, 0.10] : null) },
  { name: "van", near: `${parts}/press-van/press-van-middle.glb`, length: 5.9, turn: 0,
    groupOf: (m) => (/carrosserie|porte/.test(m) ? [1, 0.66] : /vitre/.test(m) ? [DARK, 0.12] : /^material$/.test(m) ? [DARK * 0.9, 0.22] : /chassis$/.test(m) ? [0.2, 0.10] : null) },
  { name: "coach", near: `${builder}/src/worlds/shared/three/vehicles/bus-near.glb`, length: 12, turn: Math.PI / 2,
    groupOf: (m) => (/glass|#151d23|#20252a|#365163|#386483|#202c3c|#393d42|ink/.test(m) ? [DARK, 0.45] : [1, 0.55]) },
];

await MeshoptSimplifier.ready;
const out: Mesh[] = [];
for (const kind of KINDS) {
  const turn = placeOf({ rotation: [0, Math.sin(kind.turn / 2), 0, Math.cos(kind.turn / 2)] });
  const slimTo = (level: string, file: string, faces: number): Mesh => {
    const groups = readModel(file, kind.groupOf), all = groups.flatMap(g => g.xyz), lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
    for (let i = 0; i < all.length; i += 3) moved(turn, all, i).forEach((v, k) => { lo[k] = Math.min(lo[k]!, v); hi[k] = Math.max(hi[k]!, v); });
    const [x0, y0, z0] = lo as [number, number, number], [x1, y1, z1] = hi as [number, number, number], scale = kind.length / (z1 - z0);
    const near: Mesh = { name: `${kind.name}-${level}`, pos: [], shade: [], index: [] };
    for (const group of groups) {
      const { pos, index } = weld(group.xyz), want = Math.floor(faces * group.share) * 3;
      let [slim] = index.length <= want ? [index] : MeshoptSimplifier.simplify(index, pos, 3, want, 1, ["Prune", "Permissive"]);
      if (slim.length > want) [slim] = MeshoptSimplifier.simplifySloppy(index, pos, 3, null, want, 1);
      const seen = new Map<number, number>();
      for (const i of slim) {
        let at = seen.get(i);
        if (at === undefined) {
          at = near.pos.length / 3; seen.set(i, at);
          const [x, y, z] = moved(turn, pos, i * 3);
          near.pos.push((x - (x0 + x1) / 2) * scale, (y - y0) * scale, (z - (z0 + z1) / 2) * scale);
          near.shade.push(group.shade);
        }
        near.index.push(at);
      }
    }
    console.log(near.name, near.index.length / 3, "triangles", ((x1 - x0) * scale).toFixed(2), "x", ((y1 - y0) * scale).toFixed(2), "x", kind.length, "m");
    return near;
  };
  const close = slimTo("close", kind.close ?? kind.near, CLOSE_FACES), near = slimTo("near", kind.near, NEAR_FACES);
  const far = skin(`${kind.name}-far`, near, kind.length);
  console.log(far.name, far.index.length / 3, "triangles");
  out.push(close, near, far);
}

// Positions in whole centimetres (16 bit) and one byte of shade: the node's scale brings them back to metres.
const chunks: Buffer[] = [], views: object[] = [], accessors: object[] = [];
let bytes = 0;
const add = (data: Buffer, view: object, accessor: object): number => {
  const pad = Buffer.alloc((4 - data.length % 4) % 4);
  views.push({ buffer: 0, byteOffset: bytes, byteLength: data.length, ...view });
  accessors.push({ bufferView: views.length - 1, ...accessor });
  chunks.push(data, pad); bytes += data.length + pad.length;
  return accessors.length - 1;
};
const meshes = out.map((mesh) => {
  const n = mesh.pos.length / 3, cm = new Int16Array(n * 4), shade = new Uint8Array(n * 4).fill(255), q = mesh.pos.map(v => Math.round(v * 200));
  for (let i = 0; i < n; i++) { cm.set(q.slice(i * 3, i * 3 + 3), i * 4); shade.fill(Math.round(mesh.shade[i]! * 255), i * 4, i * 4 + 3); }
  const at = (k: number): number[] => q.filter((_, i) => i % 3 === k), low = [0, 1, 2].map(k => Math.min(...at(k))), high = [0, 1, 2].map(k => Math.max(...at(k)));
  const bytesOf = (a: Int16Array | Uint8Array | Uint16Array): Buffer => Buffer.from(a.buffer, a.byteOffset, a.byteLength);
  return { name: mesh.name, primitives: [{
    attributes: {
      POSITION: add(bytesOf(cm), { byteStride: 8, target: 34962 }, { componentType: 5122, count: n, type: "VEC3", min: low, max: high }),
      COLOR_0: add(bytesOf(shade), { byteStride: 4, target: 34962 }, { componentType: 5121, normalized: true, count: n, type: "VEC4" }),
    },
    indices: add(bytesOf(new Uint16Array(mesh.index)), { target: 34963 }, { componentType: 5123, count: mesh.index.length, type: "SCALAR" }),
  }] };
});
const doc = {
  asset: { version: "2.0", generator: "noopolis scripts/build-doral-parked-cars.ts" }, extensionsUsed: ["KHR_mesh_quantization"], extensionsRequired: ["KHR_mesh_quantization"],
  scene: 0, scenes: [{ nodes: meshes.map((_, i) => i) }], nodes: meshes.map((m, i) => ({ name: m.name, mesh: i, scale: [0.005, 0.005, 0.005] })), meshes, accessors, bufferViews: views, buffers: [{ byteLength: bytes }],
};
const text = Buffer.from(JSON.stringify(doc)), json = Buffer.concat([text, Buffer.alloc((4 - text.length % 4) % 4, 32)]), head = Buffer.alloc(20), mid = Buffer.alloc(8);
head.write("glTF"); head.writeUInt32LE(2, 4); head.writeUInt32LE(28 + json.length + bytes, 8); head.writeUInt32LE(json.length, 12); head.write("JSON", 16);
mid.writeUInt32LE(bytes, 0); mid.write("BIN\0", 4);
const file = resolve(builder, process.argv.includes("--dry") ? process.argv.at(-1)! : "public/doral-scene/doral-parked.glb");
writeFileSync(file, Buffer.concat([head, json, mid, ...chunks]));
console.log(file, 28 + json.length + bytes, "bytes");
