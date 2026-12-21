// Bakes the 24-layer 256x256 mipmapped compressed ancient paintings KTX2 texture array
// from verified Public Domain / CC0 / CC BY / CC BY-SA Wikimedia Commons images plus procedural Pompeian styles.
// Derived asset packages/builder/src/worlds/shared/three/ancient-paintings.ktx2 is licensed CC BY-SA 3.0
// (https://creativecommons.org/licenses/by-sa/3.0/) due to layer 12 (Sailko, CC BY-SA 3.0; changes: crop, KTX2 layer 12).
// Usage: node --conditions=noopolis-source packages/builder/scripts/bake-ancient-paintings.ts
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { PNG } from "pngjs";
import { ATLAS_SIZE, Canvas, addPlasterGrain, type Rgb } from "./bake-ancient-paintings-canvas.ts";
import {
  paintNeutralPlasterDado, paintStyle1Incrustation, paintStyle2Architectural, paintStyle3Black,
  paintStyle3Red, paintStyle4RedYellow, paintStyle4YellowWhite,
} from "./bake-ancient-paintings-styles.ts";
import {
  paintCaveCanemMosaic, paintFloorCocciopesto, paintMosaicBwGeometric, paintMosaicOpusSectile,
} from "./bake-ancient-paintings-floors.ts";

interface PhotoLayer {
  index: number;
  id: string;
  file: string;
  dir?: "sources" | "isis";
  // Normalized crop [x0, y0, w, h] in 0..1 to strip museum frames cleanly.
  crop: readonly [number, number, number, number];
  frame: "fresco" | "mosaic";
}

const here = dirname(fileURLToPath(import.meta.url));
const repoRoot = resolve(here, "../../..");
const imagesDir = resolve(repoRoot, "../../.local-evidence/cities/pilot/sources/images");
const isisImagesDir = resolve(repoRoot, "../../.local-evidence/cities/pilot/pompeii-isis/references");
const outKtx2 = resolve(repoRoot, "packages/builder/src/worlds/shared/three/ancient-paintings.ktx2");
const previewArg = process.argv.find((a) => a.startsWith("--preview="))?.slice("--preview=".length);
const previewDir = previewArg ? resolve(previewArg) : resolve(repoRoot, "../../.local-evidence/cities/pilot/paintings");

// Verified Public Domain / CC0 / CC BY / CC BY-SA photos only. tragic-poet-cave-canem.jpg is excluded (misfiled Dutch sign).
// Layer 12 uses Sailko's CC BY-SA 3.0 photo (changes: crop, KTX2 layer 12); tragic-poet-admetus-alcestis.jpg
// (La Repubblica newspaper) was replaced by Gary Lee Todd's FlickreviewR-verified PD-author-FlickrPDM photo.
// Layers 20-23 are Gary Lee Todd FlickreviewR-verified Public Domain Mark MANN Temple of Isis frescoes.
const PHOTO_LAYERS: readonly PhotoLayer[] = [
  { index: 11, id: "artwork_iphigenia", file: "tragic-poet-iphigenia.jpg", crop: [0.055, 0.055, 0.89, 0.87], frame: "fresco" },
  { index: 12, id: "artwork_achilles_briseis", file: "tragic-poet-achilles-briseis.jpg", crop: [0.03, 0.03, 0.94, 0.94], frame: "fresco" },
  { index: 13, id: "artwork_zeus_hera", file: "tragic-poet-zeus-hera.jpg", crop: [0.05, 0.145, 0.90, 0.72], frame: "fresco" },
  { index: 14, id: "artwork_admetus_alcestis", file: "tragic-poet-admetus-alcestis-pd.jpg", crop: [0.095, 0.195, 0.82, 0.67], frame: "fresco" },
  { index: 15, id: "artwork_choregos_mosaic", file: "tragic-poet-choregos-mosaic.jpg", crop: [0.015, 0.015, 0.97, 0.97], frame: "mosaic" },
  { index: 16, id: "artwork_alexander_mosaic", file: "faun-alexander-mosaic.jpg", crop: [0.02, 0.02, 0.96, 0.96], frame: "mosaic" },
  { index: 17, id: "artwork_nile_mosaic", file: "faun-nile-mosaic.jpg", crop: [0.02, 0.11, 0.96, 0.81], frame: "mosaic" },
  { index: 18, id: "artwork_theatre_masks", file: "faun-theatre-masks-mosaic.jpg", crop: [0.01, 0.01, 0.98, 0.98], frame: "mosaic" },
  { index: 19, id: "artwork_still_life", file: "style-4-intricate.jpg", crop: [0.025, 0.04, 0.95, 0.92], frame: "fresco" },
  { index: 20, id: "artwork_isis_portico_priest", dir: "isis", file: "isis-portico-priest.jpg", crop: [0.15, 0.22, 0.69, 0.60], frame: "fresco" },
  { index: 21, id: "artwork_isis_io_canopus", dir: "isis", file: "isis-io-canopus.jpg", crop: [0.06, 0.165, 0.87, 0.635], frame: "fresco" },
  { index: 22, id: "artwork_isis_navigium", dir: "isis", file: "isis-sacrarium-navigium.jpg", crop: [0.08, 0.045, 0.80, 0.90], frame: "fresco" },
  { index: 23, id: "artwork_isis_osiris", dir: "isis", file: "isis-sacrarium-osiris.jpg", crop: [0.22, 0.045, 0.61, 0.88], frame: "fresco" },
];

function loadCroppedRgba(file: string, crop: readonly [number, number, number, number], outW: number, outH: number, dir: "sources" | "isis" = "sources"): Uint8Array {
  const fullPath = join(dir === "isis" ? isisImagesDir : imagesDir, file);
  if (!existsSync(fullPath)) throw new Error("Missing verified source image: " + fullPath);
  const [cx, cy, cw, ch] = crop;
  const vf = `crop=iw*${cw}:ih*${ch}:iw*${cx}:ih*${cy},scale=${outW}:${outH}:flags=lanczos,eq=saturation=1.06:contrast=1.04`;
  const buf = execFileSync("ffmpeg", [
    "-v", "error", "-i", fullPath, "-vf", vf, "-f", "rawvideo", "-pix_fmt", "rgba", "pipe:1",
  ], { maxBuffer: 8 * 1024 * 1024 });
  if (buf.length !== outW * outH * 4) throw new Error("Unexpected decoded buffer size for " + file);
  return new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength);
}

function frameArtwork(src: Uint8Array, kind: "fresco" | "mosaic", seed: number): Uint8Array {
  const pad = kind === "fresco" ? 12 : 14;
  const inner = ATLAS_SIZE - pad * 2;
  const bg: Rgb = kind === "fresco" ? [146, 46, 36] : [230, 222, 202];
  const cv = new Canvas(ATLAS_SIZE, bg);
  if (kind === "fresco") {
    cv.strokeRect(2, 2, ATLAS_SIZE - 4, ATLAS_SIZE - 4, 3, [54, 34, 30]);
    cv.strokeRect(7, 7, ATLAS_SIZE - 14, ATLAS_SIZE - 14, 2, [224, 188, 114]);
  } else {
    cv.strokeRect(3, 3, ATLAS_SIZE - 6, ATLAS_SIZE - 6, 4, [42, 38, 36]);
    cv.strokeRect(10, 10, ATLAS_SIZE - 20, ATLAS_SIZE - 20, 2, [58, 52, 48]);
  }
  cv.blit(src, inner, inner, pad, pad, inner, inner);
  addPlasterGrain(cv, seed, kind === "fresco" ? 0.035 : 0.025);
  return cv.data;
}

function writePng(path: string, width: number, height: number, data: Uint8Array): void {
  const png = new PNG({ width, height });
  png.data = Buffer.from(data);
  writeFileSync(path, PNG.sync.write(png));
}

function writeContactSheet(layers: readonly Uint8Array[], outPath: string): void {
  const cols = 5, rows = Math.ceil(layers.length / cols), gap = 6;
  const w = cols * ATLAS_SIZE + (cols + 1) * gap;
  const h = rows * ATLAS_SIZE + (rows + 1) * gap;
  const out = new Uint8Array(w * h * 4);
  for (let i = 0; i < out.length; i += 4) {
    out[i] = 28; out[i + 1] = 26; out[i + 2] = 24; out[i + 3] = 255;
  }
  layers.forEach((layer, idx) => {
    const col = idx % cols, row = Math.floor(idx / cols);
    const ox = gap + col * (ATLAS_SIZE + gap), oy = gap + row * (ATLAS_SIZE + gap);
    for (let y = 0; y < ATLAS_SIZE; y++) {
      const srcOff = y * ATLAS_SIZE * 4;
      const dstOff = ((oy + y) * w + ox) * 4;
      out.set(layer.subarray(srcOff, srcOff + ATLAS_SIZE * 4), dstOff);
    }
  });
  writePng(outPath, w, h, out);
}

const boscotrecase = loadCroppedRgba("style-3-ornamental.jpg", [0.18, 0.24, 0.64, 0.56], 84, 84);

const layers: Uint8Array[] = [
  paintStyle1Incrustation(),
  paintStyle2Architectural(),
  paintStyle3Black(boscotrecase, 84, 84),
  paintStyle3Red(),
  paintStyle4RedYellow(),
  paintStyle4YellowWhite(),
  paintMosaicBwGeometric(),
  paintMosaicOpusSectile(),
  paintNeutralPlasterDado(),
  paintFloorCocciopesto(),
  paintCaveCanemMosaic(),
];

for (const photo of PHOTO_LAYERS) {
  const pad = photo.frame === "fresco" ? 12 : 14;
  const inner = ATLAS_SIZE - pad * 2;
  const raw = loadCroppedRgba(photo.file, photo.crop, inner, inner, photo.dir);
  layers.push(frameArtwork(raw, photo.frame, 1100 + photo.index));
}

if (layers.length !== 24) throw new Error("Expected 24 atlas layers, got " + layers.length);

mkdirSync(previewDir, { recursive: true });
writeContactSheet(layers, join(previewDir, "atlas-preview.png"));

const tmp = mkdtempSync(join(tmpdir(), "ancient-paintings-"));
try {
  const files: string[] = [];
  layers.forEach((data, idx) => {
    const name = String(idx).padStart(2, "0") + ".png";
    writePng(join(tmp, name), ATLAS_SIZE, ATLAS_SIZE, data);
    files.push(name);
  });
  // Encode as linear ETC1S high quality (-q 220): crisp, mipmapped 2D texture array well under 400 KB.
  execFileSync("basisu", [
    "-linear", "-ktx2", "-q", "220", "-comp_level", "2",
    "-tex_array", "-tex_type", "2darray", "-mipmap", "-mip_filter", "kaiser",
    ...files.flatMap((name) => ["-file", name]),
    "-output_file", outKtx2,
  ], { cwd: tmp, stdio: "inherit" });
  const bytes = statSync(outKtx2).size;
  console.log(`Wrote ${outKtx2} (${(bytes / 1024).toFixed(1)} KB, ${layers.length} layers @ ${ATLAS_SIZE}x${ATLAS_SIZE})`);
} finally {
  rmSync(tmp, { recursive: true, force: true });
}
