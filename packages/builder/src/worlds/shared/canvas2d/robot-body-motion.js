import { liveNoise } from "../../contract/live-frame.ts";

const tau = 2 * Math.PI;
const clamp = n => Math.max(0, Math.min(1, n));

// A short gesture with a smooth departure, return and a quiet interval.
function pulse(cycle, rest) {
  const phase = cycle - Math.floor(cycle);
  if (phase < rest) return 0;
  const wave = Math.sin(Math.PI * (phase - rest) / (1 - rest));
  return wave * wave;
}

// Sample the observed Simfile clock directly so a seek, pause or replay lands
// on the same pose. One normal playback tick takes .65 seconds.
export function robotBodyMotion(id, posture, renderTick) {
  if (!Number.isFinite(renderTick)) return null;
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
export function robotMotionPoint(point, deformation) {
  if (!deformation || (!deformation[0] && !deformation[1])) return point;
  const [x, y, z] = point, [breath, wrist, sleep] = deformation;
  if (sleep) {
    const ribs = clamp(1 - Math.abs(x + .025) / .30) * clamp(y / .23);
    return [x, y + breath * ribs, z];
  }
  const ribs = clamp((y - .48) / .23);
  const hand = clamp((x - .22) / .21) * clamp((Math.abs(z) - .08) / .06) * clamp((y - .45) / .14);
  const lift = breath * ribs * (1 - .8 * hand), stroke = wrist * hand * Math.sign(z);
  return [x + lift * .28 + .35 * stroke, y + lift + stroke, z];
}

export const robotMotionShader = `
vec3 robotMotionPoint(vec3 p, vec3 motion) {
  if (motion.x == 0. && motion.y == 0.) return p;
  if (motion.z > .5) {
    float ribs = clamp(1. - abs(p.x + .025) / .30, 0., 1.) * clamp(p.y / .23, 0., 1.);
    p.y += motion.x * ribs;
    return p;
  }
  float ribs = clamp((p.y - .48) / .23, 0., 1.);
  float hand = clamp((p.x - .22) / .21, 0., 1.) * clamp((abs(p.z) - .08) / .06, 0., 1.)
    * clamp((p.y - .45) / .14, 0., 1.);
  float lift = motion.x * ribs * (1. - .8 * hand);
  float stroke = motion.y * hand * sign(p.z);
  p.xy += vec2(lift * .28 + .35 * stroke, lift + stroke);
  return p;
}`;
