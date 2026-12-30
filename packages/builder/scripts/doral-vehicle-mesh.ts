// Derive each range from the same indexed body. A grille, wheel or glass seam must
// keep its outline even if that means retaining more faces than the target.
import { MeshoptEncoder, MeshoptSimplifier } from "meshoptimizer";
import type { Doc } from "./doral-glb-types.ts";
import type { LodKey } from "./doral-pack-parts.ts";

const SURFACES = /contactshadow|paint_black|^mat_body|tyre|tire|window|glass|windshield|chrome|mirror/i;

function surface(name: string): string {
  const role = name.match(SURFACES)?.[0].toLowerCase();
  return role === "contactshadow" ? "Mat_ContactShadow" : role ?? "trim";
}

export function prepareVehicle(doc: Doc, bin: Buffer, lod: LodKey): void {
  // Retain just the semantic surface tags used by the renderer.
  for (const [key, list] of Object.entries(doc)) {
    if (!Array.isArray(list)) continue;
    for (const item of list as { name?: string; extras?: object }[]) {
      if (!item || typeof item !== "object") continue;
      delete item.extras;
      if (key === "materials") item.name = surface(item.name ?? "");
      else delete item.name;
    }
  }
  Object.assign(doc, { asset: { version: "2.0" } });
  const parts = (doc.meshes ?? []).flatMap(m => m.primitives);
  const uses = new Map<number, number>();
  for (const part of parts) {
    for (const id of [part.indices, ...Object.values(part.attributes)]) {
      if (id !== undefined) uses.set(id, (uses.get(id) ?? 0) + 1);
    }
  }
  const view = (idx: number) => doc.bufferViews[doc.accessors[idx]!.bufferView!]!;
  const floats = (idx: number): Float32Array => {
    const v = view(idx);
    if (v.byteStride || doc.accessors[idx]!.componentType !== 5126) throw new Error("Expected packed float attributes");
    return new Float32Array(bin.buffer, bin.byteOffset + (v.byteOffset ?? 0), v.byteLength / 4);
  };

  for (const { indices, attributes } of parts) {
    const channels = Object.values(attributes);
    // Shared streams (notably repeated wheels) already save space. Keep them intact.
    if (indices === undefined || [indices, ...channels].some(i => uses.get(i)! > 1)) continue;
    const acc = doc.accessors[indices]!, v = view(indices);
    if (acc.componentType !== 5123 || v.byteStride) throw new Error("Expected packed short indices");
    const original = new Uint16Array(bin.buffer, bin.byteOffset + (v.byteOffset ?? 0), acc.count);
    let faces: Uint32Array = Uint32Array.from(original);
    if (lod !== "near" && faces.length > 120) {
      const [reduced] = MeshoptSimplifier.simplifyWithAttributes(
        faces, floats(attributes["POSITION"]!), 3, floats(attributes["NORMAL"]!), 3,
        [0.025, 0.025, 0.025], null, 120, lod === "mid" ? 0.0015 : 0.004, ["LockBorder"],
      );
      faces = reduced;
    }
    const [order, count] = MeshoptEncoder.reorderMesh(faces, true, true);
    original.set(faces);
    acc.count = faces.length;
    v.byteLength = faces.length * 2;
    for (const id of channels) {
      const a = doc.accessors[id]!, data = floats(id), width = data.length / a.count;
      const source = data.slice();
      for (let i = 0; i < order.length; i++) {
        const to = order[i]!;
        if (to < count) data.set(source.subarray(i * width, (i + 1) * width), to * width);
      }
      a.count = count;
      view(id).byteLength = count * width * 4;
    }
  }
}
