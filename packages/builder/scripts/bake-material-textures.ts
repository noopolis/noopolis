// From packages/builder, sample with headless Chrome on the GPU host, then encode with Basis Universal 2.50.
// Both steps take the same staging folder. Only copy the four .ktx2 files into shared/three after comparison.
import { execFileSync } from "node:child_process";
import { mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { build } from "esbuild";
import { launchChrome } from "./chrome-driver.ts";

const models = ["surface", "radiance"], arrays = ["albedo", "normal"];
const layers = 6;

// Bundle the renderer's original generators, including the authored specular convolutions. Read pixels
// only in this offline tool. The app never waits on GPU readback to compress a texture.
const source = `
import { WebGLRenderer } from "three";
import { generateDetailedTextures, DETAIL_TEX_SIZE, DETAIL_TEX_LAYERS } from "./src/worlds/shared/three/detailed-textures.ts";
import { ModelSurfaces } from "./src/worlds/shared/three/model-surfaces.ts";

const renderer = new WebGLRenderer(), gl = renderer.getContext();
const maps = generateDetailedTextures(renderer);
const models = new ModelSurfaces();
models.prepare(false);
function encode(bytes) {
  let text = "";
  for (let i = 0; i < bytes.length; i += 8192) text += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return btoa(text);
}
window.sampleMap = (name, layer) => {
  if (name === "surface" || name === "radiance") {
    const map = models.uniforms[name === "surface" ? "surfaceAtlas" : "radianceMap"].value;
    const levels = map.mipmaps.length ? map.mipmaps : [map.image];
    return { width: map.image.width, height: map.image.height, levels: levels.map(level => encode(level.data)) };
  }
  if (DETAIL_TEX_LAYERS !== ${layers}) throw Error("Update the detailed texture layer count");
  const size = DETAIL_TEX_SIZE, framebuffer = gl.createFramebuffer();
  const texture = renderer.properties.get(maps[name]).__webglTexture;
  gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer);
  gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, texture, 0, layer);
  const bytes = new Uint8Array(size * size * 4);
  gl.readPixels(0, 0, size, size, gl.RGBA, gl.UNSIGNED_BYTE, bytes);
  gl.deleteFramebuffer(framebuffer);
  if (gl.getError() || !bytes.some(x => x)) throw Error("Could not read " + name + layer);
  return { width: size, height: size, levels: [encode(bytes)] };
};`;

interface Image { width: number; height: number; levels: string[] }
interface Sampler { sampleMap(name: string, layer: number): Image }

// DDS with RGBA8 masks lets the encoder consume the original eight radiance levels without filtering.
function dds({ width, height, levels }: Image): Buffer {
  const header = new Uint32Array(32);
  header.set([0x20534444, 124, levels.length > 1 ? 0x2100f : 0x100f, height, width, width * 4, 0, levels.length]);
  header.set([32, 65, 0, 32, 0xff, 0xff00, 0xff0000, 0xff000000, levels.length > 1 ? 0x401008 : 0x1000], 19);
  return Buffer.concat([new Uint8Array(header.buffer), ...levels.map(level => Buffer.from(level, "base64"))]);
}

async function sample(dir: string): Promise<void> {
  const bundle = await build({ bundle: true, write: false, stdin: { contents: source, resolveDir: process.cwd() } });
  const browser = await launchChrome();
  try {
    const page = await browser.newPage();
    await page.addScriptTag({ content: bundle.outputFiles[0]!.text });
    for (const name of [...models, ...arrays]) {
      const array = arrays.includes(name);
      for (let layer = 0; layer < (array ? layers : 1); layer++) {
        const image = await page.evaluate(({ name, layer }) => (window as typeof window & Sampler).sampleMap(name, layer), { name, layer });
        await writeFile(resolve(dir, name + (array ? layer : "") + ".dds"), dds(image));
      }
    }
  } finally { await browser.close(); }
}

function encode(dir: string): void {
  for (const name of [...models, ...arrays]) {
    const inputs = arrays.includes(name)
      ? ["2", "-tex_array", "-tex_type", "2darray", "-mipmap", "-mip_filter", "box",
        ...Array.from({ length: layers }, (_, i) => ["-file", name + i + ".dds"]).flat()]
      : ["3", "-file", name + ".dds", "-no_multithreading"];
    execFileSync("basisu", ["-linear", "-ktx2", "-uastc", "-uastc_level", ...inputs, "-output_file", name + ".ktx2"],
      { cwd: dir, stdio: "inherit" });
  }
}

const [mode, dir] = process.argv.slice(2);
if (!dir || (mode !== "sample" && mode !== "encode")) throw Error("Use bake-material-textures.ts sample|encode <folder>");
await mkdir(dir, { recursive: true });
if (mode === "sample") await sample(dir);
else encode(dir);
