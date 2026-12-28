// The soft contact shadows under the parked and moving cars, all in one draw.
import { GLSL3, RawShaderMaterial } from "three";
import { eyeDepth, eyeDepthUniform } from "./eye-depth.ts";

const shadowVertex = `precision highp float;
in vec3 position; in vec2 uv; in mat4 instanceMatrix;
uniform mat4 projectionMatrix; uniform mat4 modelViewMatrix; ${eyeDepthUniform}
out vec2 vUv;
void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.); ${eyeDepth} }`;

const shadowFragment = `precision highp float;
in vec2 vUv;
uniform float uAlpha;
out vec4 fragColor;
void main(){
  vec2 p=vUv*2.-1.;
  vec2 d=abs(p);
  float body=smoothstep(1.0,0.46,max(d.x,d.y))*smoothstep(1.24,0.52,length(d));
  vec2 w=abs(p)-vec2(0.72,0.58);
  float tyre=smoothstep(0.32,0.06,length(vec2(w.x*1.55,w.y*0.85)));
  float a=clamp(body*0.78+tyre*0.65,0.0,0.96)*uAlpha;
  fragColor=vec4(0.02,0.025,0.035,a);
}`;

export const carShadowMaterial = (depth: { value: number[] }): RawShaderMaterial => new RawShaderMaterial({
  glslVersion: GLSL3, vertexShader: shadowVertex, fragmentShader: shadowFragment,
  uniforms: { uAlpha: { value: 0.62 }, eyeDepth: depth }, transparent: true, depthWrite: false,
  polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2,
});
