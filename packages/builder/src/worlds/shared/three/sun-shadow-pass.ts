// View-fitted orthographic directional shadow map for Noopolis cities: renders buildings (flats, roofs, landmarks,
// facades) and close-up moving bodies (robots, vehicles) into a WebGL 2 DepthTexture once per view/sun change,
// sized by display quality tier (high: 2048 4-tap PCF + close bodies; medium: 1024 buildings; low: disabled).
import {
  BasicDepthPacking, Camera, ClampToEdgeWrapping, DataTexture, DepthTexture, DoubleSide, GLSL3, LessEqualDepth, Matrix4, Mesh,
  MeshDepthMaterial, NearestFilter, NoBlending, RawShaderMaterial, RedFormat, RGBAFormat, Scene, UnsignedByteType, UnsignedIntType,
  WebGLRenderTarget, type BufferGeometry, type IUniform, type Material, type Object3D, type Texture, type WebGLRenderer,
} from "three";
import { chosenLook, cinematicLighting, renderLook, type ShadowQuality } from "../../core/index.ts";
import {
  screenToPlane, type AxisView, type Vec3,
} from "../layout/index.ts";
import type { MoonLight, SunLight } from "../layout/index.ts";
import { automaticPhone, qualityProfile } from "./quality.ts";
import { trafficWorldPointShader } from "./shader-chunks.ts";

import { shadowRegion } from "./map-tiles-view.ts";
import type { Bounds3 } from "./occlusion.ts";

export interface ShadowCaster {
  bounds?: Bounds3 | undefined;
  geometry: BufferGeometry;
  instanced: boolean;
  // An instanced caster that stays where it is (a tree): the frame's caster key tells when it changes.
  still?: boolean;
  material?: Material;
}

const staticShadowVertex = `precision highp float;
in vec3 position;
uniform mat4 sunLightMatrix;
uniform mat4 modelMatrix;
void main(){
  gl_Position=sunLightMatrix*modelMatrix*vec4(position,1.0);
}`;

const instancedShadowVertex = `precision highp float;
in vec3 position;
in vec4 itemAtScale;
in vec3 itemTurnStep;
in vec3 itemDeformation;
in vec2 itemGait;
in vec4 itemIdle;
in float itemRoom;
uniform mat4 sunLightMatrix;
${trafficWorldPointShader}
void main(){
  gl_Position=sunLightMatrix*vec4(worldPoint(position),1.0);
}`;

const shadowFragment = `precision lowp float;
out vec4 fragColor;
void main(){
  fragColor=vec4(0.0);
}`;

const TRAFFIC_SHADOW_MAX_ACROSS = 320;
const SHADOW_MARGIN = 1.06;
// A phone draws the shadows of what stands still again when the camera leaves the map's margin. Trees and tiles that come
// into view on a turn wait this long, milliseconds: drawn anew in each frame, the shadows would cost a third of its draws.
const SHADOW_HOLD = 250;

function shadowSize(tier: ShadowQuality, cinematic = false, maxTex = 2048): number {
  if (tier === "full") return cinematic && maxTex >= 4096 ? 4096 : 2048;
  return tier === "medium" ? 1024 : 0;
}

export function makeDepthMaterial(vertexShader: string, uniforms: Record<string, IUniform>): RawShaderMaterial {
  return new RawShaderMaterial({
    vertexShader,
    fragmentShader: shadowFragment,
    glslVersion: GLSL3,
    uniforms,
    side: DoubleSide,
    colorWrite: false,
    depthWrite: true,
    depthTest: true,
    depthFunc: LessEqualDepth,
    blending: NoBlending,
    transparent: false,
    polygonOffset: true,
    polygonOffsetFactor: 1.5,
    polygonOffsetUnits: 2.0,
  });
}

function freshMesh(): Mesh {
  const mesh = new Mesh();
  mesh.frustumCulled = false;
  mesh.matrixAutoUpdate = false;
  return mesh;
}

export class SunShadowPass {
  private readonly empty = new DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1, RGBAFormat, UnsignedByteType);
  private readonly lightMatrix = new Matrix4();
  private readonly candidate = new Matrix4();
  // Shared with all lit scene materials by reference.
  readonly uniforms = {
    treeClock: { value: 0 },
    sunShadowMap: { value: this.empty as Texture },
    sunLightMatrix: { value: this.lightMatrix },
    // x: mode (-1 legacy, 0 sun no shadow map, 1 sun + shadow map), y: 1/size, z: pcf (0/1), w: depthBias
    sunShadowParams: { value: [-1, 0, 0, 0] },
    sunDir: { value: [0, 1, 0] },
    sunColor: { value: [0, 0, 0] },
    sunAmbient: { value: [1, 1, 1] },
    // x: shadowStrength, y: golden, z: blueHour, w: exposure
    sunGrade: { value: [0, 0, 0, 1] },
    sunSkyTint: { value: [0.25, 0.32, 0.45] },
    // x: cinematic active (0/1), y: hemisphere strength, z: highlight shoulder knee, w: reserved
    sunCinematic: { value: [0, 0, 0.74, 0] },
    // xyz: the sky's own colour against the evening shade, for sunlit surfaces, w: how far the evening shade has set in
    sunEvening: { value: [1, 1, 1, 0] }, moonDir: { value: [0, 1, 0] },
    moonColor: { value: [0, 0, 0] },
    moonShadowStrength: { value: 0 },
  };
  private readonly renderer: WebGLRenderer;
  private readonly scene = new Scene();
  private readonly extraScene = new Scene();
  private readonly camera = new Camera();
  private readonly staticMaterial: RawShaderMaterial;
  private readonly instancedMaterial: RawShaderMaterial;
  private readonly extraDepthMaterial = new MeshDepthMaterial({ depthPacking: BasicDepthPacking, side: DoubleSide });
  private readonly pool: Mesh[] = [];
  private poolActive = 0;
  private target: WebGLRenderTarget | null = null;
  private depthTexture: DepthTexture | null = null;
  private mapSize = 0;
  private lastKey = "";
  private covered: { key: string; baseKey: string; lx: number; ly: number; lz: number; minR: number; maxR: number; minU: number; maxU: number; nearL: number; farL: number; span: number } | null = null;
  private hasRendered = false; private renderedAt = -Infinity;
  private deferred = false;

  // `bodies`: the posed bodies' bone matrices (body-draws.ts), so a posed person casts its pose.
  constructor(renderer: WebGLRenderer, bodies?: { bodyPoses: { value: Texture } }) {
    this.renderer = renderer;
    this.empty.minFilter = NearestFilter;
    this.empty.magFilter = NearestFilter;
    this.staticMaterial = makeDepthMaterial(staticShadowVertex, { sunLightMatrix: this.uniforms.sunLightMatrix });
    this.instancedMaterial = makeDepthMaterial(instancedShadowVertex, { sunLightMatrix: this.uniforms.sunLightMatrix, treeClock: this.uniforms.treeClock, ...bodies });
    this.extraScene.overrideMaterial = this.extraDepthMaterial;
  }

  /** Depth caster materials so `warm()` can compile them asynchronously during mount. */
  materials(): readonly Material[] {
    return [this.staticMaterial, this.instancedMaterial];
  }

  /** Pre-allocates the shadow FBO and depth texture during mount so the first lit frame never stalls. */
  prepare(): void {
    const maxTex = this.renderer.capabilities?.maxTextureSize ?? 2048;
    const size = shadowSize(qualityProfile().shadows, cinematicLighting(), maxTex);
    if (!size) return;
    this.ensureTarget(size);
    const prevTarget = this.renderer.getRenderTarget();
    this.renderer.setRenderTarget(this.target);
    this.renderer.clearDepth();
    this.renderer.setRenderTarget(prevTarget);
  }

  /** Whether close-up moving bodies (robots, vehicles) should be collected as shadow casters for this view. */
  wantsTrafficCasters(view: AxisView, sun: SunLight | undefined, fastShadow = false): boolean {
    if (!sun || sun.shadowStrength <= 0.01) return false;
    const tier = qualityProfile().shadows;
    const maxAcross = fastShadow ? 180 : TRAFFIC_SHADOW_MAX_ACROSS;
    return tier === "full" && view.w / Math.max(view.scale, 0.01) <= maxAcross;
  }

  /** Whether a shadow refresh was deferred off a heavy tile-upload frame and needs one more animation frame. */
  pending(): boolean {
    return this.deferred;
  }

  /** Updates sun uniforms and renders the view-fitted depth shadow map when shadows are active. */
  render(
    sun: SunLight | undefined,
    view: AxisView,
    reach: number,
    casters: readonly ShadowCaster[],
    casterSig: string,
    defer = false,
    fastShadow = false,
    moon?: MoonLight | undefined,
    extraObjects?: readonly Object3D[],
  ): void {
    const u = this.uniforms;
    const cinematic = cinematicLighting() && !fastShadow;
    u.sunCinematic.value[0] = cinematic ? 1 : 0;
    u.sunCinematic.value[1] = cinematic ? 1 : (sun?.buildingLight ?? 0);
    u.sunCinematic.value[2] = 0.74;
    u.sunCinematic.value[3] = sun?.detailedShade ?? 0;
    this.deferred = false;
    this.applyMoon(moon);
    if (!sun) {
      u.sunShadowParams.value[0] = -1;
      u.sunShadowMap.value = this.empty;
      return;
    }
    copy3(u.sunDir.value, sun.direction);
    copy3(u.sunColor.value, sun.color);
    copy3(u.sunAmbient.value, sun.ambient); u.sunEvening.value = [...(sun.eveningSky ?? [1, 1, 1]), sun.evening ?? 0];
    u.sunGrade.value[0] = sun.shadowStrength;
    u.sunGrade.value[1] = sun.golden;
    u.sunGrade.value[2] = sun.blueHour;
    u.sunGrade.value[3] = sun.exposure;
    copy3(u.sunSkyTint.value, sun.skyTint);

    const tier = qualityProfile().shadows, maxTex = this.renderer.capabilities?.maxTextureSize ?? 2048;
    const rawSize = shadowSize(tier, cinematic, maxTex), size = fastShadow ? Math.min(rawSize, 1024) : rawSize;
    const people = extraObjects?.length ? extraObjects : null;
    if (!size || sun.shadowStrength <= 0.01 || (!casters.length && !people)) {
      u.sunShadowParams.value[0] = 0; u.sunShadowMap.value = this.empty; return;
    }
    if (defer) {
      u.sunShadowParams.value[0] = this.hasRendered ? 1 : 0;
      u.sunShadowMap.value = this.hasRendered ? this.depthTexture! : this.empty;
      this.deferred = true; return;
    }
    this.ensureTarget(size);
    const fit = this.fitLightMatrix(view, reach, sun.shadowDirection, size, cinematic);
    u.sunShadowParams.value[0] = 1;
    u.sunShadowParams.value[1] = 1 / size;
    u.sunShadowParams.value[2] = !fastShadow && (tier === "full" || (tier === "medium" && !chosenLook() && renderLook() === "detailed")) ? 1 : 0;
    u.sunShadowMap.value = this.depthTexture!;

    const phone = automaticPhone(), hasInstanced = casters.some((c) => c.instanced && !c.still) || (!!people && !phone);
    const baseKey = `${size}|${casterSig}`, fullKey = `${size}|${fit.key}|${casterSig}`, staticKey = `${baseKey}|${fit.sunKey}`;
    const c = this.covered;
    const nearSun = c && !chosenLook() && (phone || fit.span > 400) && fit.lx * c.lx + fit.ly * c.ly + fit.lz * c.lz >= 0.99999;
    const inside = c && this.hasRendered && fit.minR >= c.minR && fit.maxR <= c.maxR && fit.minU >= c.minU && fit.maxU <= c.maxU
      && fit.reqNearL <= c.nearL && fit.minL >= c.farL && fit.span >= c.span * 0.85;
    if (!hasInstanced && (fullKey === this.lastKey || inside && (c.key === staticKey || nearSun && c.baseKey === baseKey))) return;
    if (phone && !hasInstanced && inside && nearSun && performance.now() - this.renderedAt < SHADOW_HOLD) { this.deferred = true; return; }
    this.renderedAt = performance.now();
    // The projected depth and bias must belong to the texture we actually rendered.
    this.lightMatrix.copy(this.candidate);
    u.sunShadowParams.value[3] = fit.bias;
    this.lastKey = hasInstanced ? "" : fullKey;
    this.covered = hasInstanced ? null : {
      key: staticKey, baseKey, lx: fit.lx, ly: fit.ly, lz: fit.lz,
      minR: fit.boxMinR, maxR: fit.boxMaxR, minU: fit.boxMinU, maxU: fit.boxMaxU,
      nearL: fit.nearL, farL: fit.farL, span: fit.span,
    };

    for (let i = 0; i < casters.length; i++) {
      const c = casters[i]!;
      let mesh = this.pool[i];
      if (!mesh) {
        mesh = freshMesh();
        this.pool[i] = mesh;
        this.scene.add(mesh);
      }
      mesh.geometry = c.geometry;
      mesh.material = c.material ?? (c.instanced ? this.instancedMaterial : this.staticMaterial);
      mesh.visible = !c.bounds || reachesShadowMap(c.bounds, this.lightMatrix);
    }
    for (let i = casters.length; i < this.poolActive; i++) {
      const mesh = this.pool[i];
      if (mesh) mesh.visible = false;
    }
    this.poolActive = casters.length;

    const prevTarget = this.renderer.getRenderTarget();
    this.renderer.setRenderTarget(this.target);
    this.renderer.clearDepth();
    this.renderer.render(this.scene, this.camera);
    if (people) {
      this.camera.projectionMatrix.copy(this.lightMatrix);
      this.camera.matrixWorldInverse.identity();
      for (const obj of people) this.extraScene.add(obj);
      const prevAutoClear = this.renderer.autoClear;
      this.renderer.autoClear = false;
      try { this.renderer.render(this.extraScene, this.camera); }
      finally { this.renderer.autoClear = prevAutoClear; this.extraScene.clear(); }
    }
    this.renderer.setRenderTarget(prevTarget);
    this.hasRendered = true;
  }

  private applyMoon(moon: MoonLight | undefined): void {
    const u = this.uniforms;
    if (!moon?.visible) {
      u.moonColor.value[0] = u.moonColor.value[1] = u.moonColor.value[2] = 0;
      u.moonShadowStrength.value = 0;
      return;
    }
    copy3(u.moonDir.value, moon.direction);
    copy3(u.moonColor.value, moon.color);
    u.moonShadowStrength.value = moon.shadowStrength;
  }

  dispose(): void {
    this.scene.clear(); this.extraScene.clear();
    this.pool.length = 0; this.poolActive = 0;
    this.releaseTarget();
    this.empty.dispose(); this.staticMaterial.dispose();
    this.instancedMaterial.dispose(); this.extraDepthMaterial.dispose();
    this.uniforms.sunShadowMap.value = this.empty;
  }

  private ensureTarget(size: number): void {
    if (this.target && this.mapSize === size) return;
    this.releaseTarget();
    const depthTexture = new DepthTexture(size, size, UnsignedIntType);
    depthTexture.minFilter = NearestFilter;
    depthTexture.magFilter = NearestFilter;
    depthTexture.wrapS = ClampToEdgeWrapping;
    depthTexture.wrapT = ClampToEdgeWrapping;
    this.depthTexture = depthTexture;
    this.target = new WebGLRenderTarget(size, size, {
      depthBuffer: true, stencilBuffer: false, depthTexture, format: RedFormat, minFilter: NearestFilter, magFilter: NearestFilter, // Only the depth is read.
    });
    this.mapSize = size; this.lastKey = ""; this.covered = null;
  }

  private releaseTarget(): void {
    this.depthTexture?.dispose(); this.target?.dispose();
    this.depthTexture = null; this.target = null; this.mapSize = 0;
    this.lastKey = ""; this.covered = null; this.hasRendered = false; this.deferred = false;
  }

  // Fits a square, texel-snapped orthographic frustum tightly around what is in view, extended up-sun for tall casters.
  private fitLightMatrix(view: AxisView, reach: number, shadowDir: Vec3, mapSize: number, cinematic = false) {
    const lx = shadowDir[0], ly = Math.max(0.11, shadowDir[1]), lz = shadowDir[2];
    const invLen = 1 / Math.hypot(lx, ly, lz);
    const Lx = lx * invLen, Ly = ly * invLen, Lz = lz * invLen;
    const upX = 0, upY = Ly > 0.99 ? 0 : 1, upZ = Ly > 0.99 ? 1 : 0;
    let rx = upY * Lz - upZ * Ly, ry = upZ * Lx - upX * Lz, rz = upX * Ly - upY * Lx;
    const rLen = Math.hypot(rx, ry, rz) || 1;
    rx /= rLen; ry /= rLen; rz /= rLen;
    const ux = Ly * rz - Lz * ry, uy = Lz * rx - Lx * rz, uz = Lx * ry - Ly * rx;

    const ceiling = Math.min(48, Math.max(14, reach * 0.05));
    const region = shadowRegion(view, ceiling, reach);
    const eye = view.perspective?.eye;
    const maxRadius = cinematic && eye && (eye[1] ?? 0) < ceiling ? Math.min(region.maxRadius, 92) : region.maxRadius;
    const { cx0, cz0 } = region;

    let minR = Infinity, maxR = -Infinity, minU = Infinity, maxU = -Infinity, minL = Infinity, maxL = -Infinity;
    const corners: readonly [number, number][] = [[0, 0], [view.w, 0], [view.w, view.h], [0, view.h]];
    for (const [sx, sy] of corners) {
      for (const py of [0, ceiling]) {
        const [rawX, y, rawZ] = screenToPlane(view, sx, sy, py);
        const dx = rawX - cx0, dz = rawZ - cz0, dist = Math.hypot(dx, dz);
        const k = dist > maxRadius ? maxRadius / dist : 1;
        const x = cx0 + dx * k, z = cz0 + dz * k;
        const pr = x * rx + y * ry + z * rz, pu = x * ux + y * uy + z * uz, pl = x * Lx + y * Ly + z * Lz;
        if (pr < minR) minR = pr; if (pr > maxR) maxR = pr;
        if (pu < minU) minU = pu; if (pu > maxU) maxU = pu;
        if (pl < minL) minL = pl; if (pl > maxL) maxL = pl;
      }
    }

    const span = Math.max(12, Math.max(maxR - minR, maxU - minU) * SHADOW_MARGIN);
    const texel = span / mapSize;
    const cx = Math.round(((minR + maxR) * 0.5) / texel) * texel;
    const cy = Math.round(((minU + maxU) * 0.5) / texel) * texel;

    // Extend near plane toward sun so tall buildings up-sun still cast shadows into the viewport.
    const reqNearL = maxL + Math.min(reach, ceiling / Ly);
    const nearL = maxL + Math.min(reach, ceiling / Ly + 36);
    const farL = minL - (!chosenLook() && span > 400 ? Math.max(12, span * 0.03) : 12);
    const depth = Math.max(24, nearL - farL);
    const cz = (nearL + farL) * 0.5;

    const sx = 2 / span, sy = 2 / span, sz = -2 / depth;
    this.candidate.set(
      rx * sx, ry * sx, rz * sx, -cx * sx,
      ux * sy, uy * sy, uz * sy, -cy * sy,
      Lx * sz, Ly * sz, Lz * sz, -cz * sz,
      0, 0, 0, 1,
    );

    const worldBias = cinematic ? Math.max(0.025, Math.min(0.4, texel * 0.72)) : Math.max(0.06, Math.min(0.6, texel * 0.9));
    const sunKey = `${Lx.toFixed(4)},${Ly.toFixed(4)},${Lz.toFixed(4)}`;
    const key = `${Math.round(cx * 10)},${Math.round(cy * 10)},${Math.round(span * 10)},${Math.round(depth * 10)},${sunKey}`;
    return {
      bias: worldBias / depth, key, sunKey, lx: Lx, ly: Ly, lz: Lz, minR, maxR, minU, maxU, minL, reqNearL, nearL, farL, span,
      boxMinR: cx - span * 0.5, boxMaxR: cx + span * 0.5, boxMinU: cy - span * 0.5, boxMaxU: cy + span * 0.5,
    };
  }
}

function copy3(target: number[], src: Vec3): void {
  target[0] = src[0]; target[1] = src[1]; target[2] = src[2];
}

// The light has an orthographic projection. Reject only a box wholly
// outside one clip plane, with slack for the shader's float arithmetic.
function reachesShadowMap(b: Bounds3, matrix: Matrix4): boolean {
  const m = matrix.elements;
  for (let i = 0; i < 3; i++) {
    const x = m[i]!, y = m[i+4]!, z = m[i+8]!;
    const center = b.x*x + b.y*y + b.z*z + m[i+12]!;
    const radius = b.dx*Math.abs(x) + b.dy*Math.abs(y) + b.dz*Math.abs(z);
    if (Math.abs(center) > 1.001 + radius) return false;
  }
  return true;
}
