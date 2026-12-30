// Turns the pictures of an authored venue model into compressed card textures (KTX2 with mipmaps), geometry untouched.
// Light pictures, flags, signs and the painted wall take the high quality mode, small surface scans the compact one.
// Usage: node --conditions=noopolis-source packages/builder/scripts/pack-venue-ktx2.ts <in.glb> <out.glb>
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

interface View { buffer: number; byteOffset?: number; byteLength: number; extensions?: { EXT_meshopt_compression?: { buffer: number; byteOffset?: number; byteLength: number } } }
interface Picture { bufferView: number; mimeType: string; name?: string }
interface Doc {
  buffers: { byteLength: number }[];
  bufferViews: View[];
  images?: Picture[];
  textures?: { source?: number; extensions?: Record<string, { source?: number }> }[];
  materials?: { normalTexture?: { index: number }; pbrMetallicRoughness?: { metallicRoughnessTexture?: { index: number } }; occlusionTexture?: { index: number } }[];
  extensionsUsed?: string[];
  extensionsRequired?: string[];
}

const FINE = /_lm_|LmGi|flag|nameplate|backdrop|column|screen|carpet|walnut/i;
const scratch = mkdtempSync(join(tmpdir(), "venue-pack-"));

function encode(raw: Buffer, role: "color" | "data" | "normal", fine: boolean): Buffer {
  const [source, png, out] = ["in", "in.png", "out.ktx2"].map((name) => join(scratch, name)) as [string, string, string];
  writeFileSync(source, raw);
  execFileSync("ffmpeg", ["-v", "error", "-y", "-i", source, "-vf", "scale='max(4,floor(iw/4)*4)':'max(4,floor(ih/4)*4)':flags=lanczos", "-pix_fmt", "rgba", png], { timeout: 60000 });
  execFileSync("basisu", [
    "-ktx2", "-mipmap", "-mip_filter", "kaiser",
    ...(fine ? ["-uastc", "-uastc_level", "2", "-uastc_rdo_l", "0.5"] : ["-q", "200", "-comp_level", "2"]),
    ...(role === "color" ? [] : ["-linear"]), ...(role === "normal" && !fine ? ["-normal_map"] : []),
    "-file", png, "-output_file", out,
  ], { timeout: 300000, stdio: "ignore" });
  return readFileSync(out);
}

function pack(input: string, output: string): void {
  const file = readFileSync(input);
  const end = 20 + file.readUInt32LE(12);
  const doc = JSON.parse(file.toString("utf8", 20, end)) as Doc;
  const bin = file.subarray(end + 8);
  const sourceOf = (index: number | undefined): number | undefined => {
    const texture = index === undefined ? undefined : doc.textures?.[index];
    return texture?.source ?? Object.values(texture?.extensions ?? {})[0]?.source;
  };
  const roles = new Map<number | undefined, "data" | "normal">();
  for (const material of doc.materials ?? []) {
    roles.set(sourceOf(material.normalTexture?.index), "normal");
    roles.set(sourceOf(material.pbrMetallicRoughness?.metallicRoughnessTexture?.index), "data");
    roles.set(sourceOf(material.occlusionTexture?.index), "data");
  }
  const pictures = new Map((doc.images ?? []).map((image, i) => [image.bufferView, { image, role: roles.get(i) ?? "color" as const }]));
  for (const texture of doc.textures ?? []) {
    const source = texture.source ?? Object.values(texture.extensions ?? {})[0]?.source;
    if (source === undefined) continue;
    delete texture.source;
    texture.extensions = { KHR_texture_basisu: { source } };
  }

  const chunks: Buffer[] = [];
  let size = 0;
  doc.bufferViews.forEach((view, i) => {
    const home = view.extensions?.EXT_meshopt_compression ?? view;
    const from = home.byteOffset ?? 0;
    const picture = pictures.get(i);
    let data: Buffer = bin.subarray(from, from + home.byteLength);
    if (picture) {
      data = encode(data, picture.role, FINE.test(picture.image.name ?? ""));
      picture.image.mimeType = "image/ktx2";
    }
    home.buffer = 0;
    home.byteOffset = size;
    home.byteLength = data.length;
    const padded = Buffer.concat([data, Buffer.alloc((4 - (data.length % 4)) % 4)]);
    chunks.push(padded);
    size += padded.length;
  });
  doc.buffers[0]!.byteLength = size;
  const swap = (names: string[] | undefined): string[] => [...new Set([...(names ?? []).filter((name) => name !== "EXT_texture_webp"), "KHR_texture_basisu"])];
  doc.extensionsUsed = swap(doc.extensionsUsed);
  doc.extensionsRequired = swap(doc.extensionsRequired);

  const text = Buffer.from(JSON.stringify(doc));
  const json = Buffer.concat([text, Buffer.alloc((4 - (text.length % 4)) % 4, 32)]);
  const words = (...values: number[]): Buffer => Buffer.from(new Uint32Array(values).buffer);
  const out = Buffer.concat([words(0x46546c67, 2, 28 + json.length + size, json.length, 0x4e4f534a), json, words(size, 0x004e4942), ...chunks]);
  writeFileSync(output, out);
  console.log(`${output.split("/").at(-1)}: ${(file.length / 1e6).toFixed(2)} MB -> ${(out.length / 1e6).toFixed(2)} MB, ${pictures.size} pictures`);
}

const [input, output] = process.argv.slice(2);
if (!input || !output) throw new Error("Usage: pack-venue-ktx2.ts <in.glb> <out.glb>");
try { pack(input, output); } finally { rmSync(scratch, { recursive: true, force: true }); }
