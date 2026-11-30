import { liveNoise } from "../../contract/live-frame.ts";
import type { Point } from "./scene-camera.ts";

// Model-space movement of a body: how far its head glances, then breath, wrist and a sleep flag.
export interface BodyMotion {
  headYaw: number;
  deformation: readonly [number, number, number];
}

const tau = 2 * Math.PI;
const clamp = (n: number): number => Math.max(0, Math.min(1, n));

// A short gesture with a smooth departure, return and a quiet interval.
function pulse(cycle: number, rest: number): number {
  const phase = cycle - Math.floor(cycle);
  if (phase < rest) return 0;
  const wave = Math.sin(Math.PI * (phase - rest) / (1 - rest));
  return wave * wave;
}

// Sample the observed Simfile clock directly so a seek, pause or replay lands
// on the same pose. One normal playback tick takes .65 seconds.
export function robotBodyMotion(id: string, posture: string, renderTick: number | undefined): BodyMotion | null {
  if (renderTick === undefined || !Number.isFinite(renderTick)) return null;
  const seed = liveNoise(id, "body-motion"), pace = .90 + .20 * seed;
  const sleep = posture === "sleeping";
  const breathCycle = renderTick / ((sleep ? 7.8 : 5.4) * pace) + seed;
  const breath = (sleep ? .020 : .014) * Math.sin(tau * breathCycle);
  if (sleep) return { headYaw: 0, deformation: [breath, 0, 1] };

  const lookCycle = renderTick / (12 * pace) + seed * 3;
  const side = Math.floor(lookCycle) % 2 === 0 ? 1 : -1;
  const headYaw = side * .12 * pulse(lookCycle, .62);
  let wrist = 0;
  if (posture === "working" || posture === "seated") {
    const bout = pulse(renderTick / (6.2 * pace) + seed, .38);
    wrist = .025 * bout * Math.sin(tau * (renderTick * 1.25 / pace + seed));
  }
  return { headYaw, deformation: [breath, wrist, 0] };
}

// Both painters apply this model-space movement before stride, scale and yaw.
// A rigid head can glance by changing the heading of its four shared parts.
export function robotMotionPoint(point: Point, deformation: readonly number[] | null | undefined): Point {
  if (!deformation || (!deformation[0] && !deformation[1])) return point;
  const [x = 0, y = 0, z = 0] = point, [breath = 0, wrist = 0, sleep = 0] = deformation;
  if (sleep) {
    const ribs = clamp(1 - Math.abs(x + .025) / .30) * clamp(y / .23);
    return [x, y + breath * ribs, z];
  }
  const ribs = clamp((y - .48) / .23);
  const hand = clamp((x - .22) / .21) * clamp((Math.abs(z) - .08) / .06) * clamp((y - .45) / .14);
  const lift = breath * ribs * (1 - .8 * hand), stroke = wrist * hand * Math.sign(z);
  return [x + lift * .28 + .35 * stroke, y + lift + stroke, z];
}
