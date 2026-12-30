// The Detailed look's moon: its true size, the grey seas, a soft terminator, and light that adds to the sky it stands in,
// so by day it is pale and its dark side is simply the sky. Cloud before it takes its light away.
import { AddEquation, CustomBlending, DoubleSide, GLSL3, LessEqualDepth, OneFactor, RawShaderMaterial } from "three";
import { coverSeen, type Vec3 } from "../layout/index.ts";
import type { SceneFrame } from "./scene-frame.ts";

/** Half the moon's mean apparent size, 0.52 degrees across. */
export const MOON_RADIUS = Math.tan((0.26 * Math.PI) / 180);
/** The mesh reaches a little past the limb, so its edge can fade over a pixel. */
export const MOON_MARGIN = 1.12;

// The seas as soft ellipses that run together, on the disc with lunar north up: centre and half axes, west to the left.
const SEAS = [
  [-0.24, 0.52, 0.31, 0.28], [0.26, 0.45, 0.2, 0.19], [0.46, 0.14, 0.26, 0.2], [0.79, 0.29, 0.08, 0.12], [0.75, -0.1, 0.13, 0.2], [0.53, -0.27, 0.12, 0.11],
  [0.02, 0.82, 0.42, 0.05], [-0.7, 0.24, 0.2, 0.42], [-0.42, 0.02, 0.28, 0.16], [-0.25, -0.32, 0.22, 0.17], [-0.58, -0.4, 0.13, 0.13], [-0.02, 0.05, 0.12, 0.1],
];

const FRAG = `precision highp float;
in vec2 disc;
uniform float phase;
uniform vec2 north;
uniform vec3 light;
out vec4 fragColor;
const vec4 SEAS[${SEAS.length}]=vec4[](${SEAS.map((sea) => `vec4(${sea.map((v) => v.toFixed(2)).join(",")})`).join(",")});
void main(){
  vec2 at=disc*${MOON_MARGIN.toFixed(2)};
  float r=length(at),px=max(fwidth(r),.01),limb=1.-smoothstep(1.-px*.5,1.+px*.5,r);
  if(limb<=0.) discard;
  float z=sqrt(max(0.,1.-r*r)),k=phase*2.-1.;
  float sunward=at.x*sqrt(max(0.,1.-k*k))+z*k;
  vec2 face=vec2(dot(at,vec2(-north.y,north.x)),dot(at,north));
  vec2 shore=face+.024*vec2(sin(face.y*17.+2.*face.x)+.6*sin(face.y*41.),sin(face.x*19.-3.*face.y)+.6*sin(face.x*37.));
  float sea=0.;
  for(int i=0;i<${SEAS.length};i++){vec2 d=(shore-SEAS[i].xy)/SEAS[i].zw;sea+=exp(-dot(d,d));}
  sea=smoothstep(.28,.95,sea)*(.93+.07*sin(face.x*23.)*sin(face.y*29.));
  float tycho=exp(-dot(face-vec2(-.14,-.68),face-vec2(-.14,-.68))*60.);
  float grey=(.94-.38*sea+.1*tycho)*smoothstep(-.03,.3,sunward);
  fragColor=vec4(light*grey*limb,0.);
}`;

export function moonSurface(vertexShader: string): RawShaderMaterial {
  return new RawShaderMaterial({
    vertexShader, fragmentShader: FRAG, glslVersion: GLSL3,
    uniforms: { phase: { value: 1 }, north: { value: [0, 1] }, light: { value: [0, 0, 0] } },
    side: DoubleSide, depthFunc: LessEqualDepth, depthTest: true, depthWrite: false, transparent: false,
    blending: CustomBlending, blendEquation: AddEquation, blendSrc: OneFactor, blendDst: OneFactor,
  });
}

const smooth = (from: number, to: number, v: number): number => { const t = Math.max(0, Math.min(1, (v - from) / (to - from))); return t * t * (3 - 2 * t); };

/** What the moon adds to the sky: warm grey and bright by night, a pale trace by day, less in low air, none behind cloud. */
export function moonShine({ sun, moon, sky }: Pick<SceneFrame["lighting"], "sun" | "moon" | "sky">): Vec3 {
  if (!moon) return [0, 0, 0];
  const day = smooth(-8, 3, sun?.elevation ?? -90), open = 1 - coverSeen(sky?.setup.air.cover ?? 0, moon.direction[1]);
  const level = (1.05 + (0.2 - 1.05) * day) * smooth(-1, 12, moon.elevation) * open;
  return [level, level * 0.96, level * (0.87 + 0.09 * day)];
}
