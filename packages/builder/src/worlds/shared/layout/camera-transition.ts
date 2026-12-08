// Pure camera transition planner and easing curves (DOM-free).
// Decides whether a move across the world should fly (zoom out, travel, zoom back in),
// glide directly (nearby target or already zoomed out), or cut (quick fade out and in).
import type { CameraTransition } from "../../contract/preferences.ts";

export type TransitionKind = "fly" | "glide" | "cut";

export interface TransitionInput {
  fromScale: number;
  toScale: number;
  // Screen-space offset from viewport center to destination center in the starting camera.
  dx: number;
  dy: number;
  viewportWidth: number;
  viewportHeight: number;
  // Optional lower bound on zoom-out scale (such as the city overview fit).
  minScale?: number | undefined;
  mode: CameraTransition;
  reducedMotion?: boolean | undefined;
}

export interface TransitionPlan {
  kind: TransitionKind;
  durationMs: number;
  distance: number;
  travelScreens: number;
  cruiseScale: number;
  arcDepth: number;
}

const clamp = (value: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, value));

// Travel beyond this many viewport spans at the lower zoom level warrants a zoom-out arc.
const FLY_THRESHOLD_SCREENS = 0.85;
const CUT_DURATION_MS = 280;
// The longest a glide between nearby views lasts; a camera that glides has arrived by then.
export const GLIDE_MAX_MS = 1100;
const CUT_SWAP_T = 0.46;

export const easeSmooth = (t: number): number => {
  const u = clamp(t, 0, 1);
  return u * u * (3 - 2 * u);
};

export const easeInOutCubic = (t: number): number => {
  const u = clamp(t, 0, 1);
  return u < 0.5 ? 4 * u * u * u : 1 - (-2 * u + 2) ** 3 / 2;
};

/** Computes a camera transition plan from camera geometry and user preference. */
export function planCameraTransition(input: TransitionInput): TransitionPlan {
  const fromScale = Math.max(1e-6, input.fromScale);
  const toScale = Math.max(1e-6, input.toScale);
  const screenDist = Math.hypot(input.dx, input.dy);
  const distance = screenDist / fromScale;
  const viewportSpan = Math.max(1, Math.min(input.viewportWidth, input.viewportHeight));
  const lowScale = Math.min(fromScale, toScale);
  const highScale = Math.max(fromScale, toScale);
  const travelScreens = (distance * lowScale) / viewportSpan;
  const zoomRatio = highScale / lowScale;

  if (input.mode === "cut") {
    return {
      kind: "cut",
      durationMs: input.reducedMotion ? 0 : CUT_DURATION_MS,
      distance,
      travelScreens,
      cruiseScale: lowScale,
      arcDepth: 0,
    };
  }

  if (travelScreens > FLY_THRESHOLD_SCREENS) {
    const desired = (viewportSpan * 0.55) / Math.max(1e-6, distance);
    const floor = input.minScale && input.minScale > 0
      ? Math.min(lowScale * 0.85, input.minScale * 0.9)
      : lowScale * 0.08;
    const cruiseScale = Math.max(floor, Math.min(lowScale * 0.85, desired));
    const midGeoScale = Math.sqrt(fromScale * toScale);
    const arcDepth = Math.max(0, Math.log(midGeoScale / Math.max(1e-6, cruiseScale)));
    const durationMs = Math.round(clamp(1050 + Math.log1p(travelScreens) * 320 + arcDepth * 140, 1050, 1950));
    return { kind: "fly", durationMs, distance, travelScreens, cruiseScale, arcDepth };
  }

  const durationMs = Math.round(clamp(640 + travelScreens * 350 + Math.log(zoomRatio) * 80, 640, GLIDE_MAX_MS));
  return { kind: "glide", durationMs, distance, travelScreens, cruiseScale: lowScale, arcDepth: 0 };
}

/** Zoom multiplier along a fly-to arc: dips smoothly to cruiseScale at t = 0.5, exact at endpoints. */
export function flyZoom(initialZoom: number, finalZoom: number, arcDepth: number, t: number): number {
  if (t <= 0) return initialZoom;
  if (t >= 1) return finalZoom;
  const baseLog = Math.log(Math.max(1e-6, initialZoom)) * (1 - t) + Math.log(Math.max(1e-6, finalZoom)) * t;
  const bump = Math.sin(Math.PI * t);
  return Math.exp(baseLog - arcDepth * bump);
}

/** Veil opacity (0..0.92) and whether the camera should have swapped to the destination during a cut. */
export function cutVeil(t: number): { opacity: number; swapped: boolean } {
  const u = clamp(t, 0, 1);
  if (u < CUT_SWAP_T) {
    return { opacity: easeSmooth(u / CUT_SWAP_T) * 0.92, swapped: false };
  }
  const fadeIn = (u - CUT_SWAP_T) / (1 - CUT_SWAP_T);
  return { opacity: (1 - easeSmooth(fadeIn)) * 0.92, swapped: true };
}
