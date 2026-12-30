// Packs the live G20 Plenary Hall (venue-plenary-hall-{near,mid,far}.glb from g20-venue v5) into
// packages/builder/public/doral-plenary/ with EXT_meshopt_compression + KHR_texture_basisu (KTX2)
// so Builder streams the ballroom lazily at 60 FPS with zero impact on Entrance/Welcome budgets.
// Usage: node --conditions=noopolis-source packages/builder/scripts/pack-plenary-hall.ts
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { MeshoptDecoder, MeshoptEncoder } from "meshoptimizer";

const here = dirname(fileURLToPath(import.meta.url));
const builderRoot = resolve(here, "..");
const srcDir = join(process.env.DORAL_PARTS ?? "", "venue-plenary-hall");
const outDir = join(builderRoot, "public/doral-plenary");

type LodKey = "near" | "mid" | "far";
type Mode = "ATTRIBUTES" | "TRIANGLES" | "INDICES";
const componentBytes: Readonly<Record<number, number>> = { 5120: 1, 5121: 1, 5122: 2, 5123: 2, 5125: 4, 5126: 4 };
const widths: Readonly<Record<string, number>> = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 };
const bytesOf = (ct: number): number => componentBytes[ct] ?? 4;

const ktx2Cache = new Map<string, Buffer>();
const scratch = mkdtempSync(join(tmpdir(), "plenary-pack-"));

function encodeKtx2(raw: Buffer, mime: string, role: "srgb" | "linear" | "normal", maxPx: number): Buffer {
  const key = createHash("sha1").update(raw).update(`|${role}|${maxPx}`).digest("hex");
  const hit = ktx2Cache.get(key);
  if (hit) return hit;

  const ext = mime === "image/webp" ? ".webp" : mime === "image/jpeg" ? ".jpg" : ".png";
  const inFile = join(scratch, `${key}-in${ext}`);
  const pngFile = join(scratch, `${key}-out.png`);
  const ktxFile = join(scratch, `${key}.ktx2`);
  writeFileSync(inFile, raw);

  const capPx = role === "srgb" ? maxPx : Math.min(maxPx, 512);
  const vf = `scale='min(${capPx},iw)':'min(${capPx},ih)':force_original_aspect_ratio=decrease:flags=lanczos,scale='max(4,floor(iw/4)*4)':'max(4,floor(ih/4)*4)':flags=lanczos`;
  execFileSync("ffmpeg", ["-v", "error", "-y", "-i", inFile, "-vf", vf, "-pix_fmt", "rgba", pngFile], { timeout: 30000 });

  const args = ["-ktx2", "-mipmap", "-mip_filter", "kaiser"];
  if (role === "normal") args.push("-linear", "-normal_map", "-q", "180", "-comp_level", "1");
  else if (role === "linear") args.push("-linear", "-q", "165", "-comp_level", "1");
  else args.push("-q", "185", "-comp_level", "1");
  args.push("-file", pngFile, "-output_file", ktxFile);
  execFileSync("basisu", args, { timeout: 60000, stdio: "ignore" });
  const out = readFileSync(ktxFile);
  rmSync(inFile, { force: true });
  rmSync(pngFile, { force: true });
  rmSync(ktxFile, { force: true });
  ktx2Cache.set(key, out);
  return out;
}

function texImg(tex: { source?: number; extensions?: Record<string, unknown> }): number | undefined {
  if (typeof tex.source === "number") return tex.source;
  const webp = tex.extensions?.["EXT_texture_webp"] as { source?: number } | undefined;
  if (typeof webp?.source === "number") return webp.source;
  const basisu = tex.extensions?.["KHR_texture_basisu"] as { source?: number } | undefined;
  return typeof basisu?.source === "number" ? basisu.source : undefined;
}

function packGlb(inputPath: string, outputPath: string, maxPx: number): { inBytes: number; outBytes: number } {
  const bytes = readFileSync(inputPath);
  const jsonLen = bytes.readUInt32LE(12);
  const end = 20 + jsonLen;
  const doc = JSON.parse(bytes.toString("utf8", 20, end)) as {
    buffers: { byteLength: number; extensions?: Record<string, unknown> }[];
    bufferViews: { buffer: number; byteOffset?: number; byteLength: number; byteStride?: number; extensions?: Record<string, unknown> }[];
    accessors: { bufferView?: number; componentType: number; type: string }[];
    meshes?: { primitives: { indices?: number }[] }[];
    images?: { bufferView: number; mimeType: string }[];
    textures?: { source?: number; extensions?: Record<string, unknown> }[];
    materials?: {
      pbrMetallicRoughness?: { baseColorTexture?: { index: number }; metallicRoughnessTexture?: { index: number } };
      normalTexture?: { index: number };
      occlusionTexture?: { index: number };
      emissiveTexture?: { index: number };
    }[];
    extensionsUsed?: string[];
    extensionsRequired?: string[];
  };
  const binLen = bytes.readUInt32LE(end);
  const bin = bytes.subarray(end + 8, end + 8 + binLen);

  const imgRole = new Map<number, "srgb" | "linear" | "normal">();
  const mark = (ti: number | undefined, role: "srgb" | "linear" | "normal"): void => {
    if (ti === undefined) return;
    const t = doc.textures?.[ti];
    if (!t) return;
    const ii = texImg(t);
    if (ii === undefined) return;
    if (!imgRole.has(ii) || role === "srgb") imgRole.set(ii, role);
  };
  for (const m of doc.materials ?? []) {
    mark(m.normalTexture?.index, "normal");
    mark(m.pbrMetallicRoughness?.metallicRoughnessTexture?.index, "linear");
    mark(m.occlusionTexture?.index, "linear");
    mark(m.pbrMetallicRoughness?.baseColorTexture?.index, "srgb");
    mark(m.emissiveTexture?.index, "srgb");
  }

  const imageBuffers = new Map<number, Buffer>();
  const imageViews = new Set<number>();
  (doc.images ?? []).forEach((img, idx) => {
    const view = doc.bufferViews[img.bufferView]!;
    imageViews.add(img.bufferView);
    const raw = bin.subarray(view.byteOffset ?? 0, (view.byteOffset ?? 0) + view.byteLength);
    if (img.mimeType === "image/ktx2") {
      imageBuffers.set(idx, Buffer.from(raw));
      return;
    }
    imageBuffers.set(idx, encodeKtx2(Buffer.from(raw), img.mimeType, imgRole.get(idx) ?? "srgb", maxPx));
    img.mimeType = "image/ktx2";
  });

  let hasKtx2 = false;
  for (const t of doc.textures ?? []) {
    const ii = texImg(t);
    if (ii !== undefined && doc.images?.[ii]?.mimeType === "image/ktx2") {
      hasKtx2 = true;
      const exts = { ...(t.extensions ?? {}) };
      delete exts["EXT_texture_webp"];
      exts["KHR_texture_basisu"] = { source: ii };
      t.extensions = exts;
      delete t.source;
    }
  }

  const roles = new Map<number, [Mode, number] | "raw">();
  const floats = new Map<number, boolean>();
  const triangles = new Set((doc.meshes ?? []).flatMap((m) => m.primitives.map((p) => p.indices)).filter((x): x is number => x !== undefined));
  doc.accessors.forEach((acc, i) => {
    if (acc.bufferView === undefined) return;
    const size = bytesOf(acc.componentType) * (widths[acc.type] ?? 1);
    if (!roles.has(acc.bufferView)) {
      roles.set(acc.bufferView, triangles.has(i) ? ["TRIANGLES", size] : ["ATTRIBUTES", doc.bufferViews[acc.bufferView]!.byteStride ?? size]);
    }
    if (!triangles.has(i)) {
      floats.set(acc.bufferView, (floats.get(acc.bufferView) ?? true) && acc.componentType === 5126 && acc.type !== "MAT4");
    }
  });
  for (const iv of imageViews) roles.set(iv, "raw");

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
    const existing = view.extensions?.["EXT_meshopt_compression"] as {
      byteOffset?: number; byteLength: number; byteStride: number; count: number; mode: Mode; filter?: string;
    } | undefined;
    const imgIdx = doc.images?.findIndex((e) => e.bufferView === vIdx) ?? -1;
    let data: Uint8Array;
    if (existing) {
      const off = existing.byteOffset ?? 0;
      const raw = new Uint8Array(existing.count * existing.byteStride);
      MeshoptDecoder.decodeGltfBuffer(
        raw, existing.count, existing.byteStride, bin.subarray(off, off + existing.byteLength),
        existing.mode, existing.filter as "NONE" | "OCTAHEDRAL" | "QUATERNION" | "EXPONENTIAL" | undefined,
      );
      data = raw;
      delete view.extensions!["EXT_meshopt_compression"];
      if (Object.keys(view.extensions!).length === 0) delete view.extensions;
    } else {
      data = imgIdx >= 0 ? imageBuffers.get(imgIdx)! : bin.subarray(view.byteOffset ?? 0, (view.byteOffset ?? 0) + view.byteLength);
    }

    const kind = roles.get(vIdx) ?? "raw";
    const [mode, stride] = kind === "raw" ? [undefined, 1] : kind;
    const codable = Boolean(
      mode && data.byteLength > 0 && data.byteLength % stride === 0
      && (mode === "ATTRIBUTES" ? (stride % 4 === 0 && stride <= 256) : (stride === 2 || stride === 4)),
    );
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
      ? MeshoptEncoder.encodeFilterExp(new Float32Array(data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength)), count, stride, 12, "SharedVector")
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
  const text = Buffer.concat([json, Buffer.alloc((4 - (json.length % 4)) % 4, 32)]);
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

async function main(): Promise<void> {
  await Promise.all([MeshoptEncoder.ready, MeshoptDecoder.ready]);
  mkdirSync(outDir, { recursive: true });
  const lods: Record<LodKey, { file: string; bytes: number }> = { near: { file: "", bytes: 0 }, mid: { file: "", bytes: 0 }, far: { file: "", bytes: 0 } };
  const caps: Record<LodKey, number> = { near: 1024, mid: 512, far: 256 };
  let total = 0;
  for (const lod of ["near", "mid", "far"] as const) {
    const src = join(srcDir, `venue-plenary-hall-${lod}.glb`);
    const file = `plenary-${lod}.glb`;
    const { inBytes, outBytes } = packGlb(src, join(outDir, file), caps[lod]);
    lods[lod] = { file, bytes: outBytes };
    total += outBytes;
    console.log(`  ${file.padEnd(18)} ${(inBytes / 1024).toFixed(0).padStart(5)}KB -> ${(outBytes / 1024).toFixed(0).padStart(5)}KB`);
  }
  writeFileSync(join(outDir, "manifest.json"), JSON.stringify({ version: 1, totalBytes: total, lods }, null, 2) + "\n");
  rmSync(scratch, { recursive: true, force: true });
  console.log(`PLENARY PACKED: total=${(total / 1048576).toFixed(2)} MB`);
}

main().catch((err) => {
  rmSync(scratch, { recursive: true, force: true });
  console.error(err);
  process.exit(1);
});
