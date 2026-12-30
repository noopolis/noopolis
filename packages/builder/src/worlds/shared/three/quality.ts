// Picks the display tier for this machine and keeps frames on budget with dynamic resolution. Detection reads
// the device (cores, memory, pixel ratio, data saver, reduced motion) and a throwaway WebGL context (largest
// texture, software renderer) once; the governor then measures how soon the next display frame arrives while the world
// animates and scales the pixel ratio down when they run long, and back up when there is headroom. Looks
// only: nothing here reaches the simulation. DOM and WebGL are reached through globalThis at call time.
import {
  chosenLook, detailLimits, detailPressure, DetailRange, qualityChoice, qualityProfiles, setSoftwareFrameBudget, type QualityProfile, type QualityTier,
} from "../../core/index.ts";

import type { AxisView } from "../layout/index.ts";

interface DeviceHints { hardwareConcurrency?: number; deviceMemory?: number; webdriver?: boolean; connection?: { saveData?: boolean } }

function probeGl(): { maxTexture: number; software: boolean } | null {
  // Prefer OffscreenCanvas so the one-off capability probe never triggers DOM canvas webglcontextlost listeners.
  const canvas = typeof OffscreenCanvas === "function" ? new OffscreenCanvas(1, 1)
    : globalThis.document?.createElement("canvas");
  if (!canvas) return null;
  const gl = (canvas.getContext("webgl2") ?? canvas.getContext("webgl")) as WebGLRenderingContext | null;
  if (!gl) return null;
  const info = gl.getExtension("WEBGL_debug_renderer_info");
  const name = String(info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER));
  const result = { maxTexture: Number(gl.getParameter(gl.MAX_TEXTURE_SIZE)) || 0, software: /swiftshader|llvmpipe|software|basic render/i.test(name) };
  gl.getExtension("WEBGL_lose_context")?.loseContext();
  return result;
}

/** The tier this machine can carry, from what the browser reports. */
export function detectTier(hints: DeviceHints = globalThis.navigator ?? {}, gl = probeGl(),
  reduced = !!globalThis.matchMedia?.("(prefers-reduced-motion: reduce)").matches): QualityTier {
  const cores = hints.hardwareConcurrency ?? 4, memory = hints.deviceMemory ?? 4;
  if (!gl || gl.software || cores <= 2 || memory <= 2 || gl.maxTexture < 4096) return "low";
  const ceiling: QualityTier = hints.connection?.saveData || reduced ? "medium" : "high";
  return cores >= 8 && memory >= 8 && gl.maxTexture >= 8192 ? ceiling : "medium";
}

let detected: QualityTier | null = null;
let softwareGl: boolean | null = null;
const softwareWebdriverProfile: QualityProfile = Object.freeze({
  ...qualityProfiles.low,
  maxPixelRatio: 0.5,
  weather: true,
});

/** True when WebGL runs on a software rasterizer (SwiftShader, llvmpipe, basic render). */
export function isSoftwareWebGl(): boolean {
  if (softwareGl === null) {
    softwareGl = probeGl()?.software ?? false;
    if (softwareGl) setSoftwareFrameBudget(true);
  }
  return softwareGl;
}

/** The profile worlds draw with now: a pinned or chosen tier, else the detected one. Automated browsers
 *  (navigator.webdriver) default to the reference tier, high, on hardware GPUs; on software WebGL without an
 *  explicit ?quality= pin they drop MSAA and shadow maps so functional suites stay responsive while weather and
 *  pinned ?quality=high checks keep full fidelity. */
export function qualityProfile(): QualityProfile {
  const software = isSoftwareWebGl();
  const choice = qualityChoice();
  if (choice !== "auto") return qualityProfiles[choice];
  const hints: DeviceHints = globalThis.navigator ?? {};
  if (!software && compactScreen() && !chosenLook()) {
    detected ??= detectTier();
    return qualityProfiles[detected === "high" ? "medium" : detected];
  }
  if (hints.webdriver) {
    return software ? softwareWebdriverProfile : qualityProfiles.high;
  }
  detected ??= detectTier();
  return qualityProfiles[detected];
}

// Dynamic resolution: the share of the tier's pixel ratio drawn now. Only an automatic tier adjusts it, one step
// at a time and with hysteresis, so the picture never flickers between sizes: a step down waits `hold` ms after
// the last change, a step back up twice that, and only after two fast windows in a row.
export interface ResolutionGovernor { note(now: number, gap?: number): number; readonly scale: number; reset(): void }
const budget = { slow: 1000 / 45, fast: 1000 / 57, samples: 45 };
const steps = [1, 0.85, 0.75, 0.6, 0.5] as const;

export function resolutionGovernor(minScale: () => number, hold = 4000): ResolutionGovernor {
  let step = 0, last = 0, changed = -Infinity, fastWindows = 0;
  const gaps: number[] = [];
  return {
    get scale() { return steps[step] ?? 1; },
    reset() {
      step = last = fastWindows = gaps.length = 0;
      changed = -Infinity;
    },
    note(now, gap = now - last) {
      if (now - last > 100) { gaps.length = 0; fastWindows = 0; }
      last = now;
      if (gap <= 0 || gap > 100) return this.scale;
      gaps.push(gap);
      if (gaps.length < budget.samples) return this.scale;
      const median = [...gaps].sort((a, b) => a - b)[gaps.length >> 1] ?? 0;
      gaps.length = 0;
      fastWindows = median < budget.fast ? fastWindows + 1 : 0;
      const lower = steps[step + 1];
      if (median > budget.slow && lower !== undefined && lower >= minScale() && now - changed >= hold) {
        step++;
        changed = now;
      } else if (fastWindows >= 2 && step > 0 && now - changed >= hold * 2) {
        step--;
        changed = now;
        fastWindows = 0;
      }
      return this.scale;
    },
  };
}

function nativeRatio(profile: QualityProfile): number {
  return Math.min(globalThis.devicePixelRatio || 1, profile.maxPixelRatio);
}

// Downsampling an already 1x canvas or using a fractional ratio (like 1.7x or 1.5x on 2x)
// makes thin windows beat and shimmer on every CSS-pixel pan. Keep a full sample per CSS
// pixel and step reduced ratios cleanly to whole CSS-pixel densities, leaving low tier its escape hatch.
function minimumScale(profile: QualityProfile): number {
  return profile.tier === "low" ? profile.minScale : Math.min(1, 1 / nativeRatio(profile));
}

function scaledRatio(profile: QualityProfile, scale: number): number {
  const native = nativeRatio(profile);
  if (profile.tier === "low") return Math.max(0.5, native * Math.max(profile.minScale, scale));
  if (scale >= 1) return native;
  return Math.max(1, Math.floor(native * scale));
}

const compactScreen = (): boolean => globalThis.innerWidth <= 640 && (globalThis.navigator?.maxTouchPoints ?? 0) > 0;
const ranges = new WeakMap<object, DetailRange>();

export type ZoomView = number | Pick<AxisView, "perspective" | "scale">;

/** One range per view. Explicit looks retain their original selection and cache. */
export function zoomDetail(owner: object, view: ZoomView): number {
  if (chosenLook()) return 2;
  let range = ranges.get(owner);
  if (!range) ranges.set(owner, range = new DetailRange());
  const base = compactScreen() && qualityChoice() === "auto" ? "low" : qualityProfile().tier;
  // An eye camera has a fixed reference scale. At altitude the ground covers fewer pixels.
  const eye = typeof view === "number" ? undefined : view.perspective;
  const scale = typeof view === "number" ? view : view.scale;
  const height = eye && (eye.eye[1] ?? 0) - (eye.groundY ?? 0);
  const level = range.update(eye && height && height > 0 ? Math.min(scale, eye.focal / height) : scale, detailPressure.tier(base));
  // At eye height every threshold is passed, so the lowest tier also needs a lower ceiling.
  return base === "low" && detailPressure.strain > 1 ? Math.min(level, 1) : level;
}

export function zoomVertices(): number {
  const base = compactScreen() && qualityChoice() === "auto" ? "low" : qualityProfile().tier;
  return chosenLook() ? detailLimits.high.vertices : detailPressure.vertices(base);
}

/** A phone whose camera picks the detail: no look was chosen. */
export const automaticPhone = (): boolean => !chosenLook() && phoneTier();

/** A small screen that misses frames: it goes without the bodies that only an eye close by tells apart. */
export const strained = (): boolean => automaticPhone() && detailPressure.strain > 0;

const governor = resolutionGovernor(() => minimumScale(qualityProfile()), 2000);

let sampledFrame: number | undefined;

/** Measure the display interval after a draw. On-demand scenes can leave healthy display frames idle. */
export function noteFrame(stamp = globalThis.document?.timeline?.currentTime): void {
  if (typeof stamp !== "number" || stamp === sampledFrame || typeof requestAnimationFrame !== "function" || qualityChoice() !== "auto") return;
  sampledFrame = stamp;
  requestAnimationFrame(next => {
    governor.note(next, next - stamp);
    if (!globalThis.location || chosenLook()) return;
    const heap = (performance as Performance & { memory?: { usedJSHeapSize: number; jsHeapSizeLimit: number } }).memory;
    detailPressure.note(next, next - stamp, heap?.jsHeapSizeLimit ? heap.usedJSHeapSize / heap.jsHeapSizeLimit : 0, compactScreen());
  });
}

/** The pixel ratio to draw at: the device's, capped by the tier, times the dynamic resolution scale. */
export function renderRatio(): number {
  const profile = qualityProfile();
  return scaledRatio(profile, qualityChoice() === "auto" ? governor.scale : 1);
}

/** The effective scale includes the floor in case the window just changed screens. */
export function resolutionScale(profile = qualityProfile()): number {
  if (qualityChoice() !== "auto") return 1;
  return scaledRatio(profile, governor.scale) / nativeRatio(profile);
}

// A paused map has no future animation frames to drive recovery. Repaint it once at
// rest. During continuous playback the ordinary fast windows decide when to step up.
export function streetPixelRatio(repaint: () => void, signal: AbortSignal): () => number {
  let idle: ReturnType<typeof setTimeout> | undefined;
  signal.addEventListener("abort", () => clearTimeout(idle), { once: true });
  return () => {
    const ratio = renderRatio();
    if (idle !== undefined) clearTimeout(idle);
    if (resolutionScale() < 1 && !signal.aborted) {
      idle = setTimeout(() => {
        idle = undefined;
        governor.reset();
        repaint();
      }, 320);
    }
    return ratio;
  };
}

/** A phone, by its setting or its narrow screen: street vehicles and furniture change to lighter models earlier. */
export const phoneTier = (): boolean => qualityChoice() === "low" || (globalThis.innerWidth > 0 && globalThis.innerWidth <= 540);
