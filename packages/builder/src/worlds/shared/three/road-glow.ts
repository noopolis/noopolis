// The light of vehicles on the road after dusk: what falls out of the windows of a lit tram or bus, and the lamps of what
// drives, with the glare of the lamps themselves. No lights of the scene: one soft shape a piece, all in a single draw.
import {
  AddEquation, CustomBlending, DoubleSide, GLSL3, InstancedBufferAttribute, InstancedMesh, Matrix4, OneFactor, PlaneGeometry, RawShaderMaterial, Vector3, type Object3D,
} from "three";
import { eyeDepth, eyeDepthUniform } from "./eye-depth.ts";
import type { LampKind, RoadGlow, SceneLighting } from "./scene-frame.ts";

const MOST = 128, LIFT = .012, METRE = 1 / 2.4;
// How far each shape reaches past what throws it: along, and to each side of its flank, in metres.
const REACH = { cabin: [1.2, 2.8], head: [16, 1.7], tail: [3, .5] } as const;
const KIND = { cabin: 0, head: 1, tail: 2, front: 3, rear: 4 } as const;
// Half the width of a lamp's glare in units, how far it stands before the lamp, and the least it covers of the view from afar.
const GLARE = .3, BEFORE = .06, AFAR = .009;
const isLamp = (kind: RoadGlow["kind"]): kind is LampKind => kind === "front" || kind === "rear";

const vertex = `precision highp float;
in vec3 position; in vec2 uv; in mat4 instanceMatrix; in vec4 glow;
uniform mat4 projectionMatrix; uniform mat4 modelViewMatrix; ${eyeDepthUniform}
out vec2 at; flat out vec4 way;
void main(){ at=uv; way=glow; gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.); ${eyeDepth} }`;

// Across the shape at.x runs from flank to flank, at.y along the car from its back to its front. way holds the kind, the
// strength and the share of the shape that lies under the car itself.
const fragment = `precision highp float;
in vec2 at; flat in vec4 way;
out vec4 fragColor;
void main(){
  vec2 p=at*2.-1.;
  vec3 light;
  if(way.x<.5){
    vec2 out_=max(abs(p.yx)-way.zw,0.)/(1.-way.zw);
    // Dark under the car itself: the light leaves by the windows and comes down a step beside it, hardly before its ends.
    float far=min(1.,length(out_)),fall=1.-far;
    light=vec3(1.,.95,.84)*smoothstep(0.,.3,far)*fall*fall*mix(.3,1.,out_.y/max(far,.001))*.2;
  }else if(way.x<1.5){
    // Two beams that widen and run together a few metres ahead.
    float wide=.34+.5*at.y,off=.36*(1.-.6*at.y);
    float a=(p.x-off)/wide,b=(p.x+off)/wide;
    float edge=1.-smoothstep(.45,1.,abs(p.x));
    light=vec3(1.,.95,.84)*(exp(-a*a*2.)+exp(-b*b*2.))*smoothstep(.02,.26,at.y)*pow(1.-at.y,1.6)*edge*.2;
  }else if(way.x<2.5){
    float fall=max(0.,1.-length(vec2(p.x,at.y)));
    light=vec3(1.,.07,.03)*fall*fall*.08;
  }else{
    // The lamp burns white in its middle; its halo has its colour.
    float r=length(p),rim=max(0.,1.-r);
    bool rear=way.x>3.5;
    light=(rear?vec3(1.,.12,.06)*.75:vec3(1.,.98,.93)*1.5)*exp(-r*r*(rear?40.:26.))+(rear?vec3(1.,.06,.03)*.3:vec3(1.,.95,.84)*.34)*rim*rim*rim;
  }
  fragColor=vec4(light*way.y,1.);
}`;

export class RoadGlows {
  private readonly material: RawShaderMaterial;
  private readonly mesh: InstancedMesh;
  private readonly ways = new InstancedBufferAttribute(new Float32Array(MOST * 4), 4);
  private readonly place = new Matrix4();
  private readonly size = new Vector3();
  private readonly across = new Vector3();
  private readonly over = new Vector3();

  constructor(depth: { value: number[] }) {
    this.material = new RawShaderMaterial({
      glslVersion: GLSL3, vertexShader: vertex, fragmentShader: fragment, uniforms: { eyeDepth: depth }, transparent: true, depthWrite: false, side: DoubleSide,
      blending: CustomBlending, blendEquation: AddEquation, blendSrc: OneFactor, blendDst: OneFactor,
      polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4,
    });
    const plane = new PlaneGeometry(1, 1).rotateX(Math.PI / 2);
    plane.setAttribute("glow", this.ways);
    this.mesh = new InstancedMesh(plane, this.material, MOST);
    this.mesh.frustumCulled = false;
  }

  /** Lays the glows of a frame, nearest first when there are too many, and appends their one draw to `target`. */
  emit(glows: readonly RoadGlow[], eye: Vector3, { glow }: SceneLighting, target: Object3D[]): void {
    const far = ({ at }: RoadGlow): number => (at[0]! - eye.x) ** 2 + (at[2]! - eye.z) ** 2;
    const near = glows.length > MOST ? [...glows].sort((a, b) => far(a) - far(b)).slice(0, MOST) : glows;
    for (const [i, piece] of near.entries()) {
      const { at, turn, from, to, side, kind, power = 1 } = piece;
      if (isLamp(kind)) { this.lamp(i, piece, KIND[kind], eye, glow); continue; }
      const [ahead, beside] = REACH[kind], along = ahead * METRE, across = side + beside * METRE;
      const start = kind === "cabin" ? from - along : kind === "head" ? to : from, end = kind === "cabin" ? to + along : kind === "head" ? to + along : from - along;
      const middle = (start + end) / 2, [tx = 1, tz = 0] = turn;
      // The plane's x lies across the car and its z along it, from its back (or its lamps) on.
      this.size.set(2 * across, 1, end - start);
      this.place.makeRotationY(Math.PI / 2 - Math.atan2(tz, tx)).scale(this.size).setPosition(at[0]! + tx * middle, at[1]! + LIFT, at[2]! + tz * middle);
      this.mesh.setMatrixAt(i, this.place);
      this.ways.setXYZW(i, KIND[kind], glow * power, (to - from) / (to - from + 2 * along), side / across);
    }
    if (!near.length) return;
    this.mesh.count = near.length;
    this.mesh.instanceMatrix.needsUpdate = this.ways.needsUpdate = true;
    target.push(this.mesh);
  }

  // A lamp's glare faces the eye, and dies away as the lamp turns from it.
  private lamp(i: number, { at, turn, power = 1 }: RoadGlow, kind: number, eye: Vector3, glow: number): void {
    const away = this.size.set(eye.x - at[0]!, eye.y - at[1]!, eye.z - at[2]!), far = away.length();
    away.divideScalar(far || 1);
    const facing = Math.max(0, away.x * turn[0]! + away.z * turn[1]!), half = Math.max(GLARE, far * AFAR);
    this.across.set(away.z, 0, -away.x).normalize();
    this.over.crossVectors(away, this.across);
    this.place.makeBasis(this.across.multiplyScalar(2 * half), away, this.over.multiplyScalar(2 * half))
      .setPosition(at[0]! + away.x * BEFORE, at[1]! + away.y * BEFORE, at[2]! + away.z * BEFORE);
    this.mesh.setMatrixAt(i, this.place);
    this.ways.setXYZW(i, kind, glow * power * Math.sqrt(facing), 0, 0);
  }

  dispose(): void { this.mesh.geometry.dispose(); this.mesh.dispose(); this.material.dispose(); }
}
