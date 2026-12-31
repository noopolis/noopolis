// Offscreen HDR post-process pipeline for the detailed look:
//   HDR + DepthStencil scene target -> observer-gated half-res orthographic SSAO + bilateral blur ->
//   3-level Karis-weighted bloom pyramid -> ACES filmic tone curve + subtle vignette + FXAA to canvas.
// Lazily allocated on first detailed frame and completely disposed with the renderer.
import {
  AdditiveBlending, BufferGeometry, DepthStencilFormat, DepthTexture, Float32BufferAttribute, GLSL3,
  HalfFloatType, LinearFilter, Matrix4, Mesh, NearestFilter, NoBlending, OrthographicCamera, RawShaderMaterial,
  Scene, UnsignedByteType, UnsignedInt248Type, Vector2, WebGLRenderTarget,
  type Texture, type WebGLRenderer,
} from "three";
import { DAYLIGHT_SHADE, dot, drawnFar } from "../layout/index.ts";
import { AutoExposurePass, type ExposureContext } from "./auto-exposure.ts";
import {
  AO_BLUR_FRAGMENT_SHADER, AO_FRAGMENT_SHADER, BRIGHT_FRAGMENT_SHADER, DOWN_FRAGMENT_SHADER,
  POST_VERTEX_SHADER, SPREAD_FRAGMENT_SHADER, TONE_FRAGMENT_SHADER, UP_FRAGMENT_SHADER,
} from "./detailed-post-shaders.ts";

function passMaterial(
  fragmentShader: string,
  uniforms: Record<string, { value: unknown }>,
  extra: Partial<Pick<RawShaderMaterial, "transparent" | "blending">> = {},
): RawShaderMaterial {
  return new RawShaderMaterial({
    vertexShader: POST_VERTEX_SHADER,
    fragmentShader,
    glslVersion: GLSL3,
    uniforms,
    depthTest: false,
    depthWrite: false,
    blending: NoBlending,
    transparent: false,
    ...extra,
  });
}

function makeFullscreenGeometry(): BufferGeometry {
  const geo = new BufferGeometry();
  geo.setAttribute("position", new Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
  geo.setAttribute("uv", new Float32BufferAttribute([0, 0, 2, 0, 0, 2], 2));
  return geo;
}

export class DetailedPostPass {
  private readonly renderer: WebGLRenderer;
  private readonly fsScene = new Scene();
  private readonly fsCam = new OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private readonly fsGeo = makeFullscreenGeometry();
  private readonly fsMesh: Mesh;
  private readonly colorType: typeof HalfFloatType | typeof UnsignedByteType;

  private readonly aoMat: RawShaderMaterial;
  private readonly aoBlurMat: RawShaderMaterial;
  private readonly brightMat: RawShaderMaterial;
  private readonly downMat: RawShaderMaterial;
  private readonly upMat: RawShaderMaterial;
  private readonly toneMat: RawShaderMaterial;
  private readonly spreadMat = passMaterial(SPREAD_FRAGMENT_SHADER, { tSrc: { value: null as Texture | null } });
  private readonly autoExposure: AutoExposurePass;

  private sceneRT: WebGLRenderTarget | null = null;
  private depthTex: DepthTexture | null = null;
  private aoRT: WebGLRenderTarget | null = null;
  private aoRT2: WebGLRenderTarget | null = null;
  private bloomRT: WebGLRenderTarget[] = [];
  /** The finished picture while it is smaller than the canvas, which keeps its size. */
  private smallRT: WebGLRenderTarget | null = null;
  private readonly canvas = new Vector2();
  private width = 0;
  private height = 0;

  constructor(renderer: WebGLRenderer) {
    this.renderer = renderer;
    const hasFloat = renderer.extensions.has("EXT_color_buffer_float") || renderer.extensions.has("EXT_color_buffer_half_float");
    this.colorType = hasFloat ? HalfFloatType : UnsignedByteType;
    this.aoMat = passMaterial(AO_FRAGMENT_SHADER, {
      tDepth: { value: null as Texture | null },
      uViewSpan: { value: [100, 100] },
      uRes: { value: [1, 1] },
      uReach: { value: 100 },
      uRadWorld: { value: 1.5 },
      uEye: { value: [0, 0, 0, 0] },
      uEvening: { value: 0 },
      sunShadowMap: { value: null as Texture | null },
      sunShadowParams: { value: [0, 0, 0, 0] },
      uToSun: { value: new Matrix4() },
      uSun: { value: [0, 1, 0, 0] },
    });
    this.aoBlurMat = passMaterial(AO_BLUR_FRAGMENT_SHADER, {
      tSrc: { value: null as Texture | null },
      uDir: { value: [0, 0] },
      uDepthTol: { value: 0.01 },
    });
    this.brightMat = passMaterial(BRIGHT_FRAGMENT_SHADER, {
      tSrc: { value: null as Texture | null },
      uTx: { value: [0, 0] },
      uLo: { value: 0.9 },
      uHi: { value: 1.8 },
    });
    this.downMat = passMaterial(DOWN_FRAGMENT_SHADER, {
      tSrc: { value: null as Texture | null },
      uTx: { value: [0, 0] },
    });
    this.upMat = passMaterial(UP_FRAGMENT_SHADER, {
      tSrc: { value: null as Texture | null },
      uTx: { value: [0, 0] },
      uK: { value: 0.85 },
    }, { transparent: true, blending: AdditiveBlending });
    this.toneMat = passMaterial(TONE_FRAGMENT_SHADER, {
      tScene: { value: null as Texture | null },
      tAO: { value: null as Texture | null },
      tBloom: { value: null as Texture | null },
      tAdapt: { value: null as Texture | null },
      tLocal: { value: null as Texture | null },
      tDepth: { value: null as Texture | null },
      uSrcTx: { value: [0, 0] },
      uAO: { value: 0 },
      uBloom: { value: 0.2 },
      uExposure: { value: 0.82 },
      uAutoExposure: { value: 0 },
      uVig: { value: 0.14 },
      uDay: { value: 1.0 },
      uEvening: { value: 0 },
      uMarked: { value: 0 },
    });
    this.autoExposure = new AutoExposurePass(renderer, this.fsGeo, this.colorType);
    this.fsMesh = new Mesh(this.fsGeo, this.toneMat);
    this.fsMesh.frustumCulled = false;
    this.fsScene.add(this.fsMesh);
  }

  /** Allocates/resizes HDR scene + half-res AO/bloom targets and binds the scene RT for geometry drawing. */
  begin(pixelWidth: number, pixelHeight: number): void {
    const w = Math.max(2, Math.round(pixelWidth));
    const h = Math.max(2, Math.round(pixelHeight));
    if (w !== this.width || h !== this.height || !this.sceneRT) this.resize(w, h);
    this.renderer.setRenderTarget(this.sceneRT);
    this.renderer.clear(true, true, true);
  }

  /** Runs observer-gated SSAO, gentle bloom, pure-GPU eye adaptation, and ACES filmic tone curve onto the canvas. */
  finish(viewW: number, viewH: number, scale: number, reach: number, nightGlow: number, exposure?: ExposureContext, projInv?: Matrix4): void {
    if (!this.sceneRT || !this.depthTex || !this.aoRT || !this.aoRT2 || !this.bloomRT.length) return;
    const across = viewW / Math.max(scale, 1e-4);
    const spanY = viewH / Math.max(scale, 1e-4);
    const hw = this.aoRT.width;
    const hh = this.aoRT.height;

    const aoFade = 1 - smoothstep(260, 560, across);
    const aoStrength = (DAYLIGHT_SHADE.dayAoStrength + (0.50 - DAYLIGHT_SHADE.dayAoStrength) * nightGlow) * aoFade;
    let marked = 0;
    if (aoStrength > 0.015) {
      const radWorld = Math.max(0.45, Math.min(3.2, across * 0.016));
      const au = this.aoMat.uniforms;
      au["tDepth"]!.value = this.depthTex;
      au["uViewSpan"]!.value = [across, spanY];
      au["uRes"]!.value = [hw, hh];
      au["uReach"]!.value = reach;
      au["uRadWorld"]!.value = radWorld;
      const eye = exposure?.view.perspective, far = eye ? drawnFar(eye) : 0;
      au["uEye"]!.value = eye ? [viewW / (2 * eye.focal), viewH / (2 * eye.focal), (far + eye.near) / (far - eye.near), -2 * far * eye.near / (far - eye.near)] : [0, 0, 0, 0];
      const { sun, evening = 0, view } = exposure ?? {};
      au["uEvening"]!.value = evening;
      if (evening > 0 && sun && view && projInv) {
        const { sunDir, sunGrade, sunLightMatrix, sunShadowMap, sunShadowParams } = sun, to = sunDir.value;
        au["sunShadowMap"]!.value = sunShadowMap.value;
        au["sunShadowParams"]!.value = sunShadowParams.value;
        (au["uToSun"]!.value as Matrix4).multiplyMatrices(sunLightMatrix.value, projInv);
        au["uSun"]!.value = [dot(to, view.right), -dot(to, view.down), dot(to, view.front), sunGrade.value[0]];
        marked = smoothstep(0.015, 0.1, aoStrength);
      }
      this.drawPass(this.aoMat, this.aoRT);

      const depthTol = Math.max(0.002, (radWorld * 1.4) / Math.max(reach, 1));
      this.aoBlurMat.uniforms["uDepthTol"]!.value = depthTol;
      this.aoBlurMat.uniforms["tSrc"]!.value = this.aoRT.texture;
      this.aoBlurMat.uniforms["uDir"]!.value = [1 / hw, 0];
      this.drawPass(this.aoBlurMat, this.aoRT2);

      this.aoBlurMat.uniforms["tSrc"]!.value = this.aoRT2.texture;
      this.aoBlurMat.uniforms["uDir"]!.value = [0, 1 / hh];
      this.drawPass(this.aoBlurMat, this.aoRT);
    }

    const bu = this.brightMat.uniforms;
    const bloomTop = this.bloomRT[0]!;
    bu["tSrc"]!.value = this.sceneRT.texture;
    bu["uTx"]!.value = [0.5 / bloomTop.width, 0.5 / bloomTop.height];
    bu["uLo"]!.value = 0.98 - 0.22 * nightGlow;
    bu["uHi"]!.value = 1.85 - 0.50 * nightGlow;
    this.drawPass(this.brightMat, bloomTop);
    for (let i = 1; i < this.bloomRT.length; i++) {
      const prev = this.bloomRT[i - 1]!;
      this.downMat.uniforms["tSrc"]!.value = prev.texture;
      this.downMat.uniforms["uTx"]!.value = [1 / prev.width, 1 / prev.height];
      this.drawPass(this.downMat, this.bloomRT[i]!);
    }
    for (let i = this.bloomRT.length - 2; i >= 0; i--) {
      const next = this.bloomRT[i + 1]!;
      this.upMat.uniforms["tSrc"]!.value = next.texture;
      this.upMat.uniforms["uTx"]!.value = [1 / next.width, 1 / next.height];
      this.upMat.uniforms["uK"]!.value = 0.82;
      this.drawPass(this.upMat, this.bloomRT[i]!);
    }

    const adapted = exposure
      ? this.autoExposure.update(this.sceneRT.texture, this.depthTex, this.width, this.height, exposure)
      : { texture: null, localTexture: null, active: false };

    const tu = this.toneMat.uniforms;
    tu["tScene"]!.value = this.sceneRT.texture;
    tu["tAO"]!.value = this.aoRT.texture;
    tu["tBloom"]!.value = this.bloomRT[0]!.texture;
    tu["tAdapt"]!.value = adapted.texture ?? this.bloomRT[0]!.texture;
    tu["tLocal"]!.value = adapted.localTexture ?? this.bloomRT[0]!.texture;
    tu["tDepth"]!.value = this.depthTex;
    tu["uSrcTx"]!.value = [1 / this.width, 1 / this.height];
    tu["uAO"]!.value = aoStrength;
    tu["uBloom"]!.value = 0.14 + 0.24 * nightGlow;
    tu["uExposure"]!.value = 0.96 + 0.10 * nightGlow;
    tu["uAutoExposure"]!.value = adapted.active ? 1 : 0;
    tu["uVig"]!.value = 0.09 + 0.08 * nightGlow;
    tu["uDay"]!.value = Math.max(0, 1 - nightGlow);
    tu["uEvening"]!.value = exposure?.evening ?? 0;
    tu["uMarked"]!.value = marked;
    const smaller = this.renderer.getDrawingBufferSize(this.canvas).x > this.width + 1;
    if (smaller) {
      this.smallRT ??= new WebGLRenderTarget(this.width, this.height, { depthBuffer: false, minFilter: LinearFilter, magFilter: LinearFilter });
      this.drawPass(this.toneMat, this.smallRT);
      this.spreadMat.uniforms["tSrc"]!.value = this.smallRT.texture;
    }
    this.renderer.setRenderTarget(null);
    this.renderer.clear(true, true, true);
    this.fsMesh.material = smaller ? this.spreadMat : this.toneMat;
    this.renderer.render(this.fsScene, this.fsCam);
  }

  /** Materials used by the post-process passes, for async shader compilation during mount. */
  materials(): readonly RawShaderMaterial[] {
    return [this.aoMat, this.aoBlurMat, this.brightMat, this.downMat, this.upMat, this.toneMat, this.spreadMat, ...this.autoExposure.materials()];
  }

  dispose(): void {
    this.releaseTargets();
    this.autoExposure.dispose();
    this.fsScene.clear();
    this.fsGeo.dispose();
    this.aoMat.dispose();
    this.aoBlurMat.dispose();
    this.brightMat.dispose();
    this.downMat.dispose();
    this.upMat.dispose();
    this.toneMat.dispose();
    this.spreadMat.dispose();
  }

  private drawPass(material: RawShaderMaterial, target: WebGLRenderTarget): void {
    this.fsMesh.material = material;
    this.renderer.setRenderTarget(target);
    this.renderer.render(this.fsScene, this.fsCam);
  }

  private resize(w: number, h: number): void {
    this.releaseTargets();
    this.width = w;
    this.height = h;
    const depth = new DepthTexture(w, h, UnsignedInt248Type);
    depth.format = DepthStencilFormat;
    depth.minFilter = NearestFilter;
    depth.magFilter = NearestFilter;
    this.depthTex = depth;
    this.sceneRT = new WebGLRenderTarget(w, h, {
      type: this.colorType,
      depthBuffer: true,
      stencilBuffer: true,
      depthTexture: depth,
      minFilter: LinearFilter,
      magFilter: LinearFilter,
    });
    const hw = Math.max(2, Math.min(w >> 1, 960));
    const hh = Math.max(2, Math.min(h >> 1, 600));
    const qw = Math.max(2, w >> 2);
    const qh = Math.max(2, h >> 2);
    const makeRt = (tw: number, th: number): WebGLRenderTarget => new WebGLRenderTarget(tw, th, {
      type: this.colorType,
      depthBuffer: false,
      stencilBuffer: false,
      minFilter: LinearFilter,
      magFilter: LinearFilter,
    });
    this.aoRT = makeRt(hw, hh);
    this.aoRT2 = makeRt(hw, hh);
    this.bloomRT = [
      makeRt(qw, qh),
      makeRt(Math.max(2, qw >> 1), Math.max(2, qh >> 1)),
      makeRt(Math.max(2, qw >> 2), Math.max(2, qh >> 2)),
    ];
  }

  private releaseTargets(): void {
    this.depthTex?.dispose();
    this.sceneRT?.dispose();
    this.aoRT?.dispose();
    this.aoRT2?.dispose();
    for (const rt of this.bloomRT) rt.dispose();
    this.smallRT?.dispose();
    this.smallRT = null;
    this.depthTex = null;
    this.sceneRT = null;
    this.aoRT = null;
    this.aoRT2 = null;
    this.bloomRT = [];
    this.width = 0;
    this.height = 0;
  }
}

function smoothstep(lo: number, hi: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - lo) / (hi - lo)));
  return t * t * (3 - 2 * t);
}
