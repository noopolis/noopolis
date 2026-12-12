// Procedural material texture arrays generated once on the GPU for the detailed look:
//   albedo (rgb tonal modulation centered at 0.5 -> 1.0x, plus height in alpha for normal derivation)
//   normal (rg tangent normal xy*0.5+0.5, b roughness, a micro-cavity occlusion)
// Six general architectural layers (cobble, ashlar stone, brick, plaster, paving slabs, grass) enrich any skin
// without overriding its colour identity. Rendered directly into WebGLArrayRenderTargets on the GPU (zero readPixels
// stalls), generated lazily and disposed with the renderer.
import {
  GLSL3, LinearFilter, LinearMipmapLinearFilter, Mesh, OrthographicCamera, PlaneGeometry,
  RawShaderMaterial, RepeatWrapping, RGBAFormat, Scene, UnsignedByteType, WebGLArrayRenderTarget,
  type CompressedArrayTexture, type DataArrayTexture, type WebGLRenderer,
} from "three";

export const DETAIL_TEX_SIZE = 256;
export const DETAIL_TEX_LAYERS = 6;

export interface DetailedTextures {
  readonly albedo: DataArrayTexture | CompressedArrayTexture;
  readonly normal: DataArrayTexture | CompressedArrayTexture;
  dispose(): void;
}

const VERTEX_SHADER = `precision highp float;
in vec3 position;
in vec2 uv;
out vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}`;

const COMMON_GLSL = `precision highp float;
in vec2 vUv;
out vec4 fragColor;
float h21(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}
vec2 h22(vec2 p) { return vec2(h21(p), h21(p + 19.19)); }
float vn(vec2 uv, vec2 per) {
  vec2 p = uv * per;
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float a = h21(mod(i, per));
  float b = h21(mod(i + vec2(1.0, 0.0), per));
  float c = h21(mod(i + vec2(0.0, 1.0), per));
  float d = h21(mod(i + vec2(1.0, 1.0), per));
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}
float fbm(vec2 uv, vec2 per, int oct) {
  float s = 0.0, a = 0.5, n = 0.0;
  for (int i = 0; i < 6; i++) {
    if (i >= oct) break;
    s += a * vn(uv, per);
    n += a;
    per *= 2.0;
    a *= 0.55;
  }
  return s / n;
}
vec3 voro(vec2 uv, vec2 per) {
  vec2 p = uv * per;
  vec2 i = floor(p), f = fract(p);
  float d1 = 8.0, d2 = 8.0, id = 0.0;
  for (int y = -1; y <= 1; y++) {
    for (int x = -1; x <= 1; x++) {
      vec2 g = vec2(float(x), float(y));
      vec2 c = mod(i + g, per);
      vec2 r = g + h22(c) * 0.78 + 0.11 - f;
      float d = length(r);
      if (d < d1) { d2 = d1; d1 = d; id = h21(c + 3.7); }
      else if (d < d2) { d2 = d; }
    }
  }
  return vec3(d1, d2, id);
}
// Staggered masonry: returns (distance to joint in metres, cell id).
vec2 masonry(vec2 uv, float tile, vec2 count, float jitter) {
  float row = floor(uv.y * count.y);
  float off = h21(vec2(mod(row, count.y), 7.3)) * jitter + mod(row, 2.0) * 0.5;
  float x = uv.x * count.x + off;
  float c = floor(x);
  vec2 f = vec2(fract(x), fract(uv.y * count.y));
  vec2 size = vec2(tile) / count;
  vec2 d = min(f, 1.0 - f) * size;
  return vec2(min(d.x, d.y), h21(vec2(mod(c, count.x), mod(row, count.y)) + 0.5));
}`;

// Albedo modulation is encoded at 0.5x so [0..1] stores [0..2] multipliers without clipping highlights.
const ALBEDO_FRAGMENT = `${COMMON_GLSL}
uniform int uLayer;
void main() {
  vec2 uv = vUv;
  vec3 m = vec3(1.0);
  float h = 0.5;
  float n1 = fbm(uv, vec2(8.0), 5);
  float n2 = fbm(uv + 0.37, vec2(24.0), 4);
  float n3 = vn(uv, vec2(128.0));
  if (uLayer == 0) {
    // Cobble setts (3 m tile)
    vec2 w = uv + (vec2(fbm(uv, vec2(10.0), 3), fbm(uv + 0.5, vec2(10.0), 3)) - 0.5) * 0.018;
    vec2 cell = masonry(w, 3.0, vec2(12.0, 16.0), 1.0);
    float dome = smoothstep(0.004, 0.048, cell.x);
    float joint = smoothstep(0.004, 0.015, cell.x);
    vec3 tint = mix(vec3(0.88, 0.87, 0.85), vec3(1.12, 1.10, 1.06), cell.y);
    tint *= 0.90 + 0.20 * n2;
    m = mix(vec3(0.50, 0.48, 0.46), tint, joint);
    h = dome * 0.78 + n2 * 0.14 + n3 * 0.06;
  } else if (uLayer == 1) {
    // Ashlar cut stone (4 m tile)
    vec2 cell = masonry(uv, 4.0, vec2(4.0, 10.0), 0.55);
    float joint = smoothstep(0.005, 0.015, cell.x);
    vec3 tint = mix(vec3(0.92, 0.91, 0.88), vec3(1.09, 1.07, 1.04), cell.y);
    tint *= 0.90 + 0.18 * n1 + 0.06 * n2;
    m = mix(vec3(0.62, 0.60, 0.57), tint, joint);
    h = joint * 0.50 + smoothstep(0.0, 0.06, cell.x) * 0.22 + n1 * 0.18 + n2 * 0.10;
  } else if (uLayer == 2) {
    // Stretcher-bond brick masonry (3 m tile)
    vec2 cell = masonry(uv, 3.0, vec2(10.0, 30.0), 0.12);
    float joint = smoothstep(0.003, 0.009, cell.x);
    vec3 tint = mix(vec3(0.86, 0.82, 0.80), vec3(1.12, 1.07, 1.02), cell.y);
    tint = mix(tint, tint * vec3(0.82, 0.80, 0.82), step(0.80, fract(cell.y * 11.0)));
    tint *= 0.88 + 0.24 * n2;
    m = mix(vec3(0.76, 0.74, 0.70), tint, joint);
    h = joint * 0.62 + n2 * 0.20 + n3 * 0.12;
  } else if (uLayer == 3) {
    // Plaster / limewash / mineral coat (6 m tile)
    float big = fbm(uv, vec2(5.0), 5);
    vec3 v = voro(uv + (vec2(n2, n1) - 0.5) * 0.05, vec2(6.0));
    float crack = (1.0 - smoothstep(0.0, 0.024, v.y - v.x)) * smoothstep(0.56, 0.72, n1);
    m = vec3(0.90 + 0.22 * big) * (0.95 + 0.10 * n2) * (1.0 - crack * 0.26);
    h = big * 0.38 + n2 * 0.26 + n3 * 0.12 - crack * 0.35;
  } else if (uLayer == 4) {
    // Paving slabs and clinker courses (3.5 m tile)
    vec2 cell = masonry(uv, 3.5, vec2(7.0, 14.0), 0.25);
    float joint = smoothstep(0.004, 0.013, cell.x);
    vec3 tint = mix(vec3(0.90, 0.89, 0.88), vec3(1.08, 1.07, 1.05), cell.y);
    tint *= 0.92 + 0.16 * n2;
    m = mix(vec3(0.58, 0.57, 0.55), tint, joint);
    h = joint * 0.56 + smoothstep(0.0, 0.04, cell.x) * 0.20 + n2 * 0.14 + n3 * 0.06;
  } else {
    // Organic grass and park ground cover (5 m tile)
    float clump = fbm(uv, vec2(9.0), 5);
    float fine = vn(uv, vec2(110.0));
    vec3 tint = mix(vec3(0.82, 0.86, 0.78), vec3(1.14, 1.12, 0.96), smoothstep(0.28, 0.76, clump));
    m = tint * (0.84 + 0.32 * fine);
    h = fine * 0.48 + n2 * 0.26 + clump * 0.26;
  }
  fragColor = vec4(clamp(m * 0.5, 0.0, 1.0), clamp(h, 0.0, 1.0));
}`;

const NORMAL_FRAGMENT = `${COMMON_GLSL}
uniform int uLayer;
uniform highp sampler2DArray uSrc;
float heightAt(vec2 uv) { return texture(uSrc, vec3(uv, float(uLayer))).a; }
void main() {
  float e = 1.0 / ${DETAIL_TEX_SIZE}.0;
  float hl = heightAt(vUv - vec2(e, 0.0));
  float hr = heightAt(vUv + vec2(e, 0.0));
  float hd = heightAt(vUv - vec2(0.0, e));
  float hu = heightAt(vUv + vec2(0.0, e));
  float hc = heightAt(vUv);
  float st = 2.6;
  float rough = 0.82;
  if (uLayer == 0) { st = 4.6; rough = 0.68; }
  else if (uLayer == 1) { st = 3.0; rough = 0.80; }
  else if (uLayer == 2) { st = 2.9; rough = 0.86; }
  else if (uLayer == 3) { st = 1.6; rough = 0.88; }
  else if (uLayer == 4) { st = 3.4; rough = 0.74; }
  else { st = 2.2; rough = 0.94; }
  vec3 n = normalize(vec3((hl - hr) * st, (hd - hu) * st, 1.0));
  float ao = clamp(0.74 + (hc - (hl + hr + hd + hu) * 0.25) * 1.45 + hc * 0.30, 0.0, 1.0);
  fragColor = vec4(n.xy * 0.5 + 0.5, rough, ao);
}`;

function makeArrayTarget(renderer: WebGLRenderer): WebGLArrayRenderTarget {
  const rt = new WebGLArrayRenderTarget(DETAIL_TEX_SIZE, DETAIL_TEX_SIZE, DETAIL_TEX_LAYERS, {
    format: RGBAFormat,
    type: UnsignedByteType,
    depthBuffer: false,
    stencilBuffer: false,
    wrapS: RepeatWrapping,
    wrapT: RepeatWrapping,
    magFilter: LinearFilter,
    minFilter: LinearMipmapLinearFilter,
    generateMipmaps: true,
  });
  rt.texture.anisotropy = Math.min(4, renderer.capabilities.getMaxAnisotropy());
  return rt;
}

/** Synthesises the detailed look's procedural albedo/normal/roughness/cavity texture arrays on the GPU once. */
export function generateDetailedTextures(renderer: WebGLRenderer): DetailedTextures {
  const scene = new Scene();
  const camera = new OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const geometry = new PlaneGeometry(2, 2);
  const gen = new RawShaderMaterial({
    vertexShader: VERTEX_SHADER,
    fragmentShader: ALBEDO_FRAGMENT,
    glslVersion: GLSL3,
    uniforms: { uLayer: { value: 0 } },
    depthTest: false,
    depthWrite: false,
  });
  const nrm = new RawShaderMaterial({
    vertexShader: VERTEX_SHADER,
    fragmentShader: NORMAL_FRAGMENT,
    glslVersion: GLSL3,
    uniforms: { uLayer: { value: 0 }, uSrc: { value: null } },
    depthTest: false,
    depthWrite: false,
  });
  const quad = new Mesh(geometry, gen);
  quad.frustumCulled = false;
  scene.add(quad);

  const albRT = makeArrayTarget(renderer);
  const nrmRT = makeArrayTarget(renderer);

  const prevTarget = renderer.getRenderTarget();
  const prevScissor = renderer.getScissorTest();
  renderer.setScissorTest(false);

  try {
    albRT.texture.mipmapsAutoUpdate = false;
    quad.material = gen;
    for (let i = 0; i < DETAIL_TEX_LAYERS; i++) {
      albRT.texture.mipmapsAutoUpdate = i === DETAIL_TEX_LAYERS - 1;
      gen.uniforms["uLayer"]!.value = i;
      renderer.setRenderTarget(albRT, i);
      renderer.render(scene, camera);
    }

    nrmRT.texture.mipmapsAutoUpdate = false;
    nrm.uniforms["uSrc"]!.value = albRT.texture;
    quad.material = nrm;
    for (let i = 0; i < DETAIL_TEX_LAYERS; i++) {
      nrmRT.texture.mipmapsAutoUpdate = i === DETAIL_TEX_LAYERS - 1;
      nrm.uniforms["uLayer"]!.value = i;
      renderer.setRenderTarget(nrmRT, i);
      renderer.render(scene, camera);
    }
  } finally {
    renderer.setRenderTarget(prevTarget);
    renderer.setScissorTest(prevScissor);
    gen.dispose();
    nrm.dispose();
    geometry.dispose();
  }

  return {
    albedo: albRT.texture,
    normal: nrmRT.texture,
    dispose() {
      albRT.dispose();
      nrmRT.dispose();
    },
  };
}
