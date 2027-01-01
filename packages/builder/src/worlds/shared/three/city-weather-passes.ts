// The cloud layer's GPU passes, run before the scene draws: the evolving noise into a tileable texture (refreshed
// every few frames by level, blended between two moments in between), cloud shadows and wet ground into a texture
// the lit materials read, and the clouds themselves into a low-resolution buffer the composite stretches over the
// canvas. Nothing is allocated per frame: targets resize only when the canvas or level changes.
import {
  BufferAttribute, BufferGeometry, Camera, ClampToEdgeWrapping, CustomBlending, DataTexture, LinearFilter, MaxEquation, Mesh, NoBlending,
  OneFactor, OneMinusSrcAlphaFactor, RawShaderMaterial, RGFormat, RepeatWrapping, RGBAFormat, Scene, UnsignedByteType, Vector2,
  WebGLRenderTarget, type IUniform, type WebGLRenderer, type Wrapping,
} from "three";
import type { SkyFrame, WeatherTexels } from "../layout/index.ts";
import type { AxisView } from "./axis-camera.ts";
import type { CloudLevel } from "./city-weather-quality.ts";
import { cloudFragment, compositeFragment, noiseFragment, passVertex, shadowFragment } from "./city-weather-shaders.ts";

const noiseSize = 256;
const target = (size: number, wrap: Wrapping = ClampToEdgeWrapping): WebGLRenderTarget => new WebGLRenderTarget(size, size, {
  depthBuffer: false, generateMipmaps: false, minFilter: LinearFilter, magFilter: LinearFilter, wrapS: wrap, wrapT: wrap,
});
const mapTexture = (data: Uint8Array, size: number, rgba: boolean): DataTexture => {
  const texture = new DataTexture(data, size, size, rgba ? RGBAFormat : RGFormat, UnsignedByteType);
  Object.assign(texture, { magFilter: LinearFilter, minFilter: LinearFilter, wrapS: ClampToEdgeWrapping, wrapT: ClampToEdgeWrapping });
  return texture;
};
const vec = (n: number): number[] => new Array<number>(n).fill(0);

export class CloudPasses {
  readonly shadow = target(128);
  // One triangle covering the canvas: every pass and the composite draw it.
  readonly triangle = new BufferGeometry();
  readonly composite: RawShaderMaterial;
  // The same clouds drawn as a glow that only lightens the scene (SkyFrame.glow), after the composite.
  readonly glow: RawShaderMaterial;
  // The share of the clouds each of the two draws carries this frame.
  overShare = 1;
  glowShare = 0;
  // Frames that refreshed the noise and drew the clouds, for tests and cost reports.
  readonly counts = { noise: 0, clouds: 0, shadows: 0 };
  private readonly noise = target(noiseSize, RepeatWrapping);
  private clouds: WebGLRenderTarget | null = null;
  private airTexture: DataTexture | null = null;
  private wetTexture: DataTexture | null = null;
  private texels: WeatherTexels | null = null;
  private mapRevision = -1;
  private readonly scene = new Scene();
  private readonly camera = new Camera();
  private readonly quad: Mesh;
  private readonly size = new Vector2();
  private readonly column: Record<string, IUniform> = {
    cloudNoise: { value: this.noise.texture }, cloudAir: { value: null }, cloudGround: { value: null }, cloudTile: { value: vec(4) },
    cloudDomain: { value: vec(4) }, cloudLayer: { value: vec(4) },
  };
  private readonly noiseUniforms = { noiseShape: { value: vec(4) }, noiseTime: { value: vec(2) } };
  private readonly view = {
    viewRight: { value: vec(3) }, viewDown: { value: vec(3) }, viewFront: { value: vec(3) }, viewPlace: { value: vec(4) },
    viewSize: { value: vec(2) }, skyLit: { value: vec(3) }, skyShade: { value: vec(3) }, sunSlope: { value: vec(3) },
    cloudLook: { value: vec(4) },
  };
  private readonly cast = { shadowRect: { value: vec(4) }, shadowLift: { value: vec(3) } };
  // Every pass's material, for compiling their programs ahead of the first sky.
  readonly materials: readonly RawShaderMaterial[];
  private readonly noiseMaterial: RawShaderMaterial;
  private readonly cloudMaterial: RawShaderMaterial;
  private readonly shadowMaterial: RawShaderMaterial;
  // The noise's two cached moments, the evolution time last seen and its rate per frame.
  private from = NaN;
  private to = NaN;
  private seen = NaN;
  private rate = 0;
  private frames = 0;
  private cells = 0;
  private octaves = 0;
  // True once the card lost what was drawn: a paused city moves nothing that would draw it again.
  private blank = false;
  private readonly lost = (): void => { this.blank = true; };
  private readonly canvas: EventTarget | undefined;
  // What the shadows were last cast from: the tile, layer, map revision and sun slope.
  private readonly castFrom = new Float64Array(11).fill(NaN);

  constructor(canvas?: EventTarget) {
    (this.canvas = canvas)?.addEventListener("webglcontextrestored", this.lost);
    // Three counts vertices by the position attribute: the triangle's are clip-space corners.
    this.triangle.setAttribute("position", new BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
    const pass = (fragmentShader: string, uniforms: Record<string, IUniform>): RawShaderMaterial => new RawShaderMaterial({
      vertexShader: passVertex, fragmentShader, uniforms, blending: NoBlending, depthTest: false, depthWrite: false,
    });
    this.noiseMaterial = pass(noiseFragment, this.noiseUniforms);
    this.cloudMaterial = pass(cloudFragment, { ...this.column, ...this.view });
    this.shadowMaterial = pass(shadowFragment, { ...this.column, ...this.cast });
    const stretch = { clouds: { value: null }, texel: { value: [0, 0] } };
    this.composite = new RawShaderMaterial({
      vertexShader: passVertex, fragmentShader: compositeFragment, uniforms: { ...stretch, share: { value: [1, 1, 1, 1] } },
      blending: CustomBlending, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor, blendSrcAlpha: OneFactor,
      blendDstAlpha: OneMinusSrcAlphaFactor, depthTest: false, depthWrite: false, transparent: false,
    });
    this.glow = new RawShaderMaterial({
      vertexShader: passVertex, fragmentShader: compositeFragment, uniforms: { ...stretch, share: { value: [0, 0, 0, 0] } },
      blending: CustomBlending, blendEquation: MaxEquation, blendEquationAlpha: MaxEquation, depthTest: false, depthWrite: false,
      transparent: false,
    });
    this.materials = [this.noiseMaterial, this.cloudMaterial, this.shadowMaterial, this.composite, this.glow];
    this.quad = new Mesh(this.triangle, this.noiseMaterial);
    this.quad.frustumCulled = false;
    this.scene.add(this.quad);
    Object.assign(this.shadow.texture, { wrapS: ClampToEdgeWrapping, wrapT: ClampToEdgeWrapping });
  }

  // Brings the noise, shadows and (with `fade` above zero) the clouds up to date for this frame. False when there
  // are no clouds to composite.
  update(renderer: WebGLRenderer, sky: SkyFrame, view: AxisView, level: CloudLevel, fade: number, share = 1): boolean {
    const previous = renderer.getRenderTarget();
    this.upload(sky.map);
    const refreshed = this.refreshNoise(renderer, sky, level);
    const blend = this.to > this.from ? Math.min(1, Math.max(0, (sky.evolve - this.from) / (this.to - this.from))) : 0;
    const c = this.column, tile = c["cloudTile"]?.value as number[], domain = c["cloudDomain"]?.value as number[];
    const layer = c["cloudLayer"]?.value as number[];
    tile[0] = sky.drift[0] ?? 0; tile[1] = sky.drift[1] ?? 0; tile[2] = 1 / sky.tile; tile[3] = blend;
    const d = sky.domain;
    domain[0] = d[0] ?? 0; domain[1] = d[1] ?? 0; domain[2] = 1 / (d[2] || 1); domain[3] = 1 / (d[3] || 1);
    layer[0] = sky.cloudBase; layer[1] = sky.cloudDepth; layer[2] = level.detail ? 1 : 0;
    // The shadows are cast again when the clouds moved, morphed, the sun moved or the map changed.
    let moved = refreshed;
    for (let i = 0; i < 11; i++) {
      const value = i < 4 ? tile[i] ?? 0 : i < 8 ? layer[i - 4] ?? 0 : i === 8 ? this.mapRevision : sky.shadowSlope[i - 9] ?? 0;
      if (this.castFrom[i] !== value) { moved = true; this.castFrom[i] = value; }
    }
    if (moved) {
      const rect = this.cast.shadowRect.value, lift = this.cast.shadowLift.value;
      for (let i = 0; i < 4; i++) rect[i] = sky.shadowFrame[i] ?? 0;
      lift[0] = sky.shadowSlope[0] ?? 0; lift[1] = sky.shadowSlope[1] ?? 0; lift[2] = sky.ground;
      this.draw(renderer, this.shadowMaterial, this.shadow);
      this.counts.shadows++;
    }
    let drawn = false;
    if (fade > 0) {
      this.lookFrom(sky, view, level, fade);
      renderer.getDrawingBufferSize(this.size);
      const w = Math.max(1, Math.round(this.size.x * share * level.buffer)), h = Math.max(1, Math.round(this.size.y * share * level.buffer));
      if (!this.clouds) {
        this.clouds = new WebGLRenderTarget(w, h, { depthBuffer: false, generateMipmaps: false, minFilter: LinearFilter, magFilter: LinearFilter });
        (this.composite.uniforms["clouds"] as IUniform).value = this.clouds.texture;
      } else if (this.clouds.width !== w || this.clouds.height !== h) this.clouds.setSize(w, h);
      const texel = (this.composite.uniforms["texel"] as IUniform<number[]>).value;
      texel[0] = 1 / w; texel[1] = 1 / h;
      this.overShare = 1 - sky.glow; this.glowShare = sky.glow;
      (this.composite.uniforms["share"] as IUniform<number[]>).value.fill(this.overShare);
      const glow = (this.glow.uniforms["share"] as IUniform<number[]>).value;
      glow[0] = glow[1] = glow[2] = this.glowShare; glow[3] = 0;
      this.draw(renderer, this.cloudMaterial, this.clouds);
      this.counts.clouds++;
      drawn = true;
    }
    renderer.setRenderTarget(previous);
    return drawn;
  }

  dispose(): void {
    this.canvas?.removeEventListener("webglcontextrestored", this.lost);
    this.noise.dispose();
    this.shadow.dispose();
    this.clouds?.dispose();
    this.airTexture?.dispose();
    this.wetTexture?.dispose();
    this.triangle.dispose();
    for (const material of this.materials) material.dispose();
    this.clouds = this.airTexture = this.wetTexture = this.texels = null;
  }

  private upload(map: WeatherTexels): void {
    if (this.texels !== map) {
      this.airTexture?.dispose();
      this.wetTexture?.dispose();
      this.airTexture = mapTexture(map.air, map.size, true);
      this.wetTexture = mapTexture(map.wet, map.size, false);
      (this.column["cloudAir"] as IUniform).value = this.airTexture;
      (this.column["cloudGround"] as IUniform).value = this.wetTexture;
      this.texels = map;
      this.mapRevision = -1;
    }
    if (this.mapRevision !== map.revision && this.airTexture && this.wetTexture) {
      this.airTexture.needsUpdate = this.wetTexture.needsUpdate = true;
      this.mapRevision = map.revision;
    }
  }

  // Keeps two moments of the evolving noise, `from` now and `to` where the evolution should be when the next
  // refresh is due; frames between blend them, so the clouds morph smoothly at any refresh rate.
  private refreshNoise(renderer: WebGLRenderer, sky: SkyFrame, level: CloudLevel): boolean {
    const tau = sky.evolve, step = tau - this.seen;
    if (step > 0 && step < 1) this.rate = this.rate ? this.rate * .8 + step * .2 : step;
    this.seen = tau;
    this.frames++;
    const shape = sky.tileCells !== this.cells || level.octaves !== this.octaves;
    const due = shape || !(tau >= this.from && tau <= this.to) || (this.frames >= level.refresh && tau !== this.from);
    if (!due && !this.blank) return false;
    this.blank = false;
    if (!due) return this.drawNoise(renderer); // The same two moments, so the clouds stand where they stood.
    this.cells = sky.tileCells;
    this.octaves = level.octaves;
    this.frames = 0;
    this.from = tau;
    this.to = tau + Math.max(1e-4, Math.min(.5, this.rate * level.refresh));
    const s = this.noiseUniforms.noiseShape.value, t = this.noiseUniforms.noiseTime.value;
    s[0] = sky.tileCells; s[1] = Math.max(2, Math.round(sky.tileCells / 3)); s[2] = level.octaves;
    t[0] = this.from; t[1] = this.to;
    return this.drawNoise(renderer);
  }

  private drawNoise(renderer: WebGLRenderer): true {
    this.draw(renderer, this.noiseMaterial, this.noise);
    this.counts.noise++;
    return true;
  }

  private lookFrom(sky: SkyFrame, view: AxisView, level: CloudLevel, fade: number): void {
    const v = this.view, copy = (to: number[], from: ArrayLike<number>, n: number): void => {
      for (let i = 0; i < n; i++) to[i] = from[i] ?? 0;
    };
    copy(v.viewRight.value, view.right, 3); copy(v.viewDown.value, view.down, 3); copy(v.viewFront.value, view.front, 3);
    const place = v.viewPlace.value;
    place[0] = view.ox; place[1] = view.oy; place[2] = 1 / view.scale; place[3] = sky.ground;
    v.viewSize.value[0] = view.w; v.viewSize.value[1] = view.h;
    copy(v.skyLit.value, sky.lit, 3); copy(v.skyShade.value, sky.shade, 3);
    v.sunSlope.value[0] = sky.shadowSlope[0] ?? 0; v.sunSlope.value[1] = sky.shadowSlope[1] ?? 0;
    const look = v.cloudLook.value;
    look[0] = fade; look[1] = level.steps; look[2] = 1.6; look[3] = level.sunlight ? 1 : 0;
  }

  private draw(renderer: WebGLRenderer, material: RawShaderMaterial, to: WebGLRenderTarget): void {
    this.quad.material = material;
    renderer.setRenderTarget(to);
    renderer.render(this.scene, this.camera);
  }
}
