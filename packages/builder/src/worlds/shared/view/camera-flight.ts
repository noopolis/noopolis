import type { SceneCamera } from "../layout/scene-camera.ts";

const ease = (t: number): number => t * t * (3 - 2 * t);

// The orbit state a flight moves: the view angles, the zoom and the pan.
export interface FlightState { yaw: number; tilt: number; zoom: number; orbitPan: { x: number; y: number } }
export type Pose = (t: number) => void;

export interface CameraFlight {
  start(pose: Pose, done?: () => void): void;
  cancel(): void;
  readonly active: boolean;
}

// Rebase the displayed view onto the destination's pivot without moving it
// on screen. The same pose can follow a free flight or the stairs animation.
export function framingPose(state: FlightState, from: SceneCamera, to: SceneCamera, baseFit: number, offsetX = 0, offsetY = 0): Pose {
  const at = from.project(to.center);
  const dx = at.x + offsetX - to.w / 2, dy = at.y + offsetY - to.h / 2;
  const yaw = state.yaw, tilt = state.tilt;
  const angle = Math.atan2(-from.right[2], from.right[0]) - yaw;
  const yawOffset = Math.atan2(Math.sin(angle), Math.cos(angle));
  const tiltOffset = Math.asin(from.front[1]) - tilt;
  const initialZoom = from.scale / baseFit, finalZoom = to.fit / baseFit;
  return t => {
    state.yaw = yaw + yawOffset * (1 - t);
    state.tilt = tilt + tiltOffset * (1 - t);
    state.zoom = t === 1 ? finalZoom : initialZoom * (finalZoom / initialZoom) ** t;
    state.orbitPan = { x: dx * (1 - t), y: dy * (1 - t) };
  };
}

export function cameraFlight(signal: AbortSignal): CameraFlight {
  const motion = matchMedia("(prefers-reduced-motion: reduce)");
  let frame = 0, arrive: (() => void) | null = null;

  function cancel(): void {
    cancelAnimationFrame(frame);
    frame = 0;
    arrive = null;
  }
  function start(pose: Pose, done?: () => void): void {
    cancel();
    const began = performance.now();
    const finish = (): void => {
      cancel();
      pose(1);
      done?.();
    };
    arrive = finish;
    if (motion.matches) return finish();
    function tick(now: number): void {
      const t = Math.max(0, (now - began) / 640);
      if (t >= 1) return finish();
      frame = requestAnimationFrame(tick);
      pose(ease(t));
    }
    // The first pose draws in the next frame, not in the input that started the flight: drawing it here (a map tile
    // or two built, a cutaway planned) would add to that task.
    frame = requestAnimationFrame(tick);
  }
  motion.addEventListener("change", () => { if (motion.matches) arrive?.(); }, { signal });
  signal.addEventListener("abort", cancel, { once: true });
  return { start, cancel, get active() { return !!arrive; } };
}
