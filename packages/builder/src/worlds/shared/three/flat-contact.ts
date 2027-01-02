import { Quaternion, Vector3, Vector4, type IUniform } from "three";
import { handData } from "./flat-hand-data.ts";
import { restJoints } from "./flat-rig.ts";

const stride = 8, legs = 6, limbs = 12;

/** One capsule holds an endpoint and inverse squared radius, then its axis and inverse squared length. */
export class BodyContacts {
  readonly feet = [new Vector4(), new Vector4()];
  readonly segments = new Float32Array(stride * limbs);
  private readonly lower = this.segments.subarray(0, stride * legs);
  private readonly q = new Quaternion();
  private readonly p = new Vector3();
  private readonly start = new Vector3();
  private readonly end = new Vector3();
  private active = false;

  /** Use exactly the packed bone rotations, translations and scale used by the skin. */
  update(data: Int16Array, at: ArrayLike<number>, turn: readonly number[], size: number, floor: number,
    tall: boolean, dressed: boolean, ankle?: number): void {
    const { p, q, start, end, segments } = this, ahead = turn[0]!, across = turn[1]!;
    function place(out: Vector3, joint: number, x: number, y: number, z: number) {
      const o = joint * 8;
      p.set(x, y, z).applyQuaternion(q.fromArray(data, o).normalize());
      p.x += data[o + 4]! * 4 / 32767;
      p.y += data[o + 5]! * 4 / 32767;
      p.z += data[o + 6]! * 4 / 32767;
      out.set(at[0]! + size * (p.x * across + p.z * ahead), at[1]! + size * p.y, at[2]! + size * (p.z * across - p.x * ahead));
    }
    function segment(index: number, radius: number) {
      const i = index * stride;
      start.toArray(segments, i);
      segments[i + 3] = 1 / (size * radius) ** 2;
      p.subVectors(end, start).toArray(segments, i + 4);
      segments[i + 7] = 1 / Math.max(1e-9, p.lengthSq());
      start.copy(end);
    }
    this.active = dressed;
    if (dressed) {
      const hip = tall ? .096 : .087, y = tall ? .925 : .855;
      place(start, 0, -hip, y, -.018);
      place(end, 0, hip, y, -.018);
      segment(0, tall ? .112 : .109);
      place(start, 1, 0, tall ? 1.044 : .995, -.011);
      place(end, 2, 0, tall ? 1.339 : 1.26, .003);
      segment(1, tall ? .145 : .131);
    }
    const bind = restJoints(tall);
    for (let side = 0; side < 2; side++) {
      const sign = side ? -1 : 1, leg = 59 + side * 3, arm = 7 + side * 24;
      const foot = this.feet[side]!;
      place(start, leg + 2, sign * (ankle ?? bind.heel.x), 0, tall ? .039 : .052);
      if (Math.abs(start.y - floor) > .086 * size) foot.set(0, 0, 0, 0);
      else foot.set(start.x, start.z, ahead, across);
      if (!dressed) continue;
      const { hip, knee, heel, shoulder, elbow } = bind;
      place(start, leg, sign * hip.x, hip.y, hip.z);
      place(end, leg + 1, sign * knee.x, knee.y, knee.z);
      segment(2 + side * 2, tall ? .083 : .078);
      place(end, leg + 2, sign * heel.x, heel.y, heel.z);
      segment(3 + side * 2, tall ? .055 : .051);
      place(start, arm, sign * shoulder.x, shoulder.y, shoulder.z);
      place(end, arm + 1, sign * elbow.x, elbow.y, elbow.z);
      segment(6 + side * 3, tall ? .054 : .049);
      // The wrist and middle finger use the fitted hand's own coordinates.
      place(end, arm + 4, 0, 0, 0);
      segment(7 + side * 3, tall ? .046 : .042);
      const [x, y, z] = handData(tall).joints[1]![2]!;
      place(end, arm + 11, -sign * x, y, z);
      segment(8 + side * 3, tall ? .042 : .039);
    }
  }

  seat(uniforms: Record<string, IUniform>): void {
    const count = uniforms["occupied"];
    if (!this.active || !count || count.value >= 2) return;
    uniforms["onSeat"]!.value.set(this.lower, count.value++ * this.lower.length);
  }
}

// Take the strongest blocker in the outward hemisphere. Several capsules can meet at a joint.
// The squared gap bounds the reach, so cloth never darkens a distant surface.
const coverage = `
float coverAt(vec3 p,vec3 n,vec4 root,vec4 axis){
  vec3 d=root.xyz-p;
  d+=axis.xyz*clamp(-dot(d,axis.xyz)*axis.w,0.,1.);
  float r2=dot(d,d), gap=max(r2*root.w-1.,0.);
  float facing=smoothstep(-.05,.8,dot(n,d)*inversesqrt(max(1.e-8,r2)));
  return facing*max(0.,1.-.19*gap)/(1.+.94*gap);
}
`;

// One evaluation per vertex. Ignore the receiving limb, including the cuff where it meets the palm.
export const bodyContact = coverage + `
uniform vec4 nearLimb[24];
out float visibility;
out vec2 hem;
// Limit the hem shadow to the width of the pelvis. The first coordinate follows the unposed seam.
float waist(vec3 p){
  vec3 d=nearLimb[0].xyz+.5*nearLimb[1].xyz-p;
  return 1.-smoothstep(2.6,4.2,dot(d,d)*nearLimb[0].w);
}
float contactAt(vec3 p,vec3 n,int joint){
  if(nearLimb[0].w<=0.)return 1.;
  int j=joint>=30&&joint<54 ? joint-24 : joint;
  int arm=joint>=30 ? 18 : 12, leg=joint>=62 ? 8 : 4;
  int owner=j<1 ? 0 : j<6 ? 2 : j<8 ? arm : j<10 ? arm+2 : j<30 ? arm+4 :
    j<59 ? -1 : leg+int(joint!=59&&joint!=62)*2;
  float shade=0.;
  for(int i=0;i<24;i+=2){
    if(i==owner || (owner==arm+4 && i==arm+2)) continue;
    shade=max(shade,coverAt(p,n,nearLimb[i],nearLimb[i+1]));
  }
  return 1.-min(.52,.455*shade);
}
`;

// Seats have large triangles. Shade only nearby fragments and fade out above the floor contact.
export const seatContact = coverage + `
uniform vec4 onSeat[24];
uniform int occupied;
float seatShade(vec3 p,vec3 n,float height){
  if(height<.055)return 1.;
  float shade=0.;
  for(int k=0;k<2;k++){
    if(k>=occupied)break;
    int start=k*12;
    vec3 delta=(p-onSeat[start].xyz)*homeAxis.z;
    if(dot(delta,delta)>1.5)continue;
    for(int i=0;i<12;i+=2)shade=max(shade,coverAt(p,n,onSeat[start+i],onSeat[start+i+1]));
  }
  return 1.-min(.56,.546*shade)*smoothstep(.055,.245,height);
}
`;
