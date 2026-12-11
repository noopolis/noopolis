// The working arms of a body fixed at a counter (the counter-bot look): it never walks, so its gait moves only its two
// jointed arms and its head. The instance's gait tune names the task (`baristaTasks`) and the walk phase sine `s`
// runs it: grinding, tamping, pulling a shot, steaming milk, setting a cup on the pass. Each arm turns about its
// shoulder (pitch, then yaw) with its forearm bent about the elbow; the head turns toward the work. Model frame as
// body-gait.ts: facing +X, shoulders at y 0.8, arms at |z| >= 0.17 above y 0.55, the head above y 0.86. Looks only.
import type { Point } from "./scene-camera.ts";

export const baristaGaitKind = 9;
export const baristaTasks = Object.freeze({ idle: 0, grind: 1, tamp: 2, pull: 3, steam: 4, place: 5 });
export type BaristaTask = keyof typeof baristaTasks;

// Per task: each angle as [at rest, swing with s], radians. Right arm (+z), left arm (-z), head yaw.
type Swing = readonly [number, number];
interface ArmPose { pitch: Swing; yaw: Swing; elbow: Swing }
interface TaskPose { right: ArmPose; left: ArmPose; head: Swing }
const arm = (pitch: Swing, yaw: Swing, elbow: Swing): ArmPose => ({ pitch, yaw, elbow });
const still = arm([0, .03], [0, 0], [.1, .02]);
export const baristaPoses: readonly TaskPose[] = [
  { right: arm([0, .04], [0, 0], [0, .03]), left: arm([0, .04], [0, 0], [0, .03]), head: [0, .06] },
  { right: arm([.05, .05], [.55, .08], [.3, .12]), left: arm([-.1, 0], [0, 0], [.2, 0]), head: [.3, .05] },
  { right: still, left: arm([-.35, .18], [-.15, 0], [.5, .25]), head: [-.2, .04] },
  { right: arm([.25, .03], [-.25, 0], [-.15, .05]), left: arm([.25, .03], [-.25, 0], [-.15, .05]), head: [0, .03] },
  { right: arm([.45, .06], [.15, .12], [.55, .15]), left: still, head: [.25, .08] },
  { right: arm([-.2, .12], [-.45, .05], [-.35, .1]), left: still, head: [-.35, .04] },
];

const SHOULDER_Y = .8, SHOULDER_Z = .24, ELBOW_CUT = .18, ELBOW_X = .2, ELBOW_Y = .78, ARM_Z = .17, ARM_Y = .55, HEAD_Y = .86;

function turn(a: number, b: number, angle: number): [number, number] {
  const c = Math.cos(angle), s = Math.sin(angle);
  return [a * c - b * s, a * s + b * c];
}

/** A counter-bot model point moved by its task at work phase sine `s` (JavaScript twin of baristaGaitShader). */
export function baristaPoint(point: Point, s: number, task: number): Point {
  let x = point[0] ?? 0, y = point[1] ?? 0;
  const z = point[2] ?? 0;
  const pose = baristaPoses[Math.max(0, Math.min(baristaPoses.length - 1, Math.round(task)))] ?? baristaPoses[0]!;
  if (Math.abs(z) >= ARM_Z && y >= ARM_Y) {
    const side = Math.sign(z), limb = side > 0 ? pose.right : pose.left;
    const angle = ([rest, swing]: Swing): number => rest + swing * s;
    if (x > ELBOW_CUT) [x, y] = ((p) => [p[0] + ELBOW_X, p[1] + ELBOW_Y])(turn(x - ELBOW_X, y - ELBOW_Y, angle(limb.elbow)));
    [x, y] = ((p) => [p[0], p[1] + SHOULDER_Y])(turn(x, y - SHOULDER_Y, angle(limb.pitch)));
    const [lx, lz] = turn(x, z - side * SHOULDER_Z, side * angle(limb.yaw));
    return [lx, y, lz + side * SHOULDER_Z];
  }
  if (y >= HEAD_Y && Math.abs(z) < ARM_Z) {
    const [hx, hz] = turn(x, z, pose.head[0] + pose.head[1] * s);
    return [hx, y, hz];
  }
  return [x, y, z];
}

const glsl = (n: number): string => (Number.isInteger(n) ? n.toFixed(1) : String(n));
const swing = ([rest, amp]: Swing): string => glsl(rest) + "+" + glsl(amp) + "*s";
// Each task's angles as one GLSL branch: right arm, left arm and head.
const taskBranch = (pose: TaskPose, task: number): string =>
  `if(t<${task}.5){r=vec3(${swing(pose.right.pitch)},${swing(pose.right.yaw)},${swing(pose.right.elbow)});` +
  `l=vec3(${swing(pose.left.pitch)},${swing(pose.left.yaw)},${swing(pose.left.elbow)});h=${swing(pose.head)};}`;

// The GLSL twin of baristaPoint: `vec3 baristaPoint(vec3 p, float s, float t)`.
export const baristaGaitShader = `
vec2 baristaTurn(vec2 v, float a){float c=cos(a), n=sin(a); return vec2(v.x*c-v.y*n, v.x*n+v.y*c);}
vec3 baristaPoint(vec3 p, float s, float t){
  vec3 r=vec3(0.), l=vec3(0.); float h=0.;
  ${baristaPoses.map((pose, task) => taskBranch(pose, task)).join("\n  else ")}
  if(abs(p.z)>=${ARM_Z} && p.y>=${ARM_Y}){
    float side=sign(p.z); vec3 a=side>0.?r:l;
    if(p.x>${ELBOW_CUT}) p.xy=baristaTurn(p.xy-vec2(${ELBOW_X},${ELBOW_Y}),a.z)+vec2(${ELBOW_X},${ELBOW_Y});
    p.xy=baristaTurn(p.xy-vec2(0.,${SHOULDER_Y}),a.x)+vec2(0.,${SHOULDER_Y});
    vec2 xz=baristaTurn(vec2(p.x,p.z-side*${SHOULDER_Z}),side*a.y);
    return vec3(xz.x,p.y,xz.y+side*${SHOULDER_Z});
  }
  if(p.y>=${HEAD_Y} && abs(p.z)<${ARM_Z}){ vec2 xz=baristaTurn(p.xz,h); return vec3(xz.x,p.y,xz.y); }
  return p;
}`;
