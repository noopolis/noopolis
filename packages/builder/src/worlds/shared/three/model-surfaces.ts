import {
  CompressedTexture, DataTexture, LinearFilter, LinearMipmapLinearFilter, RepeatWrapping, RGB_S3TC_DXT1_Format,
  type Texture, type WebGLRenderer,
} from "three";

import { personFragment } from "./person-surface.ts";

const glyphs: Record<string, string> = {
  "0": "75557", "1": "26227", "2": "71747", "3": "71717", "4": "55711", "5": "74717", "6": "74757",
  "7": "71111", "8": "75757", "9": "75717", A: "25755", B: "65656", C: "74447", D: "65556", E: "74647",
  F: "74644", G: "74557", H: "55755", I: "72227", K: "55655", L: "44447", M: "57755", N: "57775",
  O: "75557", P: "75744", R: "75655", S: "74717", T: "72222", U: "55557", V: "55552", W: "55775",
  X: "55255", Y: "55222", Z: "71247", " ": "00000",
};
const labels = ["", "", "", "", "", "TAXI", "47 382", "PUSH", "14 CENTRAAL", "92 FLORES", "100 ALEX", "S7 OST",
  "EXPRESS", "TOKYO", "PARIS", "LINEA A"];
const width = 256, height = 128;

function texel(column: number, row: number): number {
  const tile = Math.floor(column / 64) + 4 * Math.floor(row / 32), local = column % 64, line = row % 32;
  if (tile === 0 && local >= 40) return ((local * 83 + line * 131 + local * line * 31) ^ (local * 7 + line * 61)) & 255;
  if (tile === 1) {
    if (local >= 16) {
      const x = local - 16, y = line;
      // Eight round spots repeat with a one-cell gutter, so UV seams can fall inside a triangle.
      const col = Math.floor(x / 8) % 4, band = Math.floor(y / 8) % 2;
      const dx = x % 8 - 3.5 - 1.29 * Math.sin(band * 5 + col * 4);
      const dy = y % 8 - 3.5 - 1.21 * Math.cos(col * 5 + band * 2);
      const radius = 2.05 + .56 * Math.sin(col * 5 + band * 3);
      return Math.round(24 + 231 * Math.min(1, Math.max(0, Math.hypot(dx, dy) - radius + .5)));
    }
    const grain = Math.sin(line * 2.8 + local * .49 + Math.sin(local * .17));
    return Math.min(255, Math.round(215 + 1.35 * line + grain * 4));
  }
  if (tile === 2) return line > 22 ? 255 : line > 15 ? 221 : 199;
  if (tile === 3) return line % 5 < 2 ? 76 : 229;
  if (tile === 4) return (line % 8 === 0 || local === 5 || local === 58) ? 96 : 248;
  const label = labels[tile];
  if (!label) return 255;
  const across = Math.floor((local - 32) / (13 / label.length) + label.length * 2);
  const down = Math.floor((25 - line) / 4);
  const digit = glyphs[label[Math.floor(across / 4)] ?? " "] ?? "00000";
  const bit = (Number(digit[down]) >> (2 - across % 4)) & 1;
  return (tile >= 8 ? bit : !bit) ? 255 : 32;
}

function atlas(compressed: boolean): Texture {
  const pixels = Uint8Array.from({ length: width * height }, (_, index) => texel(index % width, Math.floor(index / width)));
  if (!compressed) {
    const data = new Uint8Array(width * height * 4);
    pixels.forEach((value, index) => data.set([value, value, value, 255], index * 4));
    return new DataTexture(data, width, height);
  }
  const bytes = new Uint8Array(width * height / 2);
  let offset = 0;
  for (let row = 0; row < height; row += 4) for (let column = 0; column < width; column += 4) {
    let low = 255, high = 0;
    for (let index = 0; index < 16; index++) {
      const value = pixels[(row + (index >> 2)) * width + column + index % 4]!;
      low = Math.min(low, value); high = Math.max(high, value);
    }
    const pack = (value: number): number => (value >> 3) * 2049 + (value >> 2) * 32;
    bytes.set([pack(high), pack(high) >> 8, pack(low), pack(low) >> 8], offset);
    for (let index = 0; index < 16; index++) {
      const value = pixels[(row + (index >> 2)) * width + column + index % 4]!;
      const code = Math.round((high - value) * 3 / (high - low || 1));
      const position = offset + 4 + (index >> 2);
      bytes[position] = bytes[position]! | ([0, 2, 3, 1][code]! << (2 * (index % 4)));
    }
    offset += 8;
  }
  return new CompressedTexture([{ data: bytes, width, height }], width, height, RGB_S3TC_DXT1_Format);
}

function skyline(longitude: number, latitude: number): number {
  if (latitude > .46) return .75 + .23 * Math.cos(latitude);
  if (latitude < -.18) return .16;
  const sector = Math.floor(longitude * 42);
  if (latitude < .11 + .16 * Math.cos(sector * 1.57) + .13 * Math.sin(sector * 2.85)) {
    return Math.cos(longitude * 240) > .67 && Math.sin(latitude * 91) > .2 ? .82 : .28;
  }
  return .98;
}

function environment(): DataTexture {
  const map = new DataTexture();
  const levels = [];
  for (let level = 0; level <= 7; level++) {
    const width = 128 >> level, height = Math.max(1, width >> 1), data = new Uint8Array(width * height * 4);
    const roughness = 1 - Math.sqrt(1 - level / 7), samples = level ? 32 : 1;
    for (let index = 0; index < width * height; index++) {
      const longitude = ((index % width + .5) / width - .5) * 2 * Math.PI;
      const latitude = ((Math.floor(index / width) + .5) / height - .5) * Math.PI;
      let radiance = 0;
      for (let sample = 0; sample < samples; sample++) {
        const fraction = (sample + .5) / samples, angle = sample * 2.399963;
        const radius = Math.atan(roughness ** 2 * Math.sqrt(fraction / (1 - fraction))) * 2;
        radiance += skyline(longitude + radius * Math.cos(angle), latitude + radius * Math.sin(angle));
      }
      const light = radiance * 255 / samples;
      data.set([light * .91, light * .96, light, 255], index * 4);
    }
    levels.push({ data, width, height });
  }
  map.image = levels[0]!;
  map.mipmaps = levels;
  map.wrapS = RepeatWrapping;
  map.minFilter = LinearMipmapLinearFilter;
  map.magFilter = LinearFilter;
  map.needsUpdate = true;
  return map;
}

export class ModelSurfaces {
  readonly uniforms = {
    surfaceAtlas: { value: null as Texture | null },
    radianceMap: { value: null as Texture | null },
    toneMappingExposure: { value: .65 },
  };

  private disposed = false;

  async warm(renderer: WebGLRenderer): Promise<void> {
    if (this.uniforms.surfaceAtlas.value || this.disposed) return;
    try {
      // KTX2Loader probes these formats on import completion. Cache the answers before
      // compileAsync queues the shaders, or getExtension blocks behind their compilation.
      for (const name of ["WEBGL_compressed_texture_astc", "WEBGL_compressed_texture_etc1", "WEBGL_compressed_texture_etc",
        "WEBGL_compressed_texture_s3tc", "EXT_texture_compression_bptc", "WEBGL_compressed_texture_pvrtc", "WEBKIT_WEBGL_compressed_texture_pvrtc"])
        renderer.extensions.has(name);
      const { loadSurfaces } = await import("./basis-surfaces.ts");
      const [surface, radiance] = await loadSurfaces(renderer);
      if (this.disposed || this.uniforms.surfaceAtlas.value) {
        surface.dispose();
        radiance.dispose();
        return;
      }
      this.uniforms.surfaceAtlas.value = surface;
      this.uniforms.radianceMap.value = radiance;
    } catch {
      // A blocked worker or unavailable decoder leaves the original procedural path in prepare().
    }
  }

  prepare(compressed: boolean): void {
    if (this.uniforms.surfaceAtlas.value) return;
    const texture = atlas(compressed);
    texture.minFilter = texture.magFilter = LinearFilter;
    texture.needsUpdate = true;
    this.uniforms.surfaceAtlas.value = texture;
    this.uniforms.radianceMap.value = environment();
  }

  dispose(): void {
    this.disposed = true;
    this.uniforms.surfaceAtlas.value?.dispose();
    this.uniforms.radianceMap.value?.dispose();
  }
}

export const surfaceFragment = `
#ifdef AUTHORED_SURFACE
#include <tonemapping_pars_fragment>
uniform sampler2D surfaceAtlas;
uniform sampler2D radianceMap;
uniform vec4 viewEye;
in vec4 finish;
#ifndef UNSKINNED
${personFragment}
#endif
vec3 surfaceColour(vec3 shaded,vec3 normal,vec3 point,vec3 view,float glow){
  vec3 eye=viewEye.w>.5?normalize(viewEye.xyz-point):view;
#ifdef PORTRAIT
  return personColour(shaded,normal,eye,finish,surfaceAtlas,glow);
#else
#ifndef UNSKINNED
  if(finish.w<0.) return personColour(shaded,normal,eye,finish,surfaceAtlas,glow);
#endif
  vec3 reflected=reflect(-eye,normal);
  vec2 uv=vec2(atan(reflected.z,reflected.x)*.15915494,asin(clamp(reflected.y,-1.,1.))*.31830989)+.5;
  float rough=finish.z;
  vec3 light=textureLod(radianceMap,uv,7.*rough*(2.-rough)).rgb;
  vec3 albedo=shaded*texture(surfaceAtlas,finish.xy).rgb;
  vec3 base=albedo*albedo;
  float grazing=pow(1.-clamp(dot(normal,eye),0.,1.),5.);
  vec3 f0=mix(vec3(.045),base,finish.w);
  vec3 spec=mix(f0,vec3(1.),grazing)*(1.-rough*.78);
  vec3 result=base*(1.-finish.w*.36)+spec*light*light*(1.-glow*.84);
  return sqrt(ACESFilmicToneMapping(result));
#endif
}
#endif
`;
