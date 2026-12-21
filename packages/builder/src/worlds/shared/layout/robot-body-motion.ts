import { liveNoise } from "../../core/index.ts";
import type { Point } from "./scene-camera.ts";

// Model-space movement of a body: how far its head glances, then breath, wrist and a sleep flag. A standing body
// that gestures keeps the flag negative: its magnitude raises the right forearm and the wrist slot the left one.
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

// What a standing body visibly does while it stays somewhere (street-square-life.ts).
export type BodyActivity = "scanning" | "serving" | "handing" | "checking" | "packing" | "talking" | "listening" | "browsing" | "smoking";
const activities: ReadonlySet<string> = new Set<BodyActivity>(["scanning", "serving", "handing", "checking", "packing", "talking", "listening", "browsing", "smoking"]);
export const isBodyActivity = (value: unknown): value is BodyActivity => typeof value === "string" && activities.has(value);

// The forearm lift a gesture reaches, in the shader's units (1 is about 70 degrees).
const minLift = .02;
const gestureLift = (lift: number): number => (lift < minLift ? 0 : lift);

function activityMotion(activity: BodyActivity, seed: number, pace: number, renderTick: number, breath: number): BodyMotion {
  if (activity === "scanning" || activity === "packing") {
    const sweep = .5 + .5 * Math.sin(tau * (renderTick / pace + seed));
    return { headYaw: (sweep - .5) * .55, deformation: [breath, .24 + sweep * .45, -.74 + sweep * .45] };
  }
  if (activity === "serving" || activity === "handing" || activity === "checking") {
    const reach = pulse(renderTick / (2 * pace) + seed, .15);
    return { headYaw: -.15 * reach, deformation: [breath, .32, -.25 - reach * .6] };
  }
  if (activity === "smoking") {
    const lift = pulse(renderTick / (10 * pace) + seed, .65);
    return { headYaw: -.15 * lift, deformation: [breath, 0, -Math.max(minLift, 1.22 * lift)] };
  }
  if (activity === "talking") {
    // Talk in bouts: the right hand rises and beats with the words, the left joins now and then.
    const bout = pulse(renderTick / (2.6 * pace) + seed, .18);
    const beat = .5 + .5 * Math.sin(tau * (renderTick * 1.7 / pace + seed));
    const right = gestureLift(bout * (.45 + .4 * beat)), left = gestureLift(bout * .45 * pulse(renderTick / (4.1 * pace) + seed * 5, .5));
    const headYaw = .32 * Math.sin(tau * (renderTick / (3.3 * pace) + seed * 7));
    return { headYaw, deformation: [breath, left, -Math.max(right, minLift)] };
  }
  if (activity === "listening") {
    // Listen: glance between the others, now and then answer with a small open hand.
    const lookCycle = renderTick / (2.8 * pace) + seed * 3;
    const side = Math.floor(lookCycle) % 2 === 0 ? 1 : -1;
    const answer = gestureLift(.38 * pulse(renderTick / (5.3 * pace) + seed * 11, .7));
    return { headYaw: side * .4 * pulse(lookCycle, .2), deformation: [breath, 0, -Math.max(answer, minLift)] };
  }
  // Browse: look slowly across the square and point at what catches the eye.
  const headYaw = .55 * Math.sin(tau * (renderTick / (6.5 * pace) + seed * 13));
  const point = gestureLift(.8 * pulse(renderTick / (9 * pace) + seed * 17, .78));
  return { headYaw, deformation: [breath, 0, -Math.max(point, minLift)] };
}

// Sample the observed Simfile clock directly so a seek, pause or replay lands
// on the same pose. One normal playback tick takes .65 seconds.
export function robotBodyMotion(id: string, posture: string, renderTick: number | undefined, activity?: string): BodyMotion | null {
  if (renderTick === undefined || !Number.isFinite(renderTick)) return null;
  const seed = liveNoise(id, "body-motion"), pace = .90 + .20 * seed;
  const sleep = posture === "sleeping";
  const breathCycle = renderTick / ((sleep ? 7.8 : 5.4) * pace) + seed;
  const breath = (sleep ? .020 : .014) * Math.sin(tau * breathCycle);
  if (sleep) return { headYaw: 0, deformation: [breath, 0, 1] };
  if (posture === "standing" && isBodyActivity(activity)) return activityMotion(activity, seed, pace, renderTick, breath);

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

// A standing arm hangs from the elbow at this height and forward offset; a gesture swings what lies below it forward.
const elbowY = .6, elbowX = .02;

// Both painters apply this model-space movement before stride, scale and yaw.
// A rigid head can glance by changing the heading of its four shared parts.
export function robotMotionPoint(point: Point, deformation: readonly number[] | null | undefined): Point {
  if (!deformation || (!deformation[0] && !deformation[1] && !((deformation[2] ?? 0) < 0))) return point;
  const [x = 0, y = 0, z = 0] = point, [breath = 0, wrist = 0, sleep = 0] = deformation;
  if (sleep < 0) {
    const ribs = clamp((y - .48) / .23), lifted = y + breath * ribs;
    const arm = Math.abs(z) >= .228 && y >= .36 ? clamp((elbowY - y) / .05) : 0;
    if (!arm) return [x + breath * ribs * .28, lifted, z];
    const angle = arm * 1.2 * (z > 0 ? -sleep : wrist), dx = x - elbowX, dy = y - elbowY;
    const c = Math.cos(angle), s = Math.sin(angle);
    return [elbowX + dx * c - dy * s, elbowY + dx * s + dy * c, z];
  }
  if (sleep) {
    const ribs = clamp(1 - Math.abs(x + .025) / .30) * clamp(y / .23);
    return [x, y + breath * ribs, z];
  }
  const ribs = clamp((y - .48) / .23);
  const hand = clamp((x - .22) / .21) * clamp((Math.abs(z) - .08) / .06) * clamp((y - .45) / .14);
  const lift = breath * ribs * (1 - .8 * hand), stroke = wrist * hand * Math.sign(z);
  return [x + lift * .28 + .35 * stroke, y + lift + stroke, z];
}
