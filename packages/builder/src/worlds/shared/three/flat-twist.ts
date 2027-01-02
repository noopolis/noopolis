import { Quaternion, Vector3 } from "three";
import { handData } from "./flat-hand-data.ts";

// The two home bodies have a single weighted forearm per side. Unwind its axial
// rotation near the elbow, leaving the wrist and the hand palette untouched.
export const seatStep = .00085;
export const forearms = {
  small: { elbow: [.324, 1.138, -.001], wrist: [.438, 1.013, .139] },
  tall: { elbow: [.351, 1.191, -.01], wrist: [.483, 1.065, .177] },
} as const;

export function armTwist(tall: boolean) {
  const { elbow } = tall ? forearms.tall : forearms.small;
  // The sleeve ends at the fitted cuff. The legacy wrist remains in use for other bodies.
  const [x, y, z] = handData(tall).wrist;
  const wrist = [-x, y, z] as const;
  const dx = wrist[0] - elbow[0], dy = wrist[1] - elbow[1], dz = wrist[2] - elbow[2];
  const length = Math.hypot(dx, dy, dz);
  // Project inverse(upper) * lower on the bind axis. Both quaternion scales
  // cancel in atan2. Pick the same hemisphere even if a clip flips signs.
  function half(data: Int16Array, i: number, side: number): number {
    const x = data[i]!, y = data[i + 1]!, z = data[i + 2]!, w = data[i + 3]!;
    const a = data[i + 8]!, b = data[i + 9]!, c = data[i + 10]!, d = data[i + 11]!;
    const dot = x * a + y * b + z * c + w * d;
    const axial = ((w*a - x*d - y*c + z*b) * dx * side +
      (w*b - y*d - z*a + x*c) * dy + (w*c - z*d - x*b + y*a) * dz) / length;
    return Math.atan2(dot < 0 ? -axial : axial, Math.abs(dot));
  }
  // Measure both thighs relative to the pelvis. A single raised leg is a step.
  const pelvis = new Quaternion(), thigh = new Quaternion(), down = new Vector3(0, -1, 0), axis = new Vector3();
  const seated = { value: 0 };
  function flexion(data: Int16Array, joint: number) {
    thigh.fromArray(data, joint * 8).normalize().premultiply(pelvis);
    return axis.copy(down).applyQuaternion(thigh).angleTo(down) * 180 / Math.PI;
  }
  const angles = { value: new Float32Array(2) };
  return {
    uniforms: { seated, armHalfTurn: angles, armElbow: { value: elbow }, armSpan: { value: [dx, dy, dz, 1 / length] } },
    update(data: Int16Array): void {
      pelvis.fromArray(data).normalize().invert();
      const bend = Math.min(flexion(data, 59), flexion(data, 62));
      const t = Math.max(0, Math.min(1, (bend - 30) / 60));
      seated.value = t * t * (3 - 2 * t);
      angles.value[0] = half(data, 7 * 8, 1);
      angles.value[1] = half(data, 31 * 8, -1);
    },
  };
}

export const armShader = `uniform vec2 armHalfTurn;
uniform vec3 armElbow;
uniform vec4 armSpan;
void unwind(int j,inout vec3 p,inout vec3 n){
  if(j!=8 && j!=32) return;
  vec3 mirrorSide=vec3(j==8 ? 1. : -1.,1.,1.);
  vec3 e=armElbow*mirrorSide, axis=armSpan.xyz*mirrorSide*armSpan.w;
  float fraction=clamp(dot(p-e,axis)*armSpan.w,0.,1.);
  float a=(fraction-1.)*(j==8 ? armHalfTurn.x : armHalfTurn.y);
  vec4 q=vec4(axis*sin(a),cos(a));
  p=e+turned(q,p-e);
  n=turned(q,n);
}`;
