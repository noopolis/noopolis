// Single-draw-call instanced far-walker dots with constant CSS pixel size, CVD-safe group colours
// and non-colour shape/ring cues; and, for a real eye, far figures sized by depth in their body's own colour and light. Warmed asynchronously during mount so the first frame never stalls.
import {
  CustomBlending, DoubleSide, DynamicDrawUsage, InstancedBufferGeometry, InstancedInterleavedBuffer,
  InterleavedBufferAttribute, LessEqualDepth, Mesh, OneFactor, OneMinusSrcAlphaFactor, RawShaderMaterial,
  SrcAlphaFactor, Uint16BufferAttribute, Float32BufferAttribute,
} from "three";
import type { AxisView } from "./axis-camera.ts";
import type { Occlusion } from "./occlusion.ts";
import type { DotDraw, SceneLighting } from "./scene-frame.ts";
import { DOT_INSTANCE_FLOATS, PEDESTRIAN_SHAPE_OFFSET } from "../layout/index.ts";

const dotVertexShader = `attribute vec2 corner;
attribute vec4 dotPosSize;
attribute vec4 dotColorAlpha;
attribute vec2 dotShapeRing;
uniform mat4 projectionMatrix;
uniform mat4 viewMatrix;
uniform vec2 viewportCss;
varying vec2 vLocalPx;
varying float vRadiusPx;
varying vec3 vColor;
varying float vAlpha;
varying vec2 vShapeRing;
void main(){
  float r=dotPosSize.w*0.5;
  float pad=r+1.25;
  vec4 clip=projectionMatrix*vec4(dotPosSize.xyz,1.0);
  vec2 px=corner*pad*2.0/max(viewportCss,vec2(1.0));
  vec3 right=vec3(viewMatrix[0][0],viewMatrix[1][0],viewMatrix[2][0]);
  vec3 look=vec3(viewMatrix[0][2],viewMatrix[1][2],viewMatrix[2][2]);
  float wppX=clip.w/max(abs(projectionMatrix[0][0]),0.0001);
  float wppY=clip.w/max(abs(projectionMatrix[1][1]),0.0001);
  vec3 world=dotPosSize.xyz+right*px.x*wppX+vec3(0.0,px.y*wppY,0.0)-look*0.04;
  gl_Position=projectionMatrix*vec4(world,1.0);
  vLocalPx=corner*pad;
  vRadiusPx=r;
  vColor=dotColorAlpha.rgb;
  vAlpha=dotColorAlpha.a;
  vShapeRing=dotShapeRing;
}`;

const dotFragmentShader = `precision mediump float;
uniform vec3 daylightGain;
varying vec2 vLocalPx;
varying float vRadiusPx;
varying vec3 vColor;
varying float vAlpha;
varying vec2 vShapeRing;
float markerDistance(vec2 p, float r, float shape){
  if (shape < 0.5) {
    return length(p) - r;
  }
  if (shape < 1.5) {
    return (abs(p.x) + abs(p.y)) * 0.78 - r;
  }
  if (shape < 2.5) {
    vec2 q = abs(p) - vec2(r * 0.68);
    return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r * 0.24;
  }
  vec2 t = vec2(abs(p.x), p.y + r * 0.22);
  float s = r * 1.18;
  return max(t.x * 0.8660254 + t.y * 0.5, -t.y) - s * 0.52;
}
void main(){
  float shape = vShapeRing.x;
  float r = vRadiusPx;
  float d;
  if (vShapeRing.y > 1.5) {
    // A far figure: a body a third as wide as it is tall, feet at the bottom of the box, and a head.
    vec2 p = vLocalPx;
    vec2 q = abs(p - vec2(0.0, -r * 0.28)) - vec2(r * 0.22, r * 0.58);
    float trunk = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r * 0.12;
    d = min(trunk, length(p - vec2(0.0, r * 0.68)) - r * 0.26);
  } else if (shape >= ${PEDESTRIAN_SHAPE_OFFSET.toFixed(1)}) {
    vec2 p = vLocalPx;
    float head = length(p - vec2(0.0, r * 0.68)) - r * 0.41;
    vec2 body = vec2(p.x, (p.y + r * 0.36) * 1.10);
    d = min(head, markerDistance(body, r * 0.74, shape - ${PEDESTRIAN_SHAPE_OFFSET.toFixed(1)}));
  } else {
    d = markerDistance(vLocalPx, r, shape);
  }
  float outer = 1.0 - smoothstep(0.35, 0.95, d);
  float alpha = outer * vAlpha;
  if (alpha < 0.02) discard;
  vec3 tint = mix(vec3(1.0), clamp(daylightGain, vec3(0.75), vec3(1.05)), 0.25);
  vec3 fill = vColor * tint;
  vec3 darkRim = vec3(0.06, 0.08, 0.12);
  vec3 rgb;
  if (vShapeRing.y > 1.5) {
    // Lit as the bodies near it are on average: their sides and limbs fall darker than their enamel.
    rgb = vColor * daylightGain * 0.72;
  } else if (vShapeRing.y > 0.5) {
    vec3 ring = vec3(0.97, 0.96, 0.93);
    float coreMix = 1.0 - smoothstep(-0.65, -0.25, d);
    float ringMix = 1.0 - smoothstep(0.10, 0.45, d);
    rgb = mix(darkRim, mix(ring, fill, coreMix), ringMix);
  } else {
    float fillMix = 1.0 - smoothstep(-0.05, 0.35, d);
    rgb = mix(darkRim, fill, fillMix);
  }
  gl_FragColor = vec4(rgb, alpha);
}`;

const QUAD_CORNERS = new Float32Array([-1, -1, 1, -1, 1, 1, -1, 1]);
const QUAD_INDICES = new Uint16Array([0, 1, 2, 0, 2, 3]);
const INITIAL_CAPACITY = 64;

export class DotDraws {
  private geometry: InstancedBufferGeometry;
  private stream: InstancedInterleavedBuffer;
  private capacity: number;
  private readonly material: RawShaderMaterial;
  private readonly mesh: Mesh;

  constructor() {
    this.capacity = INITIAL_CAPACITY;
    this.stream = makeStream(this.capacity);
    this.geometry = makeGeometry(this.stream);
    this.geometry.instanceCount = 0;
    this.material = new RawShaderMaterial({
      vertexShader: dotVertexShader,
      fragmentShader: dotFragmentShader,
      uniforms: {
        viewportCss: { value: [1, 1] },
        daylightGain: { value: [1, 1, 1] },
      },
      side: DoubleSide,
      depthTest: true,
      depthWrite: false,
      depthFunc: LessEqualDepth,
      transparent: false,
      blending: CustomBlending,
      blendSrc: SrcAlphaFactor,
      blendDst: OneMinusSrcAlphaFactor,
      blendSrcAlpha: OneFactor,
      blendDstAlpha: OneMinusSrcAlphaFactor,
    });
    this.mesh = new Mesh(this.geometry, this.material);
    this.mesh.frustumCulled = false;
    this.mesh.matrixAutoUpdate = false;
  }

  /** Mesh with zero instances for off-thread shader compilation in `warm()` and uniform priming in `use()`. */
  warmMesh(): Mesh {
    this.geometry.instanceCount = 0;
    return this.mesh;
  }

  /** Uploads `dots` into the single instanced buffer and returns the mesh for rendering. */
  prepare(dots: DotDraw, view: AxisView, reach: number, lighting: SceneLighting, test?: Occlusion | null): Mesh | null {
    let count = dots.count;
    if (count <= 0) return null;
    if (count > this.capacity) {
      this.capacity = 2 ** Math.ceil(Math.log2(Math.max(INITIAL_CAPACITY, count)));
      this.geometry.dispose();
      this.stream = makeStream(this.capacity);
      this.geometry = makeGeometry(this.stream);
      this.mesh.geometry = this.geometry;
    }
    const data = this.stream.array, step = DOT_INSTANCE_FLOATS;
    if (test) {
      // The quad in dotVertexShader expands along world X and Y, offset
      // by -.04 in Z. Account for both the pixel padding and camera yaw.
      const p = view.perspective, scale = p?.focal ?? view.scale;
      const sx = Math.max(Math.abs(view.right[0]) * scale, .00005 * view.w);
      const sy = Math.max(Math.abs(view.down[1]) * scale, .00005 * view.h);
      const f = view.front, src = dots.data;
      count = 0;
      for (let i = 0; i < dots.count * step; i += step) {
        const x = src[i]!, y = src[i+1]!, z = src[i+2]!;
        const w = p ? (p.eye[0]!-x)*f[0] + (p.eye[1]!-y)*f[1] + (p.eye[2]!-z)*f[2] : 1;
        const pad = (Math.abs(w) + .01) * (src[i+3]! * .5 + 1.25);
        if (test.box(x,y,z-.04,pad/sx,pad/sy,0)) continue;
        for (let j = 0; j < step; j++) data[count*step+j] = src[i+j]!;
        count++;
      }
      if (!count) return null;
    } else data.set(dots.data.subarray(0, count * step), 0);
    const floats = count * step;
    this.stream.clearUpdateRanges();
    this.stream.addUpdateRange(0, floats);
    this.stream.needsUpdate = true;
    this.geometry.instanceCount = count;
    const viewport = this.material.uniforms["viewportCss"];
    if (viewport) viewport.value = [view.w, view.h];
    void reach;
    const gain = this.material.uniforms["daylightGain"];
    if (gain) gain.value = [...lighting.gain];
    return this.mesh;
  }

  dispose(): void {
    this.geometry.dispose();
    this.material.dispose();
  }
}

function makeStream(capacity: number): InstancedInterleavedBuffer {
  const stream = new InstancedInterleavedBuffer(new Float32Array(capacity * DOT_INSTANCE_FLOATS), DOT_INSTANCE_FLOATS, 1);
  stream.setUsage(DynamicDrawUsage);
  return stream;
}

function makeGeometry(stream: InstancedInterleavedBuffer): InstancedBufferGeometry {
  const geometry = new InstancedBufferGeometry();
  geometry.setAttribute("corner", new Float32BufferAttribute(QUAD_CORNERS, 2));
  geometry.setIndex(new Uint16BufferAttribute(QUAD_INDICES, 1));
  geometry.setAttribute("dotPosSize", new InterleavedBufferAttribute(stream, 4, 0));
  geometry.setAttribute("dotColorAlpha", new InterleavedBufferAttribute(stream, 4, 4));
  geometry.setAttribute("dotShapeRing", new InterleavedBufferAttribute(stream, 2, 8));
  return geometry;
}
