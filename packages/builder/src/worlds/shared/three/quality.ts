// Picks the display tier for this machine and keeps frames on budget with dynamic resolution. Detection reads
// the device (cores, memory, pixel ratio, data saver, reduced motion) and a throwaway WebGL context (largest
// texture, software renderer) once; the governor then measures how soon the next display frame arrives while the world
// animates and scales the pixel ratio down when they run long, and back up when there is headroom. Looks
// only: nothing here reaches the simulation. DOM and WebGL are reached through globalThis at call time.
import {
  chosenLook, pinnedLook, renderLook, detailLimits, detailPressure, DetailRange, type DetailPressure, qualityChoice, qualityProfiles, setSoftwareFrameBudget, type QualityProfile, type QualityTier,
} from "../../core/index.ts";

import type { AxisView } from "../layout/index.ts";
import { CameraMotion, mayKeep, MotionLevel, REST_MS, WIDE, type FrameLevel } from "./motion-level.ts";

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
export interface ResolutionGovernor { note(now: number, gap?: number): number; readonly scale: number }
const budget = { slow: 1000 / 45, fast: 1000 / 57, samples: 45 };
const steps = [1, 0.85, 0.75, 0.6, 0.5] as const;

export function resolutionGovernor(minScale: () => number, hold = 4000): ResolutionGovernor {
  let step = 0, last = 0, changed = -Infinity, fastWindows = 0;
  const gaps: number[] = [];
  return {
    get scale() { return steps[step] ?? 1; },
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

// What the machine could not hold belongs to one city on one display: another one, or a window moved to a screen of
// another density, has a fair first look. The same city mounted again or beside itself goes on with what is known.
let shownCity: string | undefined, shownDensity = 0, looks = 0;
const freshLook = (): void => { looks++; detailPressure.reset(); };
/** A street world opens in this city. */
export function openDetail(city: string): void {
  if (city === shownCity) return;
  shownCity = city;
  freshLook();
}
function pressure(): DetailPressure {
  const density = globalThis.devicePixelRatio || 1;
  if (density !== shownDensity) { shownDensity = density; freshLook(); }
  return detailPressure;
}

/** Whether a chosen look has its full detail now. Detailed chosen in the menu also gives way on a machine that misses
 *  frames while quality is automatic; a look pinned by the page never does. */
const fullDetail = (): boolean => {
  return !!chosenLook() && (fixedLook() || qualityChoice() !== "auto" || !pressure().strain);
};

/** Pixels a unit of the city. An eye camera has a fixed reference scale; at altitude the ground covers fewer pixels. */
function groundScale(view: ZoomView): number {
  if (typeof view === "number") return view;
  const eye = view.perspective, height = eye ? (eye.eye[1] ?? 0) - (eye.groundY ?? 0) : 0;
  return eye && height > 0 ? Math.min(view.scale, eye.focal / height) : view.scale;
}

/** One range per view. Explicit looks retain their original selection and cache. */
export function zoomDetail(owner: object, view: ZoomView): number {
  if (fullDetail()) return 2;
  let range = ranges.get(owner);
  if (!range) ranges.set(owner, range = new DetailRange());
  const base = compactScreen() && qualityChoice() === "auto" ? "low" : qualityProfile().tier;
  const level = range.update(groundScale(view), pressure().tier(base));
  // At eye height every threshold is passed, so the lowest tier also needs a lower ceiling.
  return base === "low" && pressure().strain > 1 ? Math.min(level, 1) : level;
}

export function zoomVertices(): number {
  const base = compactScreen() && qualityChoice() === "auto" ? "low" : qualityProfile().tier;
  return fullDetail() ? detailLimits.high.vertices : pressure().vertices(base);
}

/** A phone whose camera picks the detail: no look was chosen. */
export const automaticPhone = (): boolean => !chosenLook() && phoneTier();

/** A small screen that misses frames: it goes without the bodies that only an eye close by tells apart. */
export const strained = (): boolean => automaticPhone() && pressure().strain > 0;

/** A look the page pinned, or one other than Detailed: its detail never changes with the pace. */
const fixedLook = (): boolean => { const look = chosenLook(); return !!look && (look !== "detailed" || !!pinnedLook()); };

const governor = resolutionGovernor(() => minimumScale(qualityProfile()), 2000);

/** One picture of a street view. Whether an older still city `stood` in for its own is known once it is painted and stays
 *  with it: the next picture, or one of another view, may be painted before this one is judged. */
export interface StreetPicture extends FrameLevel { readonly of: MotionLevel; readonly fits: boolean; stood: boolean }
let sampledFrame: number | undefined, asked: StreetPicture | undefined;

/** The street picture whose ratio was just asked for. Its painter takes it before anything else, also when it then paints
 *  nothing, so that it is never taken for a picture of somebody else. */
export function takePicture(): StreetPicture | undefined {
  const picture = asked;
  asked = undefined;
  return picture;
}

// A card that comes back after a lost context gets the whole city again: tiles, pictures, programs. That pace says nothing
// about the machine, and a paused city would stay at the lower detail. So nothing is judged until the city stands.
const RETURN_MS = 30_000, SETTLE_MS = 3000;
let returning = -Infinity;
/** The graphics card is back after a lost context. */
export function cardReturned(now = performance.now()): void { returning = now + RETURN_MS; }
/** Every tile in view is built: soon after, pictures count again. */
export function cityStands(now = performance.now()): void { returning = Math.min(returning, now + SETTLE_MS); }

/** Measure the display interval after a draw. On-demand scenes can leave healthy display frames idle. */
export function noteFrame(stamp = globalThis.document?.timeline?.currentTime, street?: StreetPicture): void {
  if (typeof stamp !== "number" || stamp === sampledFrame || typeof requestAnimationFrame !== "function" || qualityChoice() !== "auto") return;
  sampledFrame = stamp;
  pressure();
  const look = looks;
  requestAnimationFrame(next => {
    const gap = next - stamp, load = pressure();
    // A hidden page draws nothing, and a frame the last city or display had waiting says nothing about this one.
    if (gap <= 0 || gap > 2000 || look !== looks || stamp < returning) return;
    if (!street) governor.note(next, gap);
    else if (street.moving || !street.stood) street.of.note(next, gap, street);
    else street.of.stood(next, gap, street.level, street.fits);
    if (!globalThis.location || fixedLook()) return;
    const heap = (performance as Performance & { memory?: { usedJSHeapSize: number; jsHeapSizeLimit: number } }).memory, phone = compactScreen();
    // Fewer pixels come before less detail. A picture that still has pixels to give says nothing about its detail.
    const paced = !street || street.lowest || street.level ? gap : phone ? 35 : 20;
    load.note(next, paced, heap?.jsHeapSizeLimit ? heap.usedJSHeapSize / heap.jsHeapSizeLimit : 0, phone);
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

/** The pixel ratio of a street view: full at rest, the level of motion while its camera moves. Each view learns its own.
 *  A paused map draws no further frames by itself, so it is painted once more: sharp, soon after a softer picture, whether
 *  its camera had moved or the running city was too heavy, or a second after its still city was kept. */
export function streetPixelRatio(repaint: () => void, signal: AbortSignal): (view: AxisView) => number {
  const camera = new CameraMotion(), motion = new MotionLevel();
  let settle: ReturnType<typeof setTimeout> | undefined, shown: StreetPicture | undefined;
  signal.addEventListener("abort", () => { clearTimeout(settle); settle = undefined; if (asked?.of === motion) asked = undefined; }, { once: true });
  // The window's size may stay when it moves to a display of another density, so a paused map would keep its old picture.
  const watchDensity = (): void => globalThis.matchMedia?.(`(resolution: ${globalThis.devicePixelRatio || 1}dppx)`)
    .addEventListener?.("change", () => { watchDensity(); repaint(); }, { once: true, signal });
  watchDensity();
  return view => {
    if (qualityChoice() !== "auto") return renderRatio();
    const profile = qualityProfile(), native = nativeRatio(profile), moving = camera.moving(view, performance.now()), scale = groundScale(view);
    const ratio = motion.ratio(moving, native, view.w * view.h, profile.tier === "low" ? Math.max(.5, native * profile.minScale) : 1, renderLook() === "detailed", scale, view.w / scale > WIDE);
    // Until it is painted, the canvas still shows the last one.
    const picture = shown = asked = { ...motion.frame(moving), of: motion, fits: mayKeep(native ** 2 * view.w * view.h), stood: !!shown?.stood };
    clearTimeout(settle);
    // After a stall a running city draws first in the next display frame, and this wait is no longer the last one.
    const last = settle = signal.aborted ? undefined : setTimeout(() => requestAnimationFrame(() => {
      if (settle !== last) return;
      if (ratio < native) motion.sharpen();
      if (ratio >= native && !picture.stood) return;
      // Asked for once: a view that cannot paint now, without size or held for its hall, would ask again each second.
      picture.stood = false;
      repaint();
    }), moving || ratio < native ? REST_MS + 10 : 1000);
    return ratio;
  };
}

/** A phone, by its setting or its narrow screen: street vehicles and furniture change to lighter models earlier. */
export const phoneTier = (): boolean => qualityChoice() === "low" || (globalThis.innerWidth > 0 && globalThis.innerWidth <= 540);
