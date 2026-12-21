export interface CameraKeyframe {
  // Normalized time along the clip [0, 1].
  readonly t: number;
  // World-space target anchor [x, y, z].
  readonly anchor: readonly [number, number, number];
  readonly yaw: number;
  readonly tilt: number;
  readonly zoom: number;
}

export interface CameraSample {
  readonly anchor: readonly [number, number, number];
  readonly yaw: number;
  readonly tilt: number;
  readonly zoom: number;
}

const clamp01 = (v: number): number => Math.max(0, Math.min(1, v));
const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;

function lerpAngle(a: number, b: number, t: number): number {
  const diff = Math.atan2(Math.sin(b - a), Math.cos(b - a));
  return a + diff * t;
}

// Catmull-Rom spline evaluation for smooth 1D scalar continuity across 3+ keyframes.
function catmullRom(p0: number, p1: number, p2: number, p3: number, u: number): number {
  const u2 = u * u, u3 = u2 * u;
  return 0.5 * (
    (2 * p1) +
    (-p0 + p2) * u +
    (2 * p0 - 5 * p1 + 4 * p2 - p3) * u2 +
    (-p0 + 3 * p1 - 3 * p2 + p3) * u3
  );
}

/** Evaluates a smooth drone camera pose along a shot's keyframe path at normalized time rawT in [0, 1]. */
function splinePose(keyframes: readonly CameraKeyframe[], rawT: number): CameraSample {
  if (!keyframes.length) throw Error("Camera path requires at least one keyframe.");
  const first = keyframes[0]!;
  if (keyframes.length === 1) {
    return { anchor: [...first.anchor], yaw: first.yaw, tilt: first.tilt, zoom: first.zoom };
  }
  const eased = clamp01(rawT);
  const last = keyframes[keyframes.length - 1]!;
  if (eased <= first.t) return { anchor: [...first.anchor], yaw: first.yaw, tilt: first.tilt, zoom: first.zoom };
  if (eased >= last.t) return { anchor: [...last.anchor], yaw: last.yaw, tilt: last.tilt, zoom: last.zoom };

  let seg = 0;
  for (let i = 0; i < keyframes.length - 1; i++) {
    if (eased >= keyframes[i]!.t && eased <= keyframes[i + 1]!.t) {
      seg = i;
      break;
    }
  }
  const k0 = keyframes[Math.max(0, seg - 1)]!;
  const k1 = keyframes[seg]!;
  const k2 = keyframes[seg + 1]!;
  const k3 = keyframes[Math.min(keyframes.length - 1, seg + 2)]!;
  const span = Math.max(1e-6, k2.t - k1.t);
  const u = clamp01((eased - k1.t) / span);

  const ax = keyframes.length >= 3
    ? catmullRom(k0.anchor[0], k1.anchor[0], k2.anchor[0], k3.anchor[0], u)
    : lerp(k1.anchor[0], k2.anchor[0], u);
  const ay = keyframes.length >= 3
    ? catmullRom(k0.anchor[1], k1.anchor[1], k2.anchor[1], k3.anchor[1], u)
    : lerp(k1.anchor[1], k2.anchor[1], u);
  const az = keyframes.length >= 3
    ? catmullRom(k0.anchor[2], k1.anchor[2], k2.anchor[2], k3.anchor[2], u)
    : lerp(k1.anchor[2], k2.anchor[2], u);

  if (keyframes.length < 3) {
    return { anchor: [ax, ay, az], yaw: lerpAngle(k1.yaw, k2.yaw, u), tilt: lerp(k1.tilt, k2.tilt, u), zoom: k1.zoom * (k2.zoom / k1.zoom) ** u };
  }
  // Yaw, tilt and zoom (on a log scale) follow the same spline, so the turn never kinks at a keyframe.
  const near = (from: number, to: number): number => from + Math.atan2(Math.sin(to - from), Math.cos(to - from));
  const y1 = k1.yaw, y0 = near(y1, k0.yaw), y2 = near(y1, k2.yaw), y3 = near(y2, k3.yaw);
  return {
    anchor: [ax, ay, az],
    yaw: catmullRom(y0, y1, y2, y3, u),
    tilt: catmullRom(k0.tilt, k1.tilt, k2.tilt, k3.tilt, u),
    zoom: Math.exp(catmullRom(Math.log(k0.zoom), Math.log(k1.zoom), Math.log(k2.zoom), Math.log(k3.zoom), u)),
  };
}

// The share of top speed a shot keeps at its first and last frame: it eases out of the cut before and settles
// into the dissolve after, without ever standing still, as a crane or drone move does.
const EDGE_SPEED = 0.3;
/** The share of the path covered at time t in [0, 1]: speed rises as a half sine from EDGE_SPEED to 1 and back. */
export function easedTravel(t: number): number {
  const u = clamp01(t), a = EDGE_SPEED;
  return (a * u + (1 - a) * (1 - Math.cos(Math.PI * u)) / Math.PI) / (a + 2 * (1 - a) / Math.PI);
}

// A distance lookup keeps the camera's world-space speed on the eased profile, whatever the keyframe spacing.
export function cameraPath(keyframes: readonly CameraKeyframe[]): (t: number) => CameraSample {
  const count = 512;
  const distances = [0];
  let prev = splinePose(keyframes, 0).anchor;
  for (let i = 1; i <= count; i++) {
    const next = splinePose(keyframes, i / count).anchor;
    distances.push(distances[i - 1]! + Math.hypot(next[0] - prev[0], next[1] - prev[1], next[2] - prev[2]));
    prev = next;
  }
  return (t) => {
    if (t <= 0 || t >= 1 || distances[count] === 0) return splinePose(keyframes, easedTravel(t));
    const target = easedTravel(t) * distances[count]!;
    let low = 0, high = count;
    while (high - low > 1) {
      const mid = (low + high) >>> 1;
      if (distances[mid]! < target) low = mid;
      else high = mid;
    }
    const fraction = (target - distances[low]!) / (distances[high]! - distances[low]!);
    return splinePose(keyframes, (low + fraction) / count);
  };
}

export const sampleCameraPath = (keyframes: readonly CameraKeyframe[], t: number): CameraSample => cameraPath(keyframes)(t);

/** Total Euclidean distance travelled by the camera anchor across the path in world units. */
export function cameraPathDistance(keyframes: readonly CameraKeyframe[], samples = 64): number {
  const sample = cameraPath(keyframes);
  let total = 0;
  let prev = sample(0).anchor;
  for (let i = 1; i <= samples; i++) {
    const cur = sample(i / samples).anchor;
    total += Math.hypot(cur[0] - prev[0], cur[1] - prev[1], cur[2] - prev[2]);
    prev = cur;
  }
  return total;
}
