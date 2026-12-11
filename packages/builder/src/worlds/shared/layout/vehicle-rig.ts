// How a vehicle's parts move on the GPU: its body pitching and rolling on its springs, its wheels turning as they
// roll and a cyclist's feet turning the cranks. A rigged part's instance carries its rig in place of a body's idle
// signals: the deformation is (pitch, roll, 4 + kind) and the gait (phase, pivot height), both in model space.

/** How a vehicle moves this frame, from its route and the clock (street-vehicle-motion.ts). */
export interface VehicleMotion {
  /** World units its wheels have rolled; only differences matter. */
  travel: number;
  /** Metres per second. */
  speed: number;
  /** Metres per second squared as the springs feel it: the acceleration of the last moments, rocking as it settles. */
  sprung: number;
  /** Radians per second; positive turns towards the vehicle's right (+z). */
  turnRate: number;
  braking: boolean;
  /** The indicator lit this moment: -1 left, 1 right, 0 none. */
  signal: number;
}

export const RigKind = { body: 0, wheel: 1, rider: 2 } as const;
export type RigKind = typeof RigKind[keyof typeof RigKind];

/** A rigged part: pitch, roll, kind, phase (a wheel's turn or the cranks' angle) and the height it tilts about. */
export type VehicleRig = readonly [pitch: number, roll: number, kind: RigKind, phase: number, pivot: number];

// Marks a rig in the deformation's third float, above anything a body's idle signals use (the shader tests above 3.5).
export const rigMark = 4;

/** The deformation and gait floats an instance of a rigged part carries. */
export function packRig(rig: VehicleRig): { deformation: [number, number, number]; gait: [number, number] } {
  return { deformation: [rig[0], rig[1], rigMark + rig[2]], gait: [rig[3], rig[4]] };
}

const PITCH_PER_MPS2 = .0085, ROLL_PER_MPS2 = .0055, MAX_PITCH = .05, MAX_ROLL = .04, GRAVITY = 9.81;
const clamp = (v: number, limit: number): number => Math.max(-limit, Math.min(limit, v));

/** A car or bus body's pitch on its springs (nose up positive) and its roll out of a bend; `heavy` damps both. */
export function bodyTilt(motion: VehicleMotion, heavy = 1): [pitch: number, roll: number] {
  return [clamp(PITCH_PER_MPS2 * motion.sprung * heavy, MAX_PITCH), clamp(-ROLL_PER_MPS2 * motion.speed * motion.turnRate * heavy, MAX_ROLL)];
}

/**
 * A cyclist's lean into a bend (the angle that balances the turn), with the small weave of each pedal stroke at low
 * speed, given the cranks' angle.
 */
export function cycleLean(motion: Pick<VehicleMotion, "speed" | "turnRate">, crank: number): number {
  const weave = .022 * Math.sin(crank) * Math.max(0, 1 - motion.speed / 7) * Math.min(1, motion.speed / 1.5);
  return clamp(Math.atan(motion.speed * motion.turnRate / GRAVITY) + weave, .5);
}

// Crank radius in model units, and how far a cyclist rolls per turn of the cranks (a town bike's gearing).
const CRANK = .1, ROLL_PER_CRANK_M = 4.6;

/** The cranks' angle after rolling `metres`. */
export const crankAngle = (metres: number): number => (metres / ROLL_PER_CRANK_M * 2 * Math.PI) % (2 * Math.PI);

/** A wheel's turn after the vehicle rolled `travel` world units, for a wheel of `radius` world units. */
export const wheelAngle = (travel: number, radius: number): number => radius > 0 ? (travel / radius) % (2 * Math.PI) : 0;

// A wheel model sits at its own axle, so it turns about the origin; forward travel along +x turns its top forward.
// A rider's model is seated: below its seat each foot circles the cranks, the two half a turn apart, the circle
// growing from the hip to the foot. Then every part tilts about (0, pivot, 0): pitch about z, roll about x.
export const vehicleRigShader = `
bool isRig(vec3 d){return d.z>3.5;}
vec3 vehiclePoint(vec3 p, vec3 d, vec2 g){
  float kind=d.z-4.;
  if(kind>.5&&kind<1.5){
    float c=cos(g.x), s=sin(g.x);
    p.xy=vec2(c*p.x+s*p.y,-s*p.x+c*p.y);
  } else if(kind>1.5){
    float leg=clamp((.36-p.y)/.3,0.,1.)*step(.03,abs(p.z));
    float a=g.x+(p.z>0.?3.14159:0.);
    p.xy+=leg*${CRANK}*vec2(cos(a),sin(a));
  }
  vec3 q=p-vec3(0.,g.y,0.);
  float cp=cos(d.x), sp=sin(d.x), cr=cos(d.y), sr=sin(d.y);
  q.xy=vec2(cp*q.x-sp*q.y,sp*q.x+cp*q.y);
  q.yz=vec2(cr*q.y-sr*q.z,sr*q.y+cr*q.z);
  return q+vec3(0.,g.y,0.);
}`;
