// Picks the display tier for this machine and keeps frames on budget with dynamic resolution. Detection reads
// the device (cores, memory, pixel ratio, data saver, reduced motion) and a throwaway WebGL context (largest
// texture, software renderer) once; the governor then measures how soon the next display frame arrives while the world
// animates and scales the pixel ratio down when they run long, and back up when there is headroom. Looks
// only: nothing here reaches the simulation. DOM and WebGL are reached through globalThis at call time.
import {
  pinnedQuality, qualityChoice, qualityProfiles, type QualityProfile, type QualityTier,
} from "../../core/index.ts";

interface DeviceHints { hardwareConcurrency?: number; deviceMemory?: number; webdriver?: boolean; connection?: { saveData?: boolean } }

function probeGl(): { maxTexture: number; software: boolean } | null {
  const doc = globalThis.document;
  if (!doc) return null;
  const canvas = doc.createElement("canvas");
  const gl = canvas.getContext("webgl2") ?? canvas.getContext("webgl");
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
/** The profile worlds draw with now: a pinned or chosen tier, else the detected one. Automated browsers
 *  (navigator.webdriver) default to the reference tier, high, so tests draw the same on every machine. */
export function qualityProfile(): QualityProfile {
  const choice = qualityChoice();
  if (choice !== "auto") return qualityProfiles[choice];
  const hints: DeviceHints = globalThis.navigator ?? {};
  if (hints.webdriver) return qualityProfiles.high;
  detected ??= detectTier();
  return qualityProfiles[detected];
}

// Dynamic resolution: the share of the tier's pixel ratio drawn now. Only an automatic tier adjusts it, one step
// at a time and with hysteresis, so the picture never flickers between sizes: a step down waits `hold` ms after
// the last change, a step back up twice that, and only after two fast windows in a row.
export interface ResolutionGovernor { note(now: number, gap?: number): number; readonly scale: number }
const budget = { slow: 1000 / 45, fast: 1000 / 57, samples: 45 };
const steps = [1, 0.85, 0.72, 0.6, 0.5] as const;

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

const governor = resolutionGovernor(() => qualityProfile().minScale);

let sampledFrame: number | undefined;

/** Measure the display interval after a draw. On-demand scenes can leave healthy display frames idle. */
export function noteFrame(stamp = globalThis.document?.timeline?.currentTime): void {
  if (typeof stamp !== "number" || stamp === sampledFrame || typeof requestAnimationFrame !== "function" || qualityChoice() !== "auto") return;
  sampledFrame = stamp;
  requestAnimationFrame(next => governor.note(next, next - stamp));
}

/** The pixel ratio to draw at: the device's, capped by the tier, times the dynamic resolution scale. */
export function renderRatio(): number {
  const device = globalThis.devicePixelRatio || 1;
  return Math.max(0.5, Math.min(device, qualityProfile().maxPixelRatio) * resolutionScale());
}

/** The resolution scale now (1 at full resolution), for the pane's data attributes. */
export const resolutionScale = (): number => (pinnedQuality() || qualityChoice() !== "auto" ? 1 : governor.scale);
