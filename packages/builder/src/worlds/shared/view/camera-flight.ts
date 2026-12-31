import { effectiveCameraTransition, prefersReducedMotion } from "../../core/index.ts";
import {
  CUT_SWAP_T, cutVeil, easeInOutCubic, easeSmooth, flyZoom, planCameraTransition, type TransitionPlan,
} from "../layout/index.ts";
import type { SceneCamera } from "../layout/index.ts";

// The orbit state a flight moves: the view angles, the zoom and the pan.
export interface FlightState { yaw: number; tilt: number; zoom: number; orbitPan: { x: number; y: number } }
export type Pose = (t: number) => void;

export interface FlyToOptions {
  offsetX?: number | undefined;
  offsetY?: number | undefined;
  minScale?: number | undefined;
  done?: (() => void) | undefined;
}

export interface CameraFlight {
  start(pose: Pose, done?: () => void, plan?: TransitionPlan): void;
  flyTo(state: FlightState, from: SceneCamera, to: SceneCamera, baseFit: number, draw: () => void, options?: FlyToOptions): TransitionPlan;
  cancel(): void;
  readonly active: boolean;
  /** Destination camera of the active `flyTo`, or null when idle. */
  readonly target: SceneCamera | null;
}

// Rebase the displayed view onto the destination's pivot without moving it on screen.
// With a fly plan (arcDepth > 0), zooms out over the city and pans proportionally to world scale.
export function framingPose(
  state: FlightState,
  from: SceneCamera,
  to: SceneCamera,
  baseFit: number,
  offsetX = 0,
  offsetY = 0,
  plan?: TransitionPlan,
): Pose {
  const at = from.project(to.center);
  const dx = at.x + offsetX - to.w / 2, dy = at.y + offsetY - to.h / 2;
  const yaw = state.yaw, tilt = state.tilt;
  const angle = Math.atan2(-from.right[2], from.right[0]) - yaw;
  const yawOffset = Math.atan2(Math.sin(angle), Math.cos(angle));
  const tiltOffset = Math.asin(from.front[1]) - tilt;
  const initialZoom = from.scale / baseFit, finalZoom = to.scale / baseFit;
  const arcDepth = plan?.kind === "fly" ? plan.arcDepth : 0;

  if (arcDepth > 0) {
    return t => {
      const s = easeInOutCubic(t);
      state.yaw = yaw + yawOffset * (1 - s);
      state.tilt = tilt + tiltOffset * (1 - s);
      state.zoom = t >= 1 ? finalZoom : flyZoom(initialZoom, finalZoom, arcDepth, t);
      const scaleRatio = (state.zoom * baseFit) / Math.max(1e-6, from.scale);
      state.orbitPan = t >= 1 ? { x: 0, y: 0 } : { x: dx * (1 - s) * scaleRatio, y: dy * (1 - s) * scaleRatio };
    };
  }

  return t => {
    state.yaw = yaw + yawOffset * (1 - t);
    state.tilt = tilt + tiltOffset * (1 - t);
    state.zoom = t === 1 ? finalZoom : initialZoom * (finalZoom / initialZoom) ** t;
    state.orbitPan = { x: dx * (1 - t), y: dy * (1 - t) };
  };
}

function defaultPlan(reduced: boolean): TransitionPlan {
  const mode = effectiveCameraTransition(undefined, reduced);
  return {
    kind: mode === "cut" ? "cut" : "glide",
    durationMs: mode === "cut" ? (reduced ? 0 : 280) : 640,
    distance: 0,
    travelScreens: 0,
    cruiseScale: 1,
    arcDepth: 0,
  };
}

export function cameraFlight(signal: AbortSignal, host?: HTMLElement): CameraFlight {
  const motion = typeof matchMedia === "function" ? matchMedia("(prefers-reduced-motion: reduce)") : null;
  let frame = 0, arrive: (() => void) | null = null, veil: HTMLDivElement | null = null, target: SceneCamera | null = null;

  function ensureVeil(): HTMLDivElement | null {
    if (!host) return null;
    if (veil && veil.isConnected) return veil;
    const container = host.querySelector<HTMLElement>(".orbit-space") ?? host;
    const el = document.createElement("div");
    el.className = "camera-cut-veil";
    el.setAttribute("aria-hidden", "true");
    el.hidden = true;
    container.append(el);
    veil = el;
    return el;
  }

  function clearVisuals(): void {
    if (veil) {
      veil.hidden = true;
      veil.style.opacity = "0";
    }
    if (host) {
      delete host.dataset["cameraTransition"];
      delete host.dataset["cameraTransitionProgress"];
      delete host.dataset["cameraTransitionFade"];
    }
  }

  function cancel(): void {
    cancelAnimationFrame(frame);
    frame = 0;
    arrive = null;
    target = null;
    clearVisuals();
  }

  function start(pose: Pose, done?: () => void, explicitPlan?: TransitionPlan): void {
    cancel();
    const reduced = motion ? motion.matches : prefersReducedMotion();
    const plan = explicitPlan ?? defaultPlan(reduced);
    const began = performance.now();
    const finish = (): void => {
      cancel();
      if (host) host.dataset["cameraTransitionLast"] = plan.kind;
      pose(1);
      done?.();
    };
    arrive = finish;
    if (plan.durationMs <= 0) return finish();

    if (host) {
      host.dataset["cameraTransition"] = plan.kind;
      host.dataset["cameraTransitionProgress"] = "0.00";
    }

    if (plan.kind === "cut") {
      const curtain = ensureVeil();
      let swapped = false;
      function tickCut(now: number): void {
        const raw = Math.max(0, (now - began) / plan.durationMs);
        if (raw >= 1 && swapped) return finish();
        // A slow frame still passes through the veil peak so the camera swaps behind the curtain instead of hard-cutting.
        const progress = swapped ? raw : Math.min(raw, CUT_SWAP_T);
        const { opacity, swapped: shouldSwap } = cutVeil(progress);
        if (curtain) {
          curtain.hidden = false;
          curtain.style.opacity = opacity.toFixed(3);
        }
        if (host) {
          host.dataset["cameraTransitionProgress"] = progress.toFixed(2);
          host.dataset["cameraTransitionFade"] = opacity.toFixed(2);
        }
        if (shouldSwap && !swapped) {
          swapped = true;
          pose(1);
        }
        frame = requestAnimationFrame(tickCut);
      }
      frame = requestAnimationFrame(tickCut);
      return;
    }

    function tick(now: number): void {
      const raw = Math.max(0, (now - began) / plan.durationMs);
      if (raw >= 1) return finish();
      if (host) host.dataset["cameraTransitionProgress"] = raw.toFixed(2);
      frame = requestAnimationFrame(tick);
      pose(plan.kind === "fly" ? raw : easeSmooth(raw));
    }
    // The first pose draws in the next frame, not in the input that started the flight: drawing it here (a map tile
    // or two built, a cutaway planned) would add to that task.
    frame = requestAnimationFrame(tick);
  }

  function flyTo(
    state: FlightState,
    from: SceneCamera,
    to: SceneCamera,
    baseFit: number,
    draw: () => void,
    options: FlyToOptions = {},
  ): TransitionPlan {
    const offsetX = options.offsetX ?? 0;
    const offsetY = options.offsetY ?? 0;
    const at = from.project(to.center);
    const dx = at.x + offsetX - to.w / 2;
    const dy = at.y + offsetY - to.h / 2;
    const reduced = motion ? motion.matches : prefersReducedMotion();
    const mode = effectiveCameraTransition(undefined, reduced);
    const plan = planCameraTransition({
      fromScale: from.scale,
      toScale: to.scale,
      dx,
      dy,
      viewportWidth: to.w,
      viewportHeight: to.h,
      minScale: options.minScale,
      mode,
      reducedMotion: reduced,
    });
    const pose = framingPose(state, from, to, baseFit, offsetX, offsetY, plan);
    // Keep camera state consistent with `from` immediately so any concurrent live draw before rAF never jumps.
    pose(0);
    start(t => { pose(t); draw(); }, options.done, plan);
    if (arrive) target = to;
    return plan;
  }

  motion?.addEventListener("change", () => { if (motion.matches) arrive?.(); }, { signal });
  signal.addEventListener("abort", () => {
    cancel();
    veil?.remove();
    veil = null;
    if (host) delete host.dataset["cameraTransitionLast"];
  }, { once: true });
  return { start, flyTo, cancel, get active() { return !!arrive; }, get target() { return target; } };
}
