// Perspective- and orthographic-safe grounded contact AO post-process for cinematic lighting mode.
// Uses the camera's exact inverse projection matrix to reconstruct world positions from the depth
// buffer, computes deterministic 8-direction horizon contact AO (zero random grain or flicker),
// runs a 2-pass depth-aware bilateral blur, and composites with edge-preserving FXAA.
import {
  BufferGeometry, DepthStencilFormat, DepthTexture, Float32BufferAttribute, GLSL3, HalfFloatType,
  LinearFilter, Matrix4, Mesh, NearestFilter, NoBlending, OrthographicCamera, RawShaderMaterial,
  Scene, UnsignedByteType, UnsignedInt248Type, WebGLRenderTarget, type Texture, type WebGLRenderer,
} from "three";
import { AO_BLUR_FRAGMENT_SHADER, POST_VERTEX_SHADER } from "./detailed-post-shaders.ts";
import type { AxisView } from "./axis-camera.ts";

const CONTACT_AO_FRAGMENT = `precision highp float;
uniform highp sampler2D tDepth;
uniform highp mat4 uProjInv;
uniform float uStep;
uniform float uRadWorld;
uniform float uBias;
out vec4 fragColor;

vec3 worldPos(ivec2 pixel, float d, vec2 tx) {
  vec2 uv = (vec2(pixel) + 0.5) * tx;
  vec4 p = uProjInv * vec4(uv * 2.0 - 1.0, d * 2.0 - 1.0, 1.0);
  return p.xyz / max(abs(p.w), 1e-6) * sign(p.w);
}

vec3 pointAt(ivec2 pixel, vec2 tx) {
  return worldPos(pixel, texelFetch(tDepth, pixel, 0).r, tx);
}

void main() {
  // Half-size AO pixels straddle four depth texels. Sampling at their boundary
  // can repeat a neighbour or skip one, turning a flat slope into stripes.
  ivec2 size = textureSize(tDepth, 0);
  ivec2 pixel = ivec2(gl_FragCoord.xy) * 2 + 1;
  if (any(greaterThanEqual(pixel, size - 1))) { fragColor = vec4(1.0); return; }
  float d = texelFetch(tDepth, pixel, 0).r;
  if (d >= 0.99998) { fragColor = vec4(1.0, 1.0, 0.0, 1.0); return; }
  vec2 tx = 1.0 / vec2(size);
  vec3 P = worldPos(pixel, d, tx);
  vec3 px1 = pointAt(pixel + ivec2(1, 0), tx) - P;
  vec3 px0 = P - pointAt(pixel - ivec2(1, 0), tx);
  vec3 py1 = pointAt(pixel + ivec2(0, 1), tx) - P;
  vec3 py0 = P - pointAt(pixel - ivec2(0, 1), tx);
  vec3 dx = dot(px1, px1) < dot(px0, px0) ? px1 : px0;
  vec3 dy = dot(py1, py1) < dot(py0, py0) ? py1 : py0;
  vec3 N = cross(dx, dy);
  float nLen = length(N);
  if (nLen < 1e-6) { fragColor = vec4(1.0, d, 0.0, 1.0); return; }
  N /= nLen;

  // Eight fixed directions avoid adding frame-to-frame sampling noise.
  float R = uRadWorld;
  float R2 = R * R;
  float occ = 0.0;
  for (int i = 0; i < 8; i++) {
    float a = float(i) * 0.78539816 + 0.39269908;
    float ring = (i & 1) == 0 ? 0.55 : 1.0;
    ivec2 offset = ivec2(round(vec2(cos(a), sin(a)) * uStep * ring));
    ivec2 q = clamp(pixel + offset, ivec2(0), size - 1);
    float dq = texelFetch(tDepth, q, 0).r;
    if (dq >= 0.99998) continue;
    vec3 v = worldPos(q, dq, tx) - P;
    float vv = dot(v, v);
    if (vv <= 1e-5 || vv >= R2 * 1.9) continue;
    float invLen = inversesqrt(vv);
    float nd = dot(v, N) * invLen;
    float falloff = max(0.0, 1.0 - vv / (R2 * 1.9));
    occ += max(nd - uBias, 0.0) * falloff * falloff;
  }
  float ao = 1.0 - clamp(occ * 0.34, 0.0, 0.52);
  fragColor = vec4(ao, d, 0.0, 1.0);
}`;

const COMPOSITE_FRAGMENT = `precision highp float;
uniform sampler2D tScene;
uniform sampler2D tAO;
uniform vec2 uSrcTx;
uniform float uAO;
in vec2 vUv;
out vec4 fragColor;

vec3 sampleFXAA(vec2 uv, out float alpha) {
  vec4 m = texture(tScene, uv);
  alpha = m.a;
  if (alpha < 0.01) return m.rgb;
  vec3 nw = texture(tScene, uv + vec2(-1.0, -1.0) * uSrcTx * 0.75).rgb;
  vec3 ne = texture(tScene, uv + vec2(1.0, -1.0) * uSrcTx * 0.75).rgb;
  vec3 sw = texture(tScene, uv + vec2(-1.0, 1.0) * uSrcTx * 0.75).rgb;
  vec3 se = texture(tScene, uv + vec2(1.0, 1.0) * uSrcTx * 0.75).rgb;
  const vec3 lumW = vec3(0.299, 0.587, 0.114);
  float lM = dot(m.rgb, lumW);
  float lNW = dot(nw, lumW), lNE = dot(ne, lumW), lSW = dot(sw, lumW), lSE = dot(se, lumW);
  float mn = min(lM, min(min(lNW, lNE), min(lSW, lSE)));
  float mx = max(lM, max(max(lNW, lNE), max(lSW, lSE)));
  if (mx - mn < max(0.05, mx * 0.14)) return m.rgb;
  vec2 dir = vec2(-((lNW + lNE) - (lSW + lSE)), (lNW + lSW) - (lNE + lSE));
  float rcp = 1.0 / (min(abs(dir.x), abs(dir.y)) + max((lNW + lNE + lSW + lSE) * 0.03, 1.0 / 128.0));
  dir = clamp(dir * rcp, -4.0, 4.0) * uSrcTx;
  vec3 a = 0.5 * (texture(tScene, uv + dir * (-1.0 / 6.0)).rgb + texture(tScene, uv + dir * (1.0 / 6.0)).rgb);
  vec3 b = a * 0.5 + 0.25 * (texture(tScene, uv - dir * 0.5).rgb + texture(tScene, uv + dir * 0.5).rgb);
  float lb = dot(b, lumW);
  return (lb < mn || lb > mx) ? a : b;
}

void main() {
  float alpha = 1.0;
  vec3 c = sampleFXAA(vUv, alpha);
  if (uAO > 0.005) {
    float ao = texture(tAO, vUv).r;
    // Preserve bright sunlit highlights and night emissives; ground midtones and creases cleanly.
    float lum = dot(c, vec3(0.2126, 0.7152, 0.0722));
    float protect = 1.0 - smoothstep(0.68, 0.96, lum) * 0.55;
    float shade = mix(1.0, ao, uAO * protect);
    // Keep shadows cool-tinted rather than neutral muddy grey when darkened by contact AO.
    c *= mix(vec3(0.94, 0.97, 1.04), vec3(1.0), shade) * shade;
  }
  fragColor = vec4(c, alpha);
}`;

function passMat(fragmentShader: string, uniforms: Record<string, { value: unknown }>): RawShaderMaterial {
  return new RawShaderMaterial({
    vertexShader: POST_VERTEX_SHADER,
    fragmentShader,
    glslVersion: GLSL3,
    uniforms,
    depthTest: false,
    depthWrite: false,
    blending: NoBlending,
    transparent: false,
  });
}

function makeQuad(): BufferGeometry {
  const geo = new BufferGeometry();
  geo.setAttribute("position", new Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
  geo.setAttribute("uv", new Float32BufferAttribute([0, 0, 2, 0, 0, 2], 2));
  return geo;
}

export class CinematicPostPass {
  private readonly renderer: WebGLRenderer;
  private readonly fsScene = new Scene();
  private readonly fsCam = new OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private readonly fsGeo = makeQuad();
  private readonly fsMesh: Mesh;
  private readonly colorType: typeof HalfFloatType | typeof UnsignedByteType;
  private readonly aoMat: RawShaderMaterial;
  private readonly blurMat: RawShaderMaterial;
  private readonly compMat: RawShaderMaterial;
  private sceneRT: WebGLRenderTarget | null = null;
  private depthTex: DepthTexture | null = null;
  private aoRT: WebGLRenderTarget | null = null;
  private aoRT2: WebGLRenderTarget | null = null;
  private width = 0;
  private height = 0;

  constructor(renderer: WebGLRenderer) {
    this.renderer = renderer;
    const hasFloat = renderer.extensions.has("EXT_color_buffer_float") || renderer.extensions.has("EXT_color_buffer_half_float");
    this.colorType = hasFloat ? HalfFloatType : UnsignedByteType;
    this.aoMat = passMat(CONTACT_AO_FRAGMENT, {
      tDepth: { value: null as Texture | null },
      uProjInv: { value: new Matrix4() },
      uStep: { value: 1 },
      uRadWorld: { value: 1.1 },
      uBias: { value: 0.14 },
    });
    this.blurMat = passMat(AO_BLUR_FRAGMENT_SHADER, {
      tSrc: { value: null as Texture | null },
      uDir: { value: [0, 0] },
      uDepthTol: { value: 0.004 },
    });
    this.compMat = passMat(COMPOSITE_FRAGMENT, {
      tScene: { value: null as Texture | null },
      tAO: { value: null as Texture | null },
      uSrcTx: { value: [0, 0] },
      uAO: { value: 0.55 },
    });
    this.fsMesh = new Mesh(this.fsGeo, this.compMat);
    this.fsMesh.frustumCulled = false;
    this.fsScene.add(this.fsMesh);
  }

  materials(): readonly RawShaderMaterial[] {
    return [this.aoMat, this.blurMat, this.compMat];
  }

  begin(pixelWidth: number, pixelHeight: number): void {
    // Resolve four source samples per HD pixel with the composite pass's bilinear tap.
    // The camera and projected traffic coordinates stay in the original viewport.
    const fits = 2 * Math.max(pixelWidth, pixelHeight) <= this.renderer.capabilities.maxTextureSize;
    const scale = fits && pixelWidth * pixelHeight <= 1920 * 1080 ? 2 : 1;
    const w = Math.max(2, Math.round(pixelWidth) * scale);
    const h = Math.max(2, Math.round(pixelHeight) * scale);
    if (w !== this.width || h !== this.height || !this.sceneRT) this.resize(w, h);
    this.renderer.setRenderTarget(this.sceneRT);
    this.renderer.clear(true, true, true);
  }

  finish(view: AxisView, reach: number, nightGlow: number, projInv: Matrix4): void {
    if (!this.sceneRT || !this.depthTex || !this.aoRT || !this.aoRT2) return;
    const hw = this.aoRT.width, hh = this.aoRT.height;
    const isPersp = !!view.perspective;
    const across = view.w / Math.max(view.scale, 1e-4);
    const radWorld = isPersp ? 0.65 : Math.max(0.55, Math.min(2.2, across * 0.011));
    const rpx = isPersp
      ? Math.max(4, Math.min(hh * 0.032, 14))
      : Math.max(3, Math.min(hh * 0.045, radWorld * (hw / Math.max(across, 1e-3))));
    const aoStrength = (isPersp ? 0.48 : 0.54) * (1 - Math.min(1, nightGlow) * 0.85);

    if (aoStrength > 0.01) {
      const au = this.aoMat.uniforms;
      au["tDepth"]!.value = this.depthTex;
      (au["uProjInv"]!.value as Matrix4).copy(projInv);
      au["uStep"]!.value = 2 * rpx;
      au["uRadWorld"]!.value = radWorld;
      au["uBias"]!.value = isPersp ? 0.16 : 0.13;
      this.drawPass(this.aoMat, this.aoRT);

      const depthTol = isPersp ? 0.0018 : Math.max(0.0015, (radWorld * 1.2) / Math.max(reach, 1));
      this.blurMat.uniforms["uDepthTol"]!.value = depthTol;
      this.blurMat.uniforms["tSrc"]!.value = this.aoRT.texture;
      this.blurMat.uniforms["uDir"]!.value = [1 / hw, 0];
      this.drawPass(this.blurMat, this.aoRT2);

      this.blurMat.uniforms["tSrc"]!.value = this.aoRT2.texture;
      this.blurMat.uniforms["uDir"]!.value = [0, 1 / hh];
      this.drawPass(this.blurMat, this.aoRT);
    }

    const cu = this.compMat.uniforms;
    cu["tScene"]!.value = this.sceneRT.texture;
    cu["tAO"]!.value = this.aoRT.texture;
    cu["uSrcTx"]!.value = [1 / this.width, 1 / this.height];
    cu["uAO"]!.value = aoStrength;
    this.drawPass(this.compMat, null);
  }

  release(): void {
    this.depthTex?.dispose();
    this.sceneRT?.dispose();
    this.aoRT?.dispose();
    this.aoRT2?.dispose();
    this.depthTex = null;
    this.sceneRT = null;
    this.aoRT = null;
    this.aoRT2 = null;
    this.width = 0;
    this.height = 0;
  }

  dispose(): void {
    this.release();
    this.fsGeo.dispose();
    for (const m of this.materials()) m.dispose();
  }

  private drawPass(mat: RawShaderMaterial, target: WebGLRenderTarget | null): void {
    this.fsMesh.material = mat;
    this.renderer.setRenderTarget(target);
    this.renderer.render(this.fsScene, this.fsCam);
  }

  private resize(w: number, h: number): void {
    this.release();
    this.width = w;
    this.height = h;
    const depthTex = new DepthTexture(w, h, UnsignedInt248Type);
    depthTex.format = DepthStencilFormat;
    depthTex.minFilter = NearestFilter;
    depthTex.magFilter = NearestFilter;
    this.depthTex = depthTex;
    this.sceneRT = new WebGLRenderTarget(w, h, {
      type: this.colorType,
      depthBuffer: true,
      stencilBuffer: true,
      depthTexture: depthTex,
      minFilter: LinearFilter,
      magFilter: LinearFilter,
    });
    const hw = Math.max(2, w >> 1), hh = Math.max(2, h >> 1);
    const aoOpts = { type: UnsignedByteType, depthBuffer: false, stencilBuffer: false, minFilter: LinearFilter, magFilter: LinearFilter } as const;
    this.aoRT = new WebGLRenderTarget(hw, hh, aoOpts);
    this.aoRT2 = new WebGLRenderTarget(hw, hh, aoOpts);
  }
}
