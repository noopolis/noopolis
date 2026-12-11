// The camera's shots of a body it follows, as plain geometry: where the eye stands and what it looks at for each kind
// of shot, kept clear of walls and inside the room the body is in. No clock, no DOM: the view damps and glides between
// the poses this returns (view/street-camera-modes.ts).

export type Vec3 = readonly [number, number, number];
/** The eye in the sky is the axis camera of today; the others put a real eye in the street. A placed shot stands
 *  still on a platform or at a stop and watches what happens there. */
export type ShotMode = "sky" | "shoulder" | "street" | "closeup" | "platform";
/** The shots the viewer cycles through while following someone, in order. */
export const FOLLOW_SHOTS: readonly ShotMode[] = ["sky", "shoulder", "street", "closeup"];
export const SHOT_NAMES: Readonly<Record<ShotMode, string>> = {
  sky: "Sky", shoulder: "Shoulder", street: "Street level", closeup: "Close-up", platform: "Platform",
};

export interface ShotPose { eye: Vec3; look: Vec3; fov: number }
/** What a shot is of: a body's feet, the way it faces, its height, and for a vehicle its length. */
export interface ShotSubject {
  at: Vec3;
  heading: number;
  height: number;
  length?: number | undefined;
  /** Someone the body talks with: a close-up looks at the body over their shoulder. */
  partner?: Vec3 | undefined;
  /** A platform's edge and the track beside it: a placed shot looks along them. */
  platform?: { walk: Vec3; ride: Vec3 } | undefined;
  /** The ceiling over a body indoors: the eye rises toward it to see over counters, tables and chairs. */
  ceiling?: number | undefined;
}
/** The viewer's own turn, tilt and distance on top of the shot. */
export interface ShotOffset { yaw: number; tilt: number; zoom: number }
/** Where an eye may stand: false inside a wall, a roof or a body, or outside the room the subject is in. */
export interface ShotWorld { open(x: number, y: number, z: number): boolean }

export const NO_OFFSET: ShotOffset = { yaw: 0, tilt: 0, zoom: 1 };
const add = (a: Vec3, b: Vec3, k = 1): Vec3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const mix = (a: Vec3, b: Vec3, t: number): Vec3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const flat = (x: number, z: number): Vec3 => { const n = Math.hypot(x, z) || 1; return [x / n, 0, z / n]; };

/** The camera's yaw and tilt looking from the eye to the look point, as the axis cameras take them. */
export function poseAngles({ eye, look }: ShotPose): { yaw: number; tilt: number } {
  const dx = look[0] - eye[0], dy = look[1] - eye[1], dz = look[2] - eye[2];
  const length = Math.hypot(dx, dy, dz) || 1;
  return { yaw: Math.atan2(-dx, -dz), tilt: Math.asin(Math.max(-1, Math.min(1, -dy / length))) };
}

// A flat direction turned a quarter round, `n` times.
const quarterTurn = (v: Vec3, n: number): Vec3 => n % 4 === 0 ? v : quarterTurn([v[2], 0, -v[0]], n - 1);

// The shot itself, before walls and the viewer's offset: the eye, the look and the point the eye turns round. A platform
// shot looks along the platform, `quarter` quarter turns round from the way its edge faces the track.
function framing(mode: ShotMode, s: ShotSubject, quarter = 0): ShotPose & { pivot: Vec3 } {
  const h = s.height, fwd = flat(Math.sin(s.heading), Math.cos(s.heading)), side: Vec3 = [fwd[2], 0, -fwd[0]];
  const up = (k: number): Vec3 => [0, k, 0], length = s.length ?? 0, vehicle = length > 0;
  const pivot = add(s.at, up(vehicle ? h * .55 : h * .8));
  if (mode === "platform" && s.platform) {
    const { walk, ride } = s.platform, across = quarterTurn(flat(ride[0] - walk[0], ride[2] - walk[2]), quarter);
    const along = quarterTurn(across, 1);
    const middle = mix(walk, ride, .5);
    return { eye: add(add(add(walk, along, 7 * h), across, -.5 * h), up(1.05 * h)), look: add(add(middle, along, -5 * h), up(.7 * h)), fov: 64, pivot: middle };
  }
  if (mode === "closeup" && !vehicle) {
    if (s.partner) {
      // Two people talking: side on to the line between them, both in the frame, the body followed a little nearer.
      const toward = flat(s.partner[0] - s.at[0], s.partner[2] - s.at[2]), aside: Vec3 = [toward[2], 0, -toward[0]];
      // Indoors it looks down from high in the room, steep enough to see over the counter or table between them.
      const apart = Math.hypot(s.partner[0] - s.at[0], s.partner[2] - s.at[2]), middle = add(mix(s.at, s.partner, .42), up(.75 * h));
      const lift = s.ceiling === undefined ? .3 * h : s.at[1] + .85 * (s.ceiling - s.at[1]) - middle[1];
      const eye = add(add(middle, aside, Math.max(1.6 * h, 1.15 * apart, 1.1 * lift)), up(lift));
      return { eye, look: middle, fov: 44, pivot: middle };
    }
    return { eye: add(add(add(s.at, fwd, 1.7 * h), side, .75 * h), up(.9 * h)), look: add(s.at, up(.72 * h)), fov: 40, pivot };
  }
  if (mode === "street" || mode === "closeup" || mode === "platform") {
    if (vehicle) return { eye: add(add(add(s.at, fwd, length * 1.3), side, 2.4 * h), up(.42 * h)), look: add(s.at, up(.5 * h)), fov: 56, pivot };
    return { eye: add(add(add(s.at, fwd, 7.5 * h), side, 1.5 * h), up(.95 * h)), look: add(add(s.at, fwd, -3 * h), up(.8 * h)), fov: 50, pivot };
  }
  if (vehicle) return { eye: add(add(s.at, fwd, -length * .95), up(h * 1.9)), look: add(add(s.at, fwd, length * .9), up(h * .55)), fov: 60, pivot };
  return { eye: add(add(add(s.at, fwd, -2.7 * h), side, .55 * h), up(1.55 * h)), look: add(add(s.at, fwd, 3.5 * h), up(.85 * h)), fov: 58, pivot };
}

// A point turned round the pivot's upright axis by `turn`.
function turned(p: Vec3, pivot: Vec3, turn: number): Vec3 {
  const ox = p[0] - pivot[0], oz = p[2] - pivot[2], c = Math.cos(turn), s = Math.sin(turn);
  return [pivot[0] + ox * c + oz * s, p[1], pivot[2] - ox * s + oz * c];
}

// The eye's reach from the pivot scaled by `reach` and raised by the viewer's tilt (an angle, up is positive).
function reached(eye: Vec3, pivot: Vec3, reach: number, tilt: number): Vec3 {
  const ox = eye[0] - pivot[0], oz = eye[2] - pivot[2], across = Math.hypot(ox, oz) * reach;
  const lift = (eye[1] - pivot[1]) * reach + Math.tan(Math.max(-.6, Math.min(1.1, tilt))) * across;
  return [pivot[0] + ox * reach, Math.max(pivot[1] - .6 * reach, pivot[1] + lift), pivot[2] + oz * reach];
}

// Indoors the furniture stands about as tall as the people, so the eye keeps to the upper part of the room.
function raised(eye: Vec3, { at, ceiling }: ShotSubject): Vec3 {
  if (ceiling === undefined) return eye;
  const room = ceiling - at[1];
  return [eye[0], Math.min(ceiling - .15 * room, Math.max(eye[1], at[1] + .7 * room)), eye[2]];
}

/** Whether the eye stands in the open and sees the pivot without a wall between them. */
export function clearView(world: ShotWorld, eye: Vec3, pivot: Vec3, margin: number): boolean {
  if (!world.open(eye[0], eye[1], eye[2])) return false;
  for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const)
    if (!world.open(eye[0] + dx * margin, eye[1], eye[2] + dz * margin)) return false;
  const span = Math.hypot(eye[0] - pivot[0], eye[1] - pivot[1], eye[2] - pivot[2]), steps = Math.ceil(span / .4);
  // The last stretch next to the subject is the subject itself (a seat, a table, a vehicle's own body).
  for (let i = 1; i < steps; i++) {
    const t = i / steps;
    if (t > 1 - margin * 1.5 / Math.max(span, 1e-6)) break;
    const p = mix(eye, pivot, t);
    if (!world.open(p[0], p[1], p[2])) return false;
  }
  return true;
}

// How far the eye sees, level, toward its look point before a wall, up to `reach`.
function sight(world: ShotWorld, { eye, look }: ShotPose, reach: number): number {
  const way = flat(look[0] - eye[0], look[2] - eye[2]), step = reach / 40;
  for (let k = step; k < reach; k += step) if (!world.open(eye[0] + way[0] * k, eye[1], eye[2] + way[2] * k)) return k;
  return reach;
}

// A platform's edge may face the track along the street or across it: the shot looks the way that sees furthest.
function openQuarter(subject: ShotSubject, world: ShotWorld): number {
  let best = 0, far = -1;
  for (let quarter = 0; quarter < 4; quarter++) {
    const pose = framing("platform", subject, quarter);
    const seen = world.open(...pose.eye) ? sight(world, pose, 30 * subject.height) : -1;
    if (seen > far + 1e-9) { far = seen; best = quarter; }
  }
  return best;
}

// The turns and reaches tried, in order, when the shot's own eye stands in a wall: nearest to the shot first.
const TURNS = [0, .4, -.4, .8, -.8, 1.25, -1.25, 1.75, -1.75, Math.PI];
const REACHES = [1, .72, .5, .34];

/** A shot's pose for a subject: the shot's own eye unless a wall is in the way, then the nearest clear one turned
 *  round the subject or brought closer; `prefer` (the last pick) wins while it stays clear, so the eye does not hop. */
export function shotPose(mode: ShotMode, subject: ShotSubject, world: ShotWorld, offset: ShotOffset = NO_OFFSET,
  prefer?: { turn: number; reach: number }): ShotPose & { turn: number; reach: number } {
  // The axis camera's zoom spans orders of magnitude; the eye takes its fourth root, within a third and three times.
  const base = framing(mode, subject, mode === "platform" ? openQuarter(subject, world) : 0), zoom = Math.max(1 / 3, Math.min(3, offset.zoom ** .25));
  const margin = Math.max(.12, subject.height * .22);
  const placed = (turn: number, reach: number): ShotPose => ({
    eye: raised(reached(turned(base.eye, base.pivot, offset.yaw + turn), base.pivot, reach / zoom, offset.tilt), subject),
    // The look turns with the eye, so a turned shot still has its subject where the shot puts it.
    look: turned(base.look, base.pivot, offset.yaw + turn), fov: base.fov,
  });
  if (prefer) {
    const pose = placed(prefer.turn, prefer.reach);
    if (clearView(world, pose.eye, base.pivot, margin)) return { ...pose, ...prefer };
  }
  for (const reach of REACHES) for (const turn of TURNS) {
    const pose = placed(turn, reach);
    if (clearView(world, pose.eye, base.pivot, margin)) return { ...pose, turn, reach };
  }
  // Boxed in all round (a narrow alley, a tiny room): look down on the subject from just above it, under any ceiling.
  const lifted = add(base.pivot, [0, subject.height * 1.6, 0]);
  return { eye: raised(add(lifted, flat(Math.sin(subject.heading), Math.cos(subject.heading)), -.3 * subject.height), subject), look: base.pivot,
    fov: base.fov, turn: 0, reach: 0 };
}

/** A pose part way (0 to 1) from one to another: the eye and the look on straight lines, the field of view in steps. */
export function blendPose(from: ShotPose, to: ShotPose, t: number): ShotPose {
  const k = Math.max(0, Math.min(1, t));
  return { eye: mix(from.eye, to.eye, k), look: mix(from.look, to.look, k), fov: from.fov * (to.fov / from.fov) ** k };
}

/** A pose followed toward its target over `dt` seconds with time constant `tau`: smooth, never past the target. */
export function dampPose(from: ShotPose, to: ShotPose, dt: number, tau: number): ShotPose {
  return blendPose(from, to, tau > 0 ? 1 - Math.exp(-Math.max(0, dt) / tau) : 1);
}

/** The next shot in the viewer's cycle, forward or back. */
export function nextShot(mode: ShotMode, back = false): ShotMode {
  const at = FOLLOW_SHOTS.indexOf(mode), n = FOLLOW_SHOTS.length;
  return FOLLOW_SHOTS[((at < 0 ? 0 : at) + (back ? n - 1 : 1)) % n] ?? "sky";
}
