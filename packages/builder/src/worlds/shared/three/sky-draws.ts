// The sky in the scene renderer: soft cloud puffs drawn last as one instanced draw, back to front, through no depth
// (nothing in a city stands above a cloud), and the uniforms every lit surface reads for cloud shadows, haze and wet
// ground (skyVertexChunk, skyFragmentChunk). Without a sky the uniforms leave every colour as it was.
import {
  BufferAttribute, ClampToEdgeWrapping, CustomBlending, DataTexture, InstancedBufferGeometry, InstancedInterleavedBuffer,
  InterleavedBufferAttribute, LinearFilter, OneFactor, OneMinusSrcAlphaFactor, RawShaderMaterial, RedFormat, UnsignedByteType,
  type BufferGeometry, type Material,
} from "three";
import { puffFloats, skyFade, sunDirection, type SkyFrame } from "../layout/city-weather-sky.ts";
import type { AxisView } from "./axis-camera.ts";

const vertexShader = `precision highp float;
attribute vec2 corner;
attribute vec4 puff;
attribute vec4 look;
attribute float billow;
uniform mat4 projectionMatrix;
uniform mat4 modelMatrix;
uniform float skyFade;
varying vec2 local;
varying vec4 tint;
void main(){
  vec4 c=projectionMatrix*modelMatrix*vec4(puff.xyz,1.);
  vec2 unit=vec2(length(vec3(projectionMatrix[0][0],projectionMatrix[1][0],projectionMatrix[2][0])),
    length(vec3(projectionMatrix[0][1],projectionMatrix[1][1],projectionMatrix[2][1])));
  c.xy+=corner*vec2(1.,look.w)*puff.w*unit;
  c.z=0.;
  local=corner;
  tint=vec4(look.x*skyFade,look.y,look.z,billow);
  gl_Position=c;
}`;

// A puff is a lit ball with billowed edges; cumulus bases are cut flat and take the shaded colour.
const fragmentShader = `precision mediump float;
uniform vec3 skyTop;
uniform vec3 skyBase;
uniform vec3 skySun;
varying vec2 local;
varying vec4 tint;
void main(){
  vec2 q=local;
  float r2=dot(q,q);
  if(r2>=1.)discard;
  float s=tint.w*6.2832;
  float billows=.15*sin(q.x*4.7+s)*sin(q.y*5.3+s*1.7)+.07*sin(q.x*9.1-s*2.3+q.y*7.7);
  float body=clamp((1.-r2)*1.3+billows-.08,0.,1.);
  float cut=tint.z<-1.5?1.:smoothstep(tint.z-.2,tint.z+.12,q.y);
  float a=tint.x*body*body*(3.-2.*body)*cut;
  if(a<.003)discard;
  vec3 n=vec3(q,sqrt(1.-r2));
  float lit=clamp(.12+.5*tint.y+.38*max(0.,dot(n,skySun))+.16*q.y,0.,1.);
  gl_FragColor=vec4(mix(skyBase,skyTop,lit)*a,a);
}`;

export type Emit = (geometry: BufferGeometry, material: Material, lines: boolean) => void;
const stride = puffFloats;

export class SkyDraws {
  private readonly empty = new DataTexture(new Uint8Array(1), 1, 1, RedFormat, UnsignedByteType);
  // Shared with the scene materials by reference.
  readonly uniforms = {
    skyShadow: { value: this.empty },
    skyShadowFrame: { value: [0, 0, 0, 0] },
    skyShadowSlope: { value: [0, 0, 0] },
    skyHazeAxis: { value: [0, 0, 0, 0] },
    skyHaze: { value: [0, 0, 0, 0] },
    skyShade: { value: [0, 0] },
  };
  private readonly fade = { value: 0 };
  private readonly top = { value: [1, 1, 1] };
  private readonly base = { value: [.6, .6, .6] };
  private readonly sun = { value: [0, 1, 0] };
  private material: RawShaderMaterial | null = null;
  private geometry: InstancedBufferGeometry | null = null;
  private buffer: InstancedInterleavedBuffer | null = null;
  private keys = new Float64Array(0);
  private slots = 1;
  private readonly lastFront = [NaN, NaN, NaN];
  private texture: DataTexture | null = null;
  private frame: SkyFrame | null = null;
  private sorted = -1;
  private readonly front = [0, 0, 0];
  private shadowRevision = -1;

  // Sets the uniforms for this frame's sky and view.
  prepare(sky: SkyFrame | null | undefined, view: AxisView): void {
    const u = this.uniforms;
    this.frame = sky ?? null;
    if (!sky) {
      u.skyShade.value[0] = u.skyShade.value[1] = 0;
      u.skyHaze.value[3] = 0;
      u.skyHazeAxis.value.fill(0);
      this.fade.value = 0;
      return;
    }
    const across = view.w / view.scale;
    this.fade.value = skyFade(sky, across);
    this.top.value[0] = sky.top[0] ?? 1; this.top.value[1] = sky.top[1] ?? 1; this.top.value[2] = sky.top[2] ?? 1;
    this.base.value[0] = sky.base[0] ?? 1; this.base.value[1] = sky.base[1] ?? 1; this.base.value[2] = sky.base[2] ?? 1;
    const [lx, ly, lz] = sunDirection, d = (a: readonly number[]): number => lx * (a[0] ?? 0) + ly * (a[1] ?? 0) + lz * (a[2] ?? 0);
    const sx = d(view.right), sy = -d(view.down), sz = d(view.front), length = Math.hypot(sx, sy, sz) || 1;
    this.sun.value[0] = sx / length; this.sun.value[1] = sy / length; this.sun.value[2] = sz / length;
    // Shadows: the coverage texture, its place on the ground and the sun's slant.
    if (sky.shadowStrength > 0) {
      if (this.texture?.image.data !== sky.shadow) {
        this.texture?.dispose();
        this.texture = new DataTexture(sky.shadow, sky.shadowSize, sky.shadowSize, RedFormat, UnsignedByteType);
        Object.assign(this.texture, { magFilter: LinearFilter, minFilter: LinearFilter, wrapS: ClampToEdgeWrapping, wrapT: ClampToEdgeWrapping });
        u.skyShadow.value = this.texture;
        this.shadowRevision = -1;
      }
      if (this.shadowRevision !== sky.revision) {
        this.texture.needsUpdate = true;
        this.shadowRevision = sky.revision;
      }
      const r = sky.shadowFrame;
      u.skyShadowFrame.value[0] = r[0] ?? 0; u.skyShadowFrame.value[1] = r[1] ?? 0;
      u.skyShadowFrame.value[2] = 1 / (r[2] || 1); u.skyShadowFrame.value[3] = 1 / (r[3] || 1);
      u.skyShadowSlope.value[0] = sky.shadowSlope[0] ?? 0; u.skyShadowSlope.value[1] = sky.shadowSlope[1] ?? 0;
    }
    u.skyShadowSlope.value[2] = sky.ground;
    u.skyShade.value[0] = sky.shadowStrength;
    u.skyShade.value[1] = sky.wet;
    // Haze: optical depth grows with distance behind the ground at the view's centre, seen from a camera as far off as
    // the view is wide.
    const f = view.front, density = sky.hazeDensity, c = view.right[0], sn = -view.right[2], ct = -view.down[1], st = f[1];
    const cu = (view.w / 2 - view.ox) / view.scale;
    const cv = Math.abs(st) > 1e-6 ? ((view.h / 2 - view.oy) / view.scale + sky.ground * ct) / st : 0;
    const centre = f[0] * (cu * c + cv * sn) + f[1] * sky.ground + f[2] * (cv * c - cu * sn);
    u.skyHazeAxis.value[0] = -f[0] * density; u.skyHazeAxis.value[1] = -f[1] * density; u.skyHazeAxis.value[2] = -f[2] * density;
    u.skyHazeAxis.value[3] = (centre + across * .8) * density;
    this.front[0] = f[0]; this.front[1] = f[1]; this.front[2] = f[2];
    for (let i = 0; i < 4; i++) u.skyHaze.value[i] = sky.haze[i] ?? 0;
  }

  // The clouds, after everything else.
  emit(emit: Emit): void {
    const sky = this.frame;
    if (!sky?.count || this.fade.value <= 0) return;
    const capacity = sky.puffs.length / stride;
    if (!this.buffer || this.buffer.array.length < capacity * stride) this.build(capacity);
    const { buffer, geometry, material } = this;
    if (!buffer || !geometry || !material) return;
    this.order(sky, buffer);
    geometry.instanceCount = sky.count;
    emit(geometry, material, false);
  }

  dispose(): void {
    this.geometry?.dispose();
    this.material?.dispose();
    this.texture?.dispose();
    this.empty.dispose();
    this.uniforms.skyShadow.value = this.empty;
    this.geometry = this.material = this.buffer = this.texture = this.frame = null;
  }

  // Back to front along the view, written into the instance buffer when the clouds or the view turned. A key holds a
  // puff's depth above its index, so one numeric sort orders them.
  private order(sky: SkyFrame, buffer: InstancedInterleavedBuffer): void {
    const f = this.front, last = this.lastFront;
    if (this.sorted === sky.revision && f[0] === last[0] && f[1] === last[1] && f[2] === last[2]) return;
    this.sorted = sky.revision;
    last[0] = f[0] ?? 0; last[1] = f[1] ?? 0; last[2] = f[2] ?? 0;
    const keys = this.keys, p = sky.puffs, out = buffer.array, n = sky.count, slots = this.slots;
    for (let i = 0; i < keys.length; i++) {
      const k = i * stride;
      keys[i] = i < n ? Math.floor(((f[0] ?? 0) * (p[k] ?? 0) + (f[1] ?? 0) * (p[k + 1] ?? 0) + (f[2] ?? 0) * (p[k + 2] ?? 0)) * 64) * slots + i
        : Infinity;
    }
    keys.sort();
    for (let r = 0; r < n; r++) {
      const key = keys[r] ?? 0, from = (key - Math.floor(key / slots) * slots) * stride;
      for (let j = 0; j < stride; j++) out[r * stride + j] = p[from + j] ?? 0;
    }
    buffer.clearUpdateRanges();
    buffer.addUpdateRange(0, n * stride);
    buffer.needsUpdate = true;
  }

  private build(capacity: number): void {
    this.geometry?.dispose();
    const geometry = new InstancedBufferGeometry();
    geometry.setAttribute("corner", new BufferAttribute(new Float32Array([-1, -1, 1, -1, 1, 1, -1, 1]), 2));
    geometry.setIndex(new BufferAttribute(new Uint16Array([0, 1, 2, 0, 2, 3]), 1));
    const buffer = new InstancedInterleavedBuffer(new Float32Array(capacity * stride), stride, 1);
    geometry.setAttribute("puff", new InterleavedBufferAttribute(buffer, 4, 0));
    geometry.setAttribute("look", new InterleavedBufferAttribute(buffer, 4, 4));
    geometry.setAttribute("billow", new InterleavedBufferAttribute(buffer, 1, 8));
    this.geometry = geometry;
    this.buffer = buffer;
    this.keys = new Float64Array(capacity);
    this.slots = 2 ** Math.ceil(Math.log2(capacity + 1));
    this.sorted = -1;
    this.material ??= new RawShaderMaterial({
      vertexShader, fragmentShader,
      uniforms: { skyFade: this.fade, skyTop: this.top, skyBase: this.base, skySun: this.sun },
      blending: CustomBlending, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor, blendSrcAlpha: OneFactor,
      blendDstAlpha: OneMinusSrcAlphaFactor, depthTest: false, depthWrite: false, transparent: false,
    });
  }
}
