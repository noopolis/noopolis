// A body panel can lose interior triangles at distance, but no open edge can move.
// Compare actual decoded corners, independent of vertex or triangle order.
import { readFileSync } from "node:fs";
import { MeshoptDecoder } from "meshoptimizer";
import { expect, test } from "vitest";

interface Stream {
  byteOffset: number; byteLength: number; count: number; byteStride: number;
  mode: "ATTRIBUTES" | "TRIANGLES"; filter?: "EXPONENTIAL";
}
interface Vehicle {
  meshes: { primitives: { indices: number; attributes: { POSITION: number }; material: number }[] }[];
  materials: { name: string }[];
  accessors: { bufferView: number }[];
  bufferViews: { extensions: { EXT_meshopt_compression: Stream } }[];
  nodes: object[];
}

function readBody(part: string, level: string) {
  const b = readFileSync(new URL(`../../../../public/doral-scene/${part}-${level}.glb`, import.meta.url));
  const end = b.readUInt32LE(12) + 20;
  const doc = JSON.parse(b.toString("utf8", 20, end)) as Vehicle;
  const decode = (id: number) => {
    const view = doc.bufferViews[doc.accessors[id]!.bufferView!]!.extensions.EXT_meshopt_compression;
    const raw = new Uint8Array(view.count * view.byteStride);
    const start = end + 8 + view.byteOffset;
    MeshoptDecoder.decodeGltfBuffer(raw, view.count, view.byteStride, b.subarray(start, start + view.byteLength), view.mode, view.filter);
    return raw.buffer;
  };
  const panels = doc.meshes.flatMap(m => m.primitives).map(p => {
    const vertices = new Float32Array(decode(p.attributes.POSITION)), faces = new Uint16Array(decode(p.indices));
    const edges = new Set<number>();
    for (let i = 0; i < faces.length; i++) {
      const a = faces[i]!, b = faces[i % 3 === 2 ? i - 2 : i + 1]!;
      if (3 * a >= vertices.length) throw new Error("Missing vehicle vertex");
      const key = Math.min(a, b) * 65536 + Math.max(a, b);
      if (!edges.delete(key)) edges.add(key);
    }
    const at = (i: number) => vertices.subarray(i * 3, i * 3 + 3).join();
    // UV seams split a corner into several indices. Opposite sides at identical
    // positions are still joined, so cancel them before comparing open edges.
    const open = new Set<string>();
    for (const edge of edges) {
      const a = at(edge >>> 16), b = at(edge & 65535);
      const key = [a, b].sort().join("/");
      if (a !== b && !open.delete(key)) open.add(key);
    }
    const rim = Array.from(open).sort();
    return { material: p.material, rim };
  });
  return { panels, nodes: doc.nodes, materials: doc.materials };
}

for (const part of ["suv-black", "sedan-black", "golf-cart", "limousine", "escort-suv"]) {
  test(`${part} keeps every panel seam and finish at both changes of range`, async () => {
    await MeshoptDecoder.ready;
    const body = readBody(part, "near");
    expect(body.panels.length).toBeGreaterThan(10);
    for (const mat of body.materials) expect(mat.name).toMatch(/^(?:Mat_ContactShadow|paint_black|mat_body|tyre|tire|window|glass|windshield|chrome|mirror|trim)$/);
    for (const level of ["mid", "far"]) {
      const next = readBody(part, level);
      expect(next.nodes).toEqual(body.nodes);
      expect(next.materials).toEqual(body.materials);
      expect(next.panels.length).toEqual(body.panels.length);
      next.panels.forEach((p, i) => expect(p, `${level} panel ${i}`).toEqual(body.panels[i]));
    }
  });
}
