// A person look's skeleton: fifteen bones laid over the drawn body (look-person-*.ts) in its rest pose, standing,
// seated or asleep under a blanket. Each model vertex takes one or two bones, worked out once from where it lies at
// rest (bakeBones), so the painters can pose the same shared model per instance with one 3x4 matrix a bone
// (skinMatrices, solved in body-pose.ts) and keep its normals and shading. Looks only; DOM-free and three-free.

/** A mutable point or direction in a body model's frame. */
export type Triple = [number, number, number];
type Vec3 = Triple;
export type Mat3 = [number, number, number, number, number, number, number, number, number];
export type SkeletonShape = "standing" | "seated" | "lying";

// `prop` is no part of the body: it carries what the body uses where it lies (a laptop on the table, a pot on the stove).
export const bone = Object.freeze({ pelvis: 1, chest: 2, head: 3, upperArm: [4, 7], forearm: [5, 8], hand: [6, 9], thigh: [10, 13], shin: [11, 14], foot: [12, 15],
  prop: 16, jaw: 17 });
export const boneCount = 18;
// Each bone's parent (0 for the root and for "no bone").
export const boneParents: readonly number[] = [0, 0, 1, 2, 2, 4, 5, 2, 7, 8, 1, 10, 11, 1, 13, 14, 0, 3];
// Twelve floats a bone: three rows of a 3x4 matrix taking a rest point to its posed place.
export const poseFloats = boneCount * 12;

/** What the skeleton needs to know of a body's frame (look-person-traits.ts Frame). */
export interface SkeletonMeasures { armZ: number; legZ: number; tune: number; legR: number }

/** How a shared model is skinned: its body's rest skeleton and measures, and the one bone that carries all of it when
 * one does (a head part, a phone in a hand; 0 leaves a thing on a table where it lies in the body's frame). */
export interface MeshSkin {
  rest: RestSkeleton;
  measures: SkeletonMeasures;
  bone?: number | undefined;
  // A skinned model's two bones and blend per corner (first bone, second bone plus blend), two floats a corner in face
  // order for the GPU, and the same by point for drawing on the CPU.
  weights?: { get(point: readonly number[]): readonly [number, number] | undefined };
  buffer?: Float32Array;
}

/** Where each bone turns at rest (its pivot), and the far end of each limb's last bone, in the model frame. */
export interface RestSkeleton {
  kind: SkeletonShape;
  joints: readonly Vec3[];
  // The seat's height under a seated model (the underside of its thighs at rest), and the points it sits on: under
  // the hips and thighs, and the sides of the hips.
  seat: number;
  sitsOn: readonly Vec3[];
  // The hand's and foot's far ends, by side (-1 then +1).
  handEnds: readonly [Vec3, Vec3];
  toes: readonly [Vec3, Vec3];
  // The floor a standing or seated model's feet rest on (none under a lying one).
  ground?: number;
}

const sides = [-1, 1] as const;

/** The rest skeleton of a person's model: standing, seated (thighs along the seat, hands on the lap) or lying under a
 * blanket, raised by `dy` (a seated model's lift onto its seat, body-idle-pose.ts frame). */
export function restSkeleton(kind: SkeletonShape, m: SkeletonMeasures, dy = 0): RestSkeleton {
  const joints: Vec3[] = Array.from({ length: boneCount }, (): Vec3 => [0, 0, 0]);
  const put = (b: number, x: number, y: number, z: number): void => { joints[b] = [x, y + dy, z]; };
  if (kind === "lying") {
    // Head toward +X on its pillow, the blanket over the rest (look-person-body.ts drawSleeper).
    put(bone.pelvis, -.3, .1, 0);
    put(bone.chest, -.05, .11, 0);
    put(bone.head, .25, .2, 0);
    for (const [i, s] of sides.entries()) {
      put(bone.upperArm[i]!, .1, .12, s * m.armZ); put(bone.forearm[i]!, -.05, .12, s * m.armZ); put(bone.hand[i]!, -.18, .12, s * m.armZ);
      put(bone.thigh[i]!, -.3, .1, s * m.legZ); put(bone.shin[i]!, -.45, .1, s * m.legZ); put(bone.foot[i]!, -.58, .1, s * m.legZ);
    }
    const ends = sides.map((s): Vec3 => [-.25, .12 + dy, s * m.armZ]) as [Vec3, Vec3];
    return { kind, joints, seat: dy, sitsOn: [], handEnds: ends, toes: sides.map((s): Vec3 => [-.62, .12 + dy, s * m.legZ]) as [Vec3, Vec3] };
  }
  const seated = kind === "seated", hip = seated ? .42 : .45;
  put(bone.pelvis, 0, hip, 0);
  put(bone.chest, 0, .53, 0);
  put(bone.head, .005, .785, 0);
  for (const [i, s] of sides.entries()) {
    put(bone.upperArm[i]!, -.006, .745, s * m.armZ);
    if (seated) { put(bone.forearm[i]!, .015, .578, s * m.armZ); put(bone.hand[i]!, .205, .472, s * m.armZ); }
    else { put(bone.forearm[i]!, .004, .61, s * m.armZ); put(bone.hand[i]!, .02, .455, s * m.armZ); }
    put(bone.thigh[i]!, 0, hip, s * m.legZ);
    if (seated) { put(bone.shin[i]!, .255, .42, s * m.legZ); put(bone.foot[i]!, .26, .065, s * m.legZ); }
    else { put(bone.shin[i]!, 0, .27, s * m.legZ); put(bone.foot[i]!, 0, .065, s * m.legZ); }
  }
  const handEnds = sides.map((s, i): Vec3 => {
    const w = joints[bone.hand[i]!]!;
    return seated ? [w[0] + .075, w[1] - .012, w[2]] : [w[0] + .012, w[1] - .075, s * m.armZ];
  }) as [Vec3, Vec3];
  const toes = sides.map((_, i): Vec3 => { const a = joints[bone.foot[i]!]!; return [a[0] + .11, a[1] - .045, a[2]]; }) as [Vec3, Vec3];
  const seat = (seated ? .42 - m.legR * 1.2 : 0) + dy;
  const sitsOn = seated ? [...[-.06, 0, .06, .12].flatMap((x) => sides.map((s): Vec3 => [x, seat, s * m.legZ])),
    ...sides.map((s): Vec3 => [0, seat + .06, s * (m.legZ + m.legR * 1.2)])] : [];
  return { kind, joints, seat, sitsOn, handEnds, toes, ground: dy };
}

const smooth = (x: number): number => x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x);

// The nearest of a chain's segments to a point: its index, how far along it (0 to 1) and its length.
function nearestSegment(p: Vec3, chain: readonly Vec3[]): { k: number; u: number; length: number } {
  let best = { k: 0, u: 0, length: 1 }, bestD = Infinity;
  for (let k = 0; k + 1 < chain.length; k++) {
    const a = chain[k]!, b = chain[k + 1]!, d: Vec3 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    const ll = d[0] * d[0] + d[1] * d[1] + d[2] * d[2] || 1e-9;
    const u = Math.max(0, Math.min(1, ((p[0] - a[0]) * d[0] + (p[1] - a[1]) * d[1] + (p[2] - a[2]) * d[2]) / ll));
    const q = [a[0] + d[0] * u - p[0], a[1] + d[1] * u - p[1], a[2] + d[2] * u - p[2]], dist = q[0]! ** 2 + q[1]! ** 2 + q[2]! ** 2;
    if (dist < bestD) { bestD = dist; best = { k, u, length: Math.sqrt(ll) }; }
  }
  return best;
}

// A vertex on a limb chain: its segment's bone, blended toward the bone before it near its start (the parent: chest or
// pelvis for the first) and toward the next near its end. Bands are how far from a joint the blend reaches.
function onChain(p: Vec3, chain: readonly Vec3[], bones: readonly number[], parent: number, bands: readonly number[]): [number, number, number] {
  const { k, u, length } = nearestSegment(p, chain), own = bones[k]!;
  const fromStart = u * length, toEnd = (1 - u) * length, start = bands[k]!, end = bands[k + 1] ?? 0;
  if (fromStart < start) return [own, k ? bones[k - 1]! : parent, .5 * (1 - fromStart / start)];
  if (end && toEnd < end && k + 1 < bones.length) return [own, bones[k + 1]!, .5 * (1 - toEnd / end)];
  return [own, own, 0];
}

/** Which bones move a model point at rest, and how much the second one does: [first, second, weight of the second].
 * `fixed` names the one bone of a part that moves whole. */
export function boneOf(point: readonly number[], rest: RestSkeleton, m: SkeletonMeasures, fixed?: number): [number, number, number] {
  if (fixed !== undefined) return [fixed, fixed, 0];
  const j = rest.joints, dy = j[bone.pelvis]![1] - (rest.kind === "seated" ? .42 : rest.kind === "lying" ? .1 : .45);
  const p: Vec3 = [point[0] ?? 0, (point[1] ?? 0) - dy, point[2] ?? 0], at: Vec3 = [p[0], p[1] + dy, p[2]];
  const side = p[2] < 0 ? 0 : 1;
  if (rest.kind === "lying") {
    if (p[0] > .2) return [bone.head, bone.chest, .5 * smooth((.28 - p[0]) / .08)];
    if (p[0] > -.2) return [bone.chest, bone.pelvis, .5 * smooth((-.1 - p[0]) / .1)];
    return [bone.pelvis, bone.chest, .5 * smooth((p[0] + .3) / .1)];
  }
  const seated = rest.kind === "seated";
  if (Math.abs(p[2]) >= m.tune - 1e-4 && p[1] < .8) {
    const chain = [j[bone.upperArm[side]!]!, j[bone.forearm[side]!]!, j[bone.hand[side]!]!, rest.handEnds[side]!];
    return onChain(at, chain, [bone.upperArm[side]!, bone.forearm[side]!, bone.hand[side]!], bone.chest, [.05, .03, .018]);
  }
  const leg = seated ? p[0] > .02 && p[1] < .5 : p[1] < .44;
  if (leg) {
    const chain = [j[bone.thigh[side]!]!, j[bone.shin[side]!]!, j[bone.foot[side]!]!, rest.toes[side]!];
    const [a, b, w] = onChain(at, chain, [bone.thigh[side]!, bone.shin[side]!, bone.foot[side]!], bone.pelvis, [seated ? .07 : .05, .035, .025]);
    // Between the legs (a skirt's middle), half with the other leg.
    if (w === 0 && Math.abs(p[2]) < .02) {
      const other = a === bone.thigh[side] ? bone.thigh[1 - side]! : a === bone.shin[side] ? bone.shin[1 - side]! : a;
      return [a, other, .5 * (1 - Math.abs(p[2]) / .02)];
    }
    return [a, b, w];
  }
  if (p[1] > .8) return [bone.head, bone.chest, .5 * smooth((.83 - p[1]) / .03)];
  if (p[1] > .7) return [bone.chest, bone.head, .5 * smooth((p[1] - .76) / .04)];
  if (p[1] > .53) return [bone.chest, bone.pelvis, .5 * smooth((.57 - p[1]) / .04)];
  return [bone.pelvis, bone.chest, .5 * smooth((p[1] - .49) / .04)];
}

/** Two floats a vertex for a six-float vertex buffer: the first bone, and the second bone plus its weight (under 1). */
export function bakeBones(vertices: ArrayLike<number>, rest: RestSkeleton, m: SkeletonMeasures, fixed?: number): Float32Array {
  const count = Math.floor(vertices.length / 6), out = new Float32Array(count * 2);
  for (let i = 0; i < count; i++) {
    const [a, b, w] = boneOf([vertices[i * 6]!, vertices[i * 6 + 1]!, vertices[i * 6 + 2]!], rest, m, fixed);
    out[i * 2] = a;
    out[i * 2 + 1] = b + Math.min(.995, Math.max(0, w));
  }
  return out;
}

/** A model point skinned by a body's bone matrices (JavaScript twin of bodySkinPoint in the shader). */
export function skinPoint(p: readonly number[], a: number, second: number, pose: ArrayLike<number>): Vec3 {
  const apply = (b: number): Vec3 => {
    const o = b * 12, x = p[0] ?? 0, y = p[1] ?? 0, z = p[2] ?? 0;
    return [pose[o]! * x + pose[o + 1]! * y + pose[o + 2]! * z + pose[o + 3]!, pose[o + 4]! * x + pose[o + 5]! * y + pose[o + 6]! * z + pose[o + 7]!,
      pose[o + 8]! * x + pose[o + 9]! * y + pose[o + 10]! * z + pose[o + 11]!];
  };
  if (a < .5) return [p[0] ?? 0, p[1] ?? 0, p[2] ?? 0];
  const q = apply(Math.round(a)), b = Math.floor(second), w = second - b;
  if (w > 0) {
    const r = apply(b);
    for (let i = 0; i < 3; i++) q[i] = q[i]! + (r[i]! - q[i]!) * w;
  }
  // The unbound root's first two texels carry the cushion planes in the sitter's frame.
  if (pose[0]! > 0) {
    const front = pose[1]!, back = pose[2]!, arm = pose[4]!, side = pose[5]!;
    // Bound the raised edges with a shallow slope above the depressed centre.
    const seat = pose[0]! + pose[7]! * Math.min(Math.max(1, q[0] / front), .19 + 1.1 * (Math.abs(q[0] / front) + Math.abs(q[2] / arm)));
    if (q[1] < pose[3]!) q[0] = Math.max(q[0], -back);
    // Keep both ends of a long skirt panel above the seat, including hems beyond the edge.
    if (a === bone.thigh[0] || a === bone.thigh[1]) q[1] = Math.max(q[1], seat);
    if (q[1] < seat && q[0] < front) {
      if (front - q[0] < seat - q[1]) q[0] = front;
      else q[1] = seat;
    }
    if (side && q[2] * side > arm && q[1] < pose[6]! && q[0] < front) {
      if (q[2] * side - arm < pose[6]! - q[1]) q[2] = side * arm;
      else q[1] = pose[6]!;
    }
  }
  return q;
}

// The GLSL twin: `vec3 bodySkinPoint(vec3 p)` with the per-vertex `bones` and the instance's `itemPose` (signed row + 1, or 0).
export const bodySkinShader = `
in vec2 bones;
in float itemPose;
uniform highp sampler2D bodyPoses;
vec3 skinBone(vec3 p, int b, int row){
  vec4 q=vec4(p,1.);
  return vec3(dot(texelFetch(bodyPoses,ivec2(b*3,row),0),q),dot(texelFetch(bodyPoses,ivec2(b*3+1,row),0),q),
    dot(texelFetch(bodyPoses,ivec2(b*3+2,row),0),q));
}
vec3 bodySkinPoint(vec3 p){
  if(bones.x<.5) return p;
  int row=int(abs(itemPose)-.5), a=int(bones.x+.5);
  float b=floor(bones.y), w=bones.y-b;
  vec3 q=skinBone(p,a,row);
  if(w>0.) q=mix(q,skinBone(p,int(b+.5),row),w);
  if(itemPose<0.){
    vec4 seat=texelFetch(bodyPoses,ivec2(0,row),0);
    vec4 arm=texelFetch(bodyPoses,ivec2(1,row),0);
    seat.x+=arm.w*min(max(1.,q.x/seat.y),.19+1.1*(abs(q.x/seat.y)+abs(q.z/arm.x)));
    if(q.y<seat.w) q.x=max(q.x,-seat.z);
    if(a==${bone.thigh[0]} || a==${bone.thigh[1]}) q.y=max(q.y,seat.x);
    if(q.y<seat.x && q.x<seat.y){
      if(seat.y-q.x<seat.x-q.y) q.x=seat.y;
      else q.y=seat.x;
    }
    if(arm.y!=0. && q.z*arm.y>arm.x && q.y<arm.z && q.x<seat.y){
      if(q.z*arm.y-arm.x<arm.z-q.y) q.z=arm.y*arm.x;
      else q.y=arm.z;
    }
  }
  return q;
}`;
