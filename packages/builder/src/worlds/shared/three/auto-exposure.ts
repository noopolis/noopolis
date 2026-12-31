// Pure-GPU auto exposure (eye adaptation) pass for the Detailed look.
// Measures a 64x36 center-weighted log-luminance histogram before tone mapping, trims the top 5%
// (sky and lamps), adapts asymmetrically (0.6 s brighter, 1.2 s darker) with altitude and night
// guards, and jumps immediately when the clock is frozen so stills and recordings are repeatable.
import { CITY_UNIT } from "@noopolis/model";
import {
  GLSL3, HalfFloatType, LinearFilter, Mesh, NearestFilter, NoBlending, OrthographicCamera,
  RawShaderMaterial, Scene, UnsignedByteType, WebGLRenderTarget,
  type BufferGeometry, type Texture, type WebGLRenderer,
} from "three";
import type { AxisView } from "./axis-camera.ts";
import type { SunShadowPass } from "./sun-shadow-pass.ts";
import { POST_VERTEX_SHADER } from "./detailed-post-shaders.ts";
import {
  AUTO_EXPOSURE_BINS, AUTO_EXPOSURE_LOCAL_H, AUTO_EXPOSURE_LOCAL_W,
  EXPOSURE_ADAPT_FRAGMENT_SHADER, HIST_REDUCE_FRAGMENT_SHADER,
  HIST_ROW_FRAGMENT_SHADER, LOCAL_GRID_FRAGMENT_SHADER, LUM_DOWNSAMPLE_FRAGMENT_SHADER,
} from "./auto-exposure-shaders.ts";

export const AUTO_EXPOSURE = Object.freeze({
  meterWidth: 64,
  meterHeight: 36,
  bins: AUTO_EXPOSURE_BINS,
  /** Target center-weighted linear log-average luminance (calibrated so sunny open squares stay near 0 stops). */
  targetKey: 0.155,
  minStops: -0.7,
  maxDayStops: 1.6,
  /** Input stop ceiling at night (0.24 input EV yields <= 0.40 output EV after ACES dark-toe contrast). */
  maxNightStops: 0.24,
  tauBrighterSec: 0.6,
  tauDarkerSec: 1.2,
  eyeHeightM: 4,
  aerialHeightM: 40,
  roofBoostStartM: 18,
  roofBoostEndM: 32,
  deadzoneStops: 0.06,
  teleportJumpUnits: 8,
});

export interface ExposureContext {
  readonly view: AxisView;
  readonly nightGlow: number;
  readonly groundY?: number | undefined;
  readonly indoor?: boolean | undefined;
  readonly clock?: number | undefined;
  readonly sunElevation?: number | undefined;
  /** How far the evening shade has set in (EVENING_SHADE), 0..1. */
  readonly evening?: number | undefined;
  /** The sun and its shadow map, for what is told from shade in the evening. */
  readonly sun?: Pick<SunShadowPass["uniforms"], "sunDir" | "sunGrade" | "sunLightMatrix" | "sunShadowMap" | "sunShadowParams"> | undefined;
  readonly captureMode?: boolean | undefined;
  readonly nowMs?: number | undefined;
}

export interface ExposureStrength {
  readonly base: number;
  readonly roofBoost: number;
}

export interface AdaptationClockState {
  initialized: boolean;
  lastClock: number | null;
  lastNowMs: number | null;
  lastEye: readonly [number, number, number] | null;
  lastPersp: boolean | null;
  lastGlow: number | null;
  lastSunEl: number | null;
}

export function createAdaptationClockState(): AdaptationClockState {
  return {
    initialized: false,
    lastClock: null,
    lastNowMs: null,
    lastEye: null,
    lastPersp: null,
    lastGlow: null,
    lastSunEl: null,
  };
}

function clamp(x: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, x));
}

function smoothstep(lo: number, hi: number, x: number): number {
  const t = clamp((x - lo) / (hi - lo), 0, 1);
  return t * t * (3 - 2 * t);
}

/** Camera height above ground in metres for both perspective and parallel views. */
export function cameraAltitudeMetres(view: AxisView, groundY = 0): number {
  if (view.perspective) {
    const eye = view.perspective.airEye ?? view.perspective.eye;
    const base = view.perspective.groundY ?? groundY;
    return Math.max(0, ((eye[1] ?? 0) - base) * CITY_UNIT);
  }
  // Equivalent height for a parallel camera matching a ~50 deg vertical FOV.
  const fovHalf = 1 / (2 * Math.tan((25 * Math.PI) / 180));
  const reachUnits = (view.h * fovHalf) / Math.max(view.scale, 1e-4);
  const sinTilt = Math.max(0.14, Math.abs(view.front[1] ?? 0.5));
  return reachUnits * sinTilt * CITY_UNIT;
}

/** Full strength at eye height (<=4 m) or indoors, fading smoothly to zero at 40 m so aerial views never change. */
export function exposureStrength(altitudeMetres: number, indoor: boolean): ExposureStrength {
  if (indoor) return { base: 1, roofBoost: 1 };
  if (altitudeMetres >= AUTO_EXPOSURE.aerialHeightM) return { base: 0, roofBoost: 0 };
  const base = 1 - smoothstep(AUTO_EXPOSURE.eyeHeightM, AUTO_EXPOSURE.aerialHeightM, altitudeMetres);
  const roofBoost = 1 - smoothstep(AUTO_EXPOSURE.roofBoostStartM, AUTO_EXPOSURE.roofBoostEndM, altitudeMetres);
  return { base, roofBoost };
}

/** Allowed stop offsets around today's fixed exposure: [-0.7, +1.6] by day, capped at +0.4 by night. */
export function exposureStopLimits(nightGlow: number): readonly [number, number] {
  const night = smoothstep(0.15, 0.85, clamp(nightGlow, 0, 1));
  const maxStops = night >= 1 ? AUTO_EXPOSURE.maxNightStops
    : night <= 0 ? AUTO_EXPOSURE.maxDayStops
      : AUTO_EXPOSURE.maxDayStops + (AUTO_EXPOSURE.maxNightStops - AUTO_EXPOSURE.maxDayStops) * night;
  return [AUTO_EXPOSURE.minStops, maxStops];
}

/** Resolves dt (seconds) and whether adaptation must snap immediately for frozen clocks, stills or cuts. */
export function resolveAdaptationStep(
  state: AdaptationClockState,
  ctx: Pick<ExposureContext, "view" | "nightGlow" | "clock" | "sunElevation" | "captureMode" | "nowMs">,
): { readonly dt: number; readonly snap: boolean } {
  const nowMs = ctx.nowMs ?? (typeof performance !== "undefined" ? performance.now() : 0);
  const isPersp = !!ctx.view.perspective;
  const eyeSrc = ctx.view.perspective ? (ctx.view.perspective.airEye ?? ctx.view.perspective.eye) : null;
  const eye: readonly [number, number, number] | null = eyeSrc ? [eyeSrc[0] ?? 0, eyeSrc[1] ?? 0, eyeSrc[2] ?? 0] : null;
  const clock = ctx.clock !== undefined && Number.isFinite(ctx.clock) ? ctx.clock : null;
  const sunEl = ctx.sunElevation !== undefined && Number.isFinite(ctx.sunElevation) ? ctx.sunElevation : null;

  let snap = !state.initialized;
  if (state.lastPersp !== null && state.lastPersp !== isPersp) snap = true;
  if (eye && state.lastEye) {
    const jump = Math.hypot(eye[0] - state.lastEye[0], eye[1] - state.lastEye[1], eye[2] - state.lastEye[2]);
    if (jump > AUTO_EXPOSURE.teleportJumpUnits) snap = true;
  }
  if (state.lastGlow !== null && Math.abs(ctx.nightGlow - state.lastGlow) > 0.08) snap = true;
  if (sunEl !== null && state.lastSunEl !== null && Math.abs(sunEl - state.lastSunEl) > 4) snap = true;

  let dt = 0;
  if (ctx.captureMode) {
    if (clock === null || state.lastClock === null) {
      snap = true;
    } else {
      const dtClock = clock - state.lastClock;
      if (dtClock <= 1e-6 || dtClock > 2.0) snap = true;
      else dt = dtClock;
    }
  } else if (clock === null) {
    // No simulation clock supplied (static still or headless render test): snap deterministically.
    snap = true;
  } else {
    const dtWall = state.lastNowMs !== null ? (nowMs - state.lastNowMs) / 1000 : 0;
    const clockFrozen = state.lastClock !== null && Math.abs(clock - state.lastClock) <= 1e-6;
    const clockRewound = state.lastClock !== null && clock < state.lastClock - 1e-6;
    if (dtWall <= 1e-5 || dtWall > 1.0 || clockRewound) {
      snap = true;
    } else if (clockFrozen && state.lastGlow !== null && Math.abs(ctx.nightGlow - state.lastGlow) > 1e-4) {
      snap = true;
    } else {
      dt = Math.min(0.25, dtWall);
    }
  }

  state.initialized = true;
  state.lastClock = clock;
  state.lastNowMs = nowMs;
  state.lastEye = eye;
  state.lastPersp = isPersp;
  state.lastGlow = ctx.nightGlow;
  state.lastSunEl = sunEl;
  return { dt, snap };
}

function makeMat(fragmentShader: string, uniforms: Record<string, { value: unknown }>): RawShaderMaterial {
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

function makeRt(w: number, h: number, type: typeof HalfFloatType | typeof UnsignedByteType, linear: boolean): WebGLRenderTarget {
  return new WebGLRenderTarget(w, h, {
    type,
    depthBuffer: false,
    stencilBuffer: false,
    minFilter: linear ? LinearFilter : NearestFilter,
    magFilter: linear ? LinearFilter : NearestFilter,
  });
}

export class AutoExposurePass {
  private readonly renderer: WebGLRenderer;
  private readonly fsScene: Scene;
  private readonly fsCam: OrthographicCamera;
  private readonly fsMesh: Mesh;
  private readonly rtType: typeof HalfFloatType | typeof UnsignedByteType;

  private readonly lumMat: RawShaderMaterial;
  private readonly localMat: RawShaderMaterial;
  private readonly histRowMat: RawShaderMaterial;
  private readonly histReduceMat: RawShaderMaterial;
  private readonly adaptMat: RawShaderMaterial;

  private lumRT: WebGLRenderTarget | null = null;
  private localRT: WebGLRenderTarget | null = null;
  private histRowRT: WebGLRenderTarget | null = null;
  private histRT: WebGLRenderTarget | null = null;
  private adaptRT: [WebGLRenderTarget, WebGLRenderTarget] | null = null;
  private adaptIndex = 0;
  private fromAerial = true;
  private readonly clockState = createAdaptationClockState();

  constructor(
    renderer: WebGLRenderer,
    fsGeo: BufferGeometry,
    colorType: typeof HalfFloatType | typeof UnsignedByteType,
  ) {
    this.renderer = renderer;
    this.rtType = colorType;
    this.fsScene = new Scene();
    this.fsCam = new OrthographicCamera(-1, 1, 1, -1, 0, 1);

    this.lumMat = makeMat(LUM_DOWNSAMPLE_FRAGMENT_SHADER, {
      tScene: { value: null as Texture | null },
      tDepth: { value: null as Texture | null },
      uSrcTx: { value: [0, 0] },
    });
    this.localMat = makeMat(LOCAL_GRID_FRAGMENT_SHADER, {
      tLum: { value: null as Texture | null },
      uMeterSize: { value: [AUTO_EXPOSURE.meterWidth, AUTO_EXPOSURE.meterHeight] },
    });
    this.histRowMat = makeMat(HIST_ROW_FRAGMENT_SHADER, {
      tLum: { value: null as Texture | null },
      uWidth: { value: AUTO_EXPOSURE.meterWidth },
    });
    this.histReduceMat = makeMat(HIST_REDUCE_FRAGMENT_SHADER, {
      tHistRow: { value: null as Texture | null },
      uHeight: { value: AUTO_EXPOSURE.meterHeight },
    });
    this.adaptMat = makeMat(EXPOSURE_ADAPT_FRAGMENT_SHADER, {
      tHist: { value: null as Texture | null },
      tPrev: { value: null as Texture | null },
      uParams: { value: [AUTO_EXPOSURE.targetKey, AUTO_EXPOSURE.minStops, AUTO_EXPOSURE.maxDayStops, 1] },
      uTiming: { value: [0, AUTO_EXPOSURE.tauBrighterSec, AUTO_EXPOSURE.tauDarkerSec, 1] },
      uRoof: { value: [1, AUTO_EXPOSURE.deadzoneStops, 1] },
    });

    this.fsMesh = new Mesh(fsGeo, this.lumMat);
    this.fsMesh.frustumCulled = false;
    this.fsScene.add(this.fsMesh);
  }

  materials(): readonly RawShaderMaterial[] {
    return [this.lumMat, this.localMat, this.histRowMat, this.histReduceMat, this.adaptMat];
  }

  /** Runs pure-GPU brightness measurement and adaptation. Returns null texture when aerial view is completely untouched. */
  update(
    sceneTex: Texture,
    depthTex: Texture,
    srcWidth: number,
    srcHeight: number,
    ctx: ExposureContext,
  ): { readonly texture: Texture | null; readonly localTexture: Texture | null; readonly active: boolean } {
    const altitude = cameraAltitudeMetres(ctx.view, ctx.groundY ?? 0);
    const { base, roofBoost } = exposureStrength(altitude, !!ctx.indoor);
    const { dt, snap } = resolveAdaptationStep(this.clockState, ctx);

    // Pure aerial view (>= 40 m, outdoor): when snapped or never adapted, skip GPU metering entirely (0 changed pixels).
    if (base <= 1e-4 && roofBoost <= 1e-4 && (snap || !this.adaptRT)) {
      this.fromAerial = true;
      return { texture: null, localTexture: null, active: false };
    }

    const effectiveSnap = snap || !this.adaptRT;
    const resetPrev = this.fromAerial ? 1 : 0;
    this.fromAerial = false;
    this.ensureTargets();
    const lumRT = this.lumRT!;
    const localRT = this.localRT!;
    const histRowRT = this.histRowRT!;
    const histRT = this.histRT!;
    const [rt0, rt1] = this.adaptRT!;
    const prevRT = this.adaptIndex === 0 ? rt0 : rt1;
    const nextRT = this.adaptIndex === 0 ? rt1 : rt0;

    this.lumMat.uniforms["tScene"]!.value = sceneTex;
    this.lumMat.uniforms["tDepth"]!.value = depthTex;
    this.lumMat.uniforms["uSrcTx"]!.value = [1 / Math.max(srcWidth, 1), 1 / Math.max(srcHeight, 1)];
    this.drawPass(this.lumMat, lumRT);

    this.localMat.uniforms["tLum"]!.value = lumRT.texture;
    this.drawPass(this.localMat, localRT);

    this.histRowMat.uniforms["tLum"]!.value = lumRT.texture;
    this.drawPass(this.histRowMat, histRowRT);

    this.histReduceMat.uniforms["tHistRow"]!.value = histRowRT.texture;
    this.drawPass(this.histReduceMat, histRT);

    const [minStops, maxStops] = exposureStopLimits(ctx.nightGlow);
    this.adaptMat.uniforms["tHist"]!.value = histRT.texture;
    this.adaptMat.uniforms["tPrev"]!.value = prevRT.texture;
    this.adaptMat.uniforms["uParams"]!.value = [AUTO_EXPOSURE.targetKey, minStops, maxStops, base];
    this.adaptMat.uniforms["uTiming"]!.value = [dt, AUTO_EXPOSURE.tauBrighterSec, AUTO_EXPOSURE.tauDarkerSec, effectiveSnap ? 1 : 0];
    this.adaptMat.uniforms["uRoof"]!.value = [roofBoost, AUTO_EXPOSURE.deadzoneStops, resetPrev];
    this.drawPass(this.adaptMat, nextRT);

    this.adaptIndex = this.adaptIndex === 0 ? 1 : 0;
    return { texture: nextRT.texture, localTexture: localRT.texture, active: true };
  }

  dispose(): void {
    this.lumRT?.dispose();
    this.localRT?.dispose();
    this.histRowRT?.dispose();
    this.histRT?.dispose();
    this.adaptRT?.[0].dispose();
    this.adaptRT?.[1].dispose();
    this.lumRT = null;
    this.localRT = null;
    this.histRowRT = null;
    this.histRT = null;
    this.adaptRT = null;
    this.fsScene.clear();
    this.lumMat.dispose();
    this.localMat.dispose();
    this.histRowMat.dispose();
    this.histReduceMat.dispose();
    this.adaptMat.dispose();
  }

  private ensureTargets(): void {
    if (this.lumRT) return;
    this.lumRT = makeRt(AUTO_EXPOSURE.meterWidth, AUTO_EXPOSURE.meterHeight, this.rtType, false);
    this.localRT = makeRt(AUTO_EXPOSURE_LOCAL_W, AUTO_EXPOSURE_LOCAL_H, this.rtType, true);
    this.histRowRT = makeRt(AUTO_EXPOSURE.bins, AUTO_EXPOSURE.meterHeight, this.rtType, false);
    this.histRT = makeRt(AUTO_EXPOSURE.bins, 1, this.rtType, false);
    this.adaptRT = [makeRt(1, 1, this.rtType, false), makeRt(1, 1, this.rtType, false)];
  }

  private drawPass(material: RawShaderMaterial, target: WebGLRenderTarget): void {
    this.fsMesh.material = material;
    this.renderer.setRenderTarget(target);
    this.renderer.render(this.fsScene, this.fsCam);
  }
}
