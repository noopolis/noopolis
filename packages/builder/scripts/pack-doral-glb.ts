// Packs all Trump National Doral G20 GLB parts from g20-parts/ into public/doral-scene/ with
// EXT_meshopt_compression geometry and KHR_texture_basisu (KTX2) mipmapped textures, enforcing
// the < 12 MB first-view and < 60 MB total budgets. Also packs the Miami December HDRI + sky dome.
// Usage: node --conditions=noopolis-source packages/builder/scripts/pack-doral-glb.ts
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { prepareVehicle } from "./doral-vehicle-mesh.ts";
import { MeshoptDecoder, MeshoptEncoder, MeshoptSimplifier } from "meshoptimizer";
import { PARTS, type LodKey } from "./doral-pack-parts.ts";

const here = dirname(fileURLToPath(import.meta.url));
const builderRoot = resolve(here, "..");
// The built parts and the sky pictures lie outside the repo, like the sources of the Blender scripts.
const partsRoot = resolve(process.env["DORAL_PARTS"] ?? "");
const assetsRoot = resolve(process.env["DORAL_ASSETS"] ?? "");
const outRoot = join(builderRoot, "public/doral-scene");

interface MeshoptExt {
  buffer: number; byteOffset?: number; byteLength: number; byteStride: number; count: number; mode: string; filter?: string;
}
interface View {
  buffer: number; byteOffset?: number; byteLength: number; byteStride?: number; target?: number;
  extensions?: { EXT_meshopt_compression?: MeshoptExt; [k: string]: unknown };
}
interface Accessor {
  bufferView?: number; componentType: number; type: string; count: number;
  sparse?: { indices: { bufferView: number; componentType: number }; values: { bufferView: number } };
}
interface GltfTexture { source?: number; sampler?: number; extensions?: Record<string, unknown> }
interface GltfMaterial {
  pbrMetallicRoughness?: { baseColorTexture?: { index: number }; metallicRoughnessTexture?: { index: number } };
  normalTexture?: { index: number }; occlusionTexture?: { index: number }; emissiveTexture?: { index: number };
}
export interface Doc {
  buffers: { uri?: string; byteLength: number; extensions?: Record<string, unknown> }[];
  bufferViews: View[];
  accessors: Accessor[];
  meshes?: { primitives: { attributes: Record<string, number>; indices?: number; targets?: Record<string, number>[] }[] }[];
  images?: { bufferView: number; mimeType: string; name?: string }[];
  textures?: GltfTexture[]; materials?: GltfMaterial[];
  extensionsUsed?: string[]; extensionsRequired?: string[];
}

type Mode = "ATTRIBUTES" | "TRIANGLES" | "INDICES";
const componentBytes: Readonly<Record<number, number>> = { 5120: 1, 5121: 1, 5122: 2, 5123: 2, 5125: 4, 5126: 4 };
const widths: Readonly<Record<string, number>> = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 };
const bytesOf = (ct: number): number => componentBytes[ct] ?? 4;

// Cache KTX2 conversions across identical textures & sizes across all LODs/parts so packing is fast.
const ktx2Cache = new Map<string, Buffer>();
const scratch = mkdtempSync(join(tmpdir(), "doral-pack-"));

function encodeKtx2(raw: Buffer, mime: string, role: "srgb" | "linear" | "normal", maxPx: number): Buffer {
  const key = createHash("sha1").update(raw).update(`|${role}|${maxPx}`).digest("hex");
  const hit = ktx2Cache.get(key);
  if (hit) return hit;

  const ext = mime === "image/webp" ? ".webp" : mime === "image/jpeg" ? ".jpg" : ".png";
  const inFile = join(scratch, `${key}-in${ext}`);
  const pngFile = join(scratch, `${key}-scaled.png`);
  const ktxFile = join(scratch, `${key}.ktx2`);
  writeFileSync(inFile, raw);

  // Decode & cap max dimension to multiple of 4 (required for KTX2 block compression).
  const capPx = role === "srgb" ? maxPx : Math.min(maxPx, 512);
  const vf = `scale='min(${capPx},iw)':'min(${capPx},ih)':force_original_aspect_ratio=decrease:flags=lanczos,scale='max(4,floor(iw/4)*4)':'max(4,floor(ih/4)*4)':flags=lanczos`;
  execFileSync("ffmpeg", ["-v", "error", "-y", "-i", inFile, "-vf", vf, "-pix_fmt", "rgba", pngFile], { timeout: 30000 });

  const args = ["-max_threads", "4", "-ktx2", "-mipmap", "-mip_filter", "kaiser"];
  if (role === "normal") {
    args.push("-linear", "-normal_map", "-q", "180", "-comp_level", "1");
  } else if (role === "linear") {
    args.push("-linear", "-q", "165", "-comp_level", "1");
  } else {
    args.push("-q", "175", "-comp_level", "1");
  }
  args.push("-file", pngFile, "-output_file", ktxFile);
  execFileSync("basisu", args, { timeout: 60000, stdio: "ignore" });
  const out = readFileSync(ktxFile);
  rmSync(inFile, { force: true });
  rmSync(pngFile, { force: true });
  rmSync(ktxFile, { force: true });
  ktx2Cache.set(key, out);
  return out;
}

function textureImageIndex(tex: GltfTexture): number | undefined {
  if (typeof tex.source === "number") return tex.source;
  const webp = tex.extensions?.["EXT_texture_webp"] as { source?: number } | undefined;
  if (typeof webp?.source === "number") return webp.source;
  const basisu = tex.extensions?.["KHR_texture_basisu"] as { source?: number } | undefined;
  if (typeof basisu?.source === "number") return basisu.source;
  return undefined;
}

function packGlb(inputPath: string, outputPath: string, maxPx: number, vehicle?: LodKey): { inBytes: number; outBytes: number } {
  const bytes = readFileSync(inputPath);
  if (bytes.readUInt32LE(0) !== 0x46546c67) throw new Error("Not a GLB: " + inputPath);
  const jsonLen = bytes.readUInt32LE(12);
  const end = 20 + jsonLen;
  const doc = JSON.parse(bytes.toString("utf8", 20, end)) as Doc;
  const binLen = bytes.readUInt32LE(end);
  const bin = bytes.subarray(end + 8, end + 8 + binLen);

  if (vehicle) prepareVehicle(doc, bin, vehicle);
  // Classify each image's color space from material bindings.
  const imgRole = new Map<number, "srgb" | "linear" | "normal">();
  const markTex = (texIdx: number | undefined, role: "srgb" | "linear" | "normal"): void => {
    if (texIdx === undefined) return;
    const tex = doc.textures?.[texIdx];
    if (!tex) return;
    const imgIdx = textureImageIndex(tex);
    if (imgIdx === undefined) return;
    const prev = imgRole.get(imgIdx);
    if (!prev || role === "srgb") imgRole.set(imgIdx, role);
  };
  for (const mat of doc.materials ?? []) {
    markTex(mat.normalTexture?.index, "normal");
    markTex(mat.pbrMetallicRoughness?.metallicRoughnessTexture?.index, "linear");
    markTex(mat.occlusionTexture?.index, "linear");
    markTex(mat.pbrMetallicRoughness?.baseColorTexture?.index, "srgb");
    markTex(mat.emissiveTexture?.index, "srgb");
  }

  // Convert all embedded images to KTX2.
  const imageBuffers = new Map<number, Buffer>();
  const imageViewIndices = new Set<number>();
  (doc.images ?? []).forEach((img, idx) => {
    const view = doc.bufferViews[img.bufferView]!;
    imageViewIndices.add(img.bufferView);
    const raw = bin.subarray(view.byteOffset ?? 0, (view.byteOffset ?? 0) + view.byteLength);
    if (img.mimeType === "image/ktx2") {
      imageBuffers.set(idx, Buffer.from(raw));
      return;
    }
    const role = imgRole.get(idx) ?? "srgb";
    const ktx2 = encodeKtx2(Buffer.from(raw), img.mimeType, role, maxPx);
    imageBuffers.set(idx, ktx2);
    img.mimeType = "image/ktx2";
  });

  // Update texture descriptors to KHR_texture_basisu.
  let hasKtx2 = false;
  for (const tex of doc.textures ?? []) {
    const imgIdx = textureImageIndex(tex);
    if (imgIdx === undefined) continue;
    if (doc.images?.[imgIdx]?.mimeType === "image/ktx2") {
      hasKtx2 = true;
      const exts = { ...(tex.extensions ?? {}) };
      delete exts["EXT_texture_webp"];
      exts["KHR_texture_basisu"] = { source: imgIdx };
      tex.extensions = exts;
      delete tex.source;
    }
  }

  // Determine geometry buffer view roles for Meshopt encoding.
  const roles = new Map<number, [Mode, number] | "raw">();
  const floats = new Map<number, boolean>();
  const setRole = (v: number | undefined, val: [Mode, number]): void => { if (v !== undefined && !roles.has(v)) roles.set(v, val); };
  const markFloat = (v: number | undefined, acc: Accessor): void => {
    if (v === undefined) return;
    floats.set(v, (floats.get(v) ?? true) && acc.componentType === 5126 && acc.type !== "MAT4");
  };
  const triangles = new Set((doc.meshes ?? []).flatMap((m) => m.primitives.map((p) => p.indices)).filter((x): x is number => x !== undefined));
  doc.accessors.forEach((acc, i) => {
    const size = bytesOf(acc.componentType) * (widths[acc.type] ?? 1);
    if (triangles.has(i)) setRole(acc.bufferView, ["TRIANGLES", size]);
    else if (acc.bufferView !== undefined) setRole(acc.bufferView, ["ATTRIBUTES", doc.bufferViews[acc.bufferView]!.byteStride ?? size]);
    if (!triangles.has(i)) markFloat(acc.bufferView, acc);
    if (acc.sparse) {
      setRole(acc.sparse.indices.bufferView, ["INDICES", bytesOf(acc.sparse.indices.componentType)]);
      setRole(acc.sparse.values.bufferView, ["ATTRIBUTES", size]);
      markFloat(acc.sparse.values.bufferView, acc);
    }
  });
  for (const vIdx of imageViewIndices) roles.set(vIdx, "raw");
  // Kerb stones and road lines lie millimetres apart over 70 m: small shapes of the arrival part keep 2 mm instead of 3 cm.
  const fine = new Set(!/doral-arrival-/.test(inputPath) ? [] : (doc.meshes ?? []).flatMap((m) => m.primitives.map((p) => doc.accessors[p.attributes["POSITION"]!]!))
    .filter((acc) => acc.count < 3000).map((acc) => acc.bufferView));

  const chunks: Buffer[] = [];
  let packed = 0;
  let fallback = 0;
  let hasMeshopt = false;
  const append = (data: Uint8Array): number => {
    const at = packed;
    const pad = (4 - (data.length % 4)) % 4;
    chunks.push(Buffer.from(data), Buffer.alloc(pad));
    packed += data.length + pad;
    return at;
  };

  doc.bufferViews.forEach((view, vIdx) => {
    const existingExt = view.extensions?.EXT_meshopt_compression;
    const imgIdx = doc.images?.findIndex((e) => e.bufferView === vIdx) ?? -1;
    let data: Uint8Array;
    if (existingExt) {
      const off = existingExt.byteOffset ?? 0;
      const coded = bin.subarray(off, off + existingExt.byteLength);
      const raw = new Uint8Array(existingExt.count * existingExt.byteStride);
      MeshoptDecoder.decodeGltfBuffer(
        raw,
        existingExt.count,
        existingExt.byteStride,
        coded,
        existingExt.mode as Mode,
        existingExt.filter as "NONE" | "OCTAHEDRAL" | "QUATERNION" | "EXPONENTIAL" | undefined,
      );
      data = raw;
      delete view.extensions!.EXT_meshopt_compression;
      if (Object.keys(view.extensions!).length === 0) delete view.extensions;
    } else {
      data = imgIdx >= 0 ? imageBuffers.get(imgIdx)! : bin.subarray(view.byteOffset ?? 0, (view.byteOffset ?? 0) + view.byteLength);
    }

    const kind = roles.get(vIdx) ?? "raw";
    const [mode, stride] = kind === "raw" ? [undefined, 1] : kind;
    const codable = Boolean(mode && data.byteLength % stride === 0 && (mode !== "ATTRIBUTES" || (stride % 4 === 0 && stride <= 256)));
    if (!codable || !mode) {
      view.buffer = 0;
      view.byteOffset = append(data);
      view.byteLength = data.byteLength;
      return;
    }

    hasMeshopt = true;
    const count = data.byteLength / stride;
    const filter = mode === "ATTRIBUTES" && floats.get(vIdx);
    const source = filter
      ? MeshoptEncoder.encodeFilterExp(new Float32Array(data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength)), count, stride, fine.has(vIdx) ? 16 : 12, "SharedVector")
      : data;
    const coded = MeshoptEncoder.encodeGltfBuffer(source, count, stride, mode, 0);
    view.buffer = 1;
    view.byteOffset = fallback;
    view.byteLength = data.byteLength;
    fallback += view.byteLength + ((4 - (view.byteLength % 4)) % 4);
    view.extensions = {
      ...(view.extensions ?? {}),
      EXT_meshopt_compression: {
        buffer: 0, byteOffset: append(coded), byteLength: coded.length, byteStride: stride, count, mode,
        ...(filter ? { filter: "EXPONENTIAL" } : {}),
      },
    };
  });

  const used = new Set((doc.extensionsUsed ?? []).filter((e) => e !== "EXT_texture_webp"));
  const req = new Set((doc.extensionsRequired ?? []).filter((e) => e !== "EXT_texture_webp"));
  if (hasMeshopt) { used.add("EXT_meshopt_compression"); req.add("EXT_meshopt_compression"); }
  if (hasKtx2) { used.add("KHR_texture_basisu"); req.add("KHR_texture_basisu"); }
  doc.extensionsUsed = [...used];
  doc.extensionsRequired = [...req];
  doc.buffers = hasMeshopt
    ? [{ byteLength: packed }, { byteLength: fallback, extensions: { EXT_meshopt_compression: { fallback: true } } }]
    : [{ byteLength: packed }];

  const json = Buffer.from(JSON.stringify(doc));
  const jsonPad = Buffer.alloc((4 - (json.length % 4)) % 4, 32);
  const text = Buffer.concat([json, jsonPad]);
  const words = (...vals: number[]): Buffer => {
    const b = Buffer.alloc(vals.length * 4);
    vals.forEach((v, i) => b.writeUInt32LE(v, i * 4));
    return b;
  };
  const out = Buffer.concat([
    words(0x46546c67, 2, 28 + text.length + packed, text.length, 0x4e4f534a),
    text,
    words(packed, 0x004e4942),
    ...chunks,
  ]);
  mkdirSync(dirname(outputPath), { recursive: true });
  writeFileSync(outputPath, out);
  return { inBytes: bytes.length, outBytes: out.length };
}

function packSkyTextures(): { domeBytes: number; iblBytes: number } {
  const hdri = join(assetsRoot, "hdri/kloofendal_38d_partly_cloudy_puresky_2k.exr");
  const iblHdri = join(assetsRoot, "hdri/kloofendal_43d_clear_puresky_2k.exr");
  if (!existsSync(hdri)) throw new Error("Missing HDRI: " + hdri);

  // 1. Deep Miami December partly-cloudy sky dome as 2048x1024 mipmapped KTX2 + compact 256x128 half-float light.
  const domePng = join(scratch, "miami-sky-dome.png");
  const domeOut = join(outRoot, "miami-sky-dome.ktx2");
  const lightOut = join(outRoot, "miami-sky-light.bin");
  const py = `
import bpy, numpy as np
img = bpy.data.images.load(${JSON.stringify(hdri)})
w, h = img.size
px = np.array(img.pixels[:], dtype=np.float32).reshape(h, w, 4)
rgb = np.maximum(px[:, :, :3], 0.0)
# Deep Miami December azure sky with crisp soft coastal cumulus clouds (never washed pastel)
rgb[:, :, 0] *= 0.84
rgb[:, :, 1] *= 0.93
rgb[:, :, 2] *= 1.16
mapped = (rgb * 0.78) / (1.0 + rgb * 0.56)
srgb = np.where(mapped <= 0.0031308, mapped * 12.92, 1.055 * np.power(np.clip(mapped, 0.0, 1.0), 1.0 / 2.4) - 0.055)
out = np.ones((h, w, 4), dtype=np.float32)
out[:, :, :3] = np.clip(srgb, 0.0, 1.0)
dome = bpy.data.images.new("dome", width=w, height=h, alpha=False)
dome.pixels.foreach_set(out.ravel())
dome.filepath_raw = ${JSON.stringify(domePng)}
dome.file_format = 'PNG'
dome.save()
# The clear sky as 256x128 plain half floats, red, green and blue, the lowest row first
ibl = bpy.data.images.load(${JSON.stringify(iblHdri)})
ibl.scale(256, 128)
np.array(ibl.pixels[:], dtype=np.float32).reshape(-1, 4)[:, :3].astype('<f2').tofile(${JSON.stringify(lightOut)})
`;
  execFileSync("blender", ["--background", "--factory-startup", "--python-expr", py], { timeout: 60000, stdio: "ignore" });
  execFileSync("basisu", [
    "-ktx2", "-q", "210", "-comp_level", "2", "-mipmap", "-mip_filter", "kaiser",
    "-file", domePng, "-output_file", domeOut,
  ], { timeout: 60000, stdio: "ignore" });

  return { domeBytes: statSync(domeOut).size, iblBytes: statSync(lightOut).size };
}

async function main(): Promise<void> {
  await Promise.all([MeshoptEncoder.ready, MeshoptDecoder.ready, MeshoptSimplifier.ready]);
  mkdirSync(outRoot, { recursive: true });

  const force = process.argv.includes("--force");
  const manifest: {
    version: number;
    sky: { dome: string; domeBytes: number; ibl: string; iblBytes: number };
    firstViewBytes: number;
    totalBytes: number;
    parts: Record<string, { firstView?: LodKey; lods: Partial<Record<LodKey, { file: string; bytes: number }>> }>;
  } = {
    version: 1,
    sky: { dome: "miami-sky-dome.ktx2", domeBytes: 0, ibl: "miami-sky-light.bin", iblBytes: 0 },
    firstViewBytes: 0,
    totalBytes: 0,
    parts: {},
  };

  const domeExists = existsSync(join(outRoot, "miami-sky-dome.ktx2")) && existsSync(join(outRoot, "miami-sky-light.bin"));
  const sky = !force && domeExists
    ? { domeBytes: statSync(join(outRoot, "miami-sky-dome.ktx2")).size, iblBytes: statSync(join(outRoot, "miami-sky-light.bin")).size }
    : packSkyTextures();
  manifest.sky.domeBytes = sky.domeBytes;
  manifest.sky.iblBytes = sky.iblBytes;
  manifest.firstViewBytes += sky.domeBytes + sky.iblBytes;
  manifest.totalBytes += sky.domeBytes + sky.iblBytes;

  let rawTotal = 0;
  for (const part of PARTS) {
    const lods: Partial<Record<LodKey, { file: string; bytes: number }>> = {};
    for (const lod of ["near", "mid", "far"] as const) {
      const rel = part.files[lod];
      if (!rel) continue;
      const src = join(partsRoot, rel);
      if (!existsSync(src)) { console.warn("Skipping missing:", src); continue; }
      const maxPx = lod === "near" ? (part.nearMaxPx ?? 1024) : lod === "mid" ? (part.midMaxPx ?? 512) : (part.farMaxPx ?? 256);
      const outRel = `${part.id}-${lod}.glb`;
      const outPath = join(outRoot, outRel);
      let inBytes = statSync(src).size;
      let outBytes: number;
      if (!force && existsSync(outPath) && statSync(outPath).mtimeMs >= statSync(src).mtimeMs) {
        outBytes = statSync(outPath).size;
      } else {
        const res = packGlb(src, outPath, maxPx, part.vehicle ? lod : undefined);
        inBytes = res.inBytes;
        outBytes = res.outBytes;
      }
      rawTotal += inBytes;
      manifest.totalBytes += outBytes;
      lods[lod] = { file: outRel, bytes: outBytes };
      console.log(`  ${outRel.padEnd(36)} ${(inBytes / 1024).toFixed(0).padStart(5)}KB -> ${(outBytes / 1024).toFixed(0).padStart(5)}KB`);
    }
    if (part.firstView) {
      const firstLod = lods[part.firstView] ?? lods.near ?? lods.mid ?? lods.far;
      if (firstLod) manifest.firstViewBytes += firstLod.bytes;
    }
    manifest.parts[part.id] = { ...(part.firstView ? { firstView: part.firstView } : {}), lods };
  }

  writeFileSync(join(outRoot, "manifest.json"), JSON.stringify(manifest, null, 2) + "\n");
  rmSync(scratch, { recursive: true, force: true });

  const fvMB = manifest.firstViewBytes / (1024 * 1024);
  const totMB = manifest.totalBytes / (1024 * 1024);
  const rawMB = rawTotal / (1024 * 1024);
  console.log(`\nPACKED SUMMARY: raw=${rawMB.toFixed(2)} MB -> total=${totMB.toFixed(2)} MB (budget <60 MB), firstView=${fvMB.toFixed(2)} MB (budget <12 MB)`);
  if (fvMB >= 12) throw new Error(`First view exceeds 12 MB budget: ${fvMB.toFixed(2)} MB`);
  if (totMB >= 60) throw new Error(`Total exceeds 60 MB budget: ${totMB.toFixed(2)} MB`);
}

main().catch((err) => {
  rmSync(scratch, { recursive: true, force: true });
  console.error(err);
  process.exit(1);
});
