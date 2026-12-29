// Streamed Detailed-look aerial roof photo + batched 3D roof bodies (chimneys, dormers, terraces,
// machines, skylights, solar panels, ridges, gutters) for Amsterdam. Asks once a frame (like
// city-yard-tiles.ts), loads 0 bytes on phones or in Default/Pixel looks or other cities, fades
// smoothly by camera distance, uses 0 extra draw calls for the roof photo and at most 1 main +
// 1 shadow draw call for all 3D bodies instantiated from 5 shared models, and releases every GPU
// texture and buffer when the camera leaves.
import {
  BufferGeometry, ClampToEdgeWrapping, InterleavedBuffer, InterleavedBufferAttribute,
  LinearFilter, LinearMipmapLinearFilter, NoColorSpace, Texture, type WebGLRenderer,
} from "three";
import type { RenderLook } from "../../core/index.ts";
import type { AxisView } from "./axis-camera.ts";
import { cityFileUrl } from "./house-colors.ts";
import { phoneTier, qualityProfile } from "./quality.ts";
import { ROOF_PHOTO_MODELS } from "./roof-photo-models.ts";
import type { RoofPhotoSpec, SceneFrame } from "./scene-frame.ts";

interface RoofPhotoTileIndex {
  readonly id: string;
  readonly box: readonly [number, number, number, number];
  readonly photo: string;
  readonly bodies: string;
}
interface RoofPhotoIndexFile { readonly version: number; readonly unit: number; readonly tiles: readonly RoofPhotoTileIndex[] }
// [kind, xCm, yCm, zCm, wCm, hCm, dCm, yawMrad, pitchMrad, r1, g1, b1, r2, g2, b2]
// kind: 0=chimney, 1=skylight, 2=solar, 3=terrace, 4=machine, 5=dormer
interface RoofPhotoBodiesFile { readonly version: number; readonly box: readonly [number, number, number, number]; readonly bodies: readonly (readonly number[])[] }
interface LoadedTile {
  readonly meta: RoofPhotoTileIndex;
  texture: Texture | null; photoLoading: boolean; photoFailed: boolean; loadedAt: number;
  bodiesLoading: boolean; bodiesFailed: boolean; bodyGeo: BufferGeometry | null;
}

export interface RoofPhotoUniforms {
  readonly roofPhotoMap: { value: Texture | null };
  readonly roofPhotoFrame: { value: number[] };
  readonly roofPhotoFade: { value: number };
}

const CITY_UNIT = 2.4, GROUND_Y = 0.3;
// Distance ladder (effective screen pixels per scene unit):
// Far (<2.4): procedural roofs, nothing loaded. Near (2.4..5.2): photo fades 0->1. Nearest (7.5..13.5): 3D bodies fade 0->1.
const PHOTO_LOAD_SCALE = 2.2, PHOTO_UNLOAD_SCALE = 1.5, PHOTO_FADE_MIN = 2.4, PHOTO_FADE_MAX = 5.2;
const BODY_LOAD_SCALE = 6.5, BODY_FADE_MIN = 7.5, BODY_FADE_MAX = 13.5;
const LOAD_DIST_UNITS = 140, UNLOAD_DIST_UNITS = 210, ARRIVE_FADE_MS = 160;
const EMPTY_GEOS: readonly BufferGeometry[] = [];

const smoothstep = (e0: number, e1: number, x: number): number => {
  const t = Math.max(0, Math.min(1, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
};
const c01 = (v: number): number => Math.max(0, Math.min(1, v / 255));

function disposeBitmapTexture(texture: Texture | null): void {
  if (!texture) return;
  (texture.image as { close?: () => void } | undefined)?.close?.();
  texture.dispose();
}

function viewFocusAndScale(view: AxisView, box: readonly [number, number, number, number]): { fx: number; fz: number; scale: number } {
  if (view.perspective) {
    const [ex = 0, ey = 0, ez = 0] = view.perspective.eye;
    const cx = Math.max(box[0], Math.min(box[1], ex)), cz = Math.max(box[2], Math.min(box[3], ez));
    const dist = Math.hypot(ex - cx, Math.max(0, ey - (GROUND_Y + 5)), ez - cz);
    return { fx: ex, fz: ez, scale: view.perspective.focal / Math.max(4, dist) };
  }
  const { right: r, down: d, scale, ox, oy, w, h } = view;
  const u = (w * 0.5 - ox) / Math.max(1e-5, scale), v = (h * 0.5 - oy) / Math.max(1e-5, scale);
  const det = r[0]! * d[2]! - r[2]! * d[0]!;
  return Math.abs(det) < 1e-6 ? { fx: 0, fz: 0, scale } : { fx: (u * d[2]! - v * r[2]!) / det, fz: (r[0]! * v - d[0]! * u) / det, scale };
}

const boxDistance = (fx: number, fz: number, [x0, x1, z0, z1]: readonly [number, number, number, number]): number =>
  Math.hypot(Math.max(0, x0 - fx, fx - x1), Math.max(0, z0 - fz, fz - z1));

const modelIndexForKind = (kind: number): number => (kind === 0 ? 0 : kind <= 2 ? 1 : kind === 3 ? 2 : kind <= 5 ? 3 : 4);

function buildRoofBodiesGeometry(file: RoofPhotoBodiesFile, unit: number): BufferGeometry | null {
  const rows = file.bodies;
  if (!rows.length) return null;
  let totalFloats = 0;
  for (let i = 0; i < rows.length; i++) totalFloats += ROOF_PHOTO_MODELS[modelIndexForKind(rows[i]![0] ?? 0)]!.length;
  if (!totalFloats) return null;

  const [x0, , z0] = file.box, cmToUnit = 1 / (unit * 100);
  const out = new Float32Array(totalFloats);
  let at = 0;

  for (let i = 0; i < rows.length; i++) {
    const row = rows[i]!, kind = row[0] ?? 0;
    const model = ROOF_PHOTO_MODELS[modelIndexForKind(kind)]!;
    const cx = x0 + (row[1] ?? 0) * cmToUnit;
    const cy = GROUND_Y + (row[2] ?? 0) * cmToUnit;
    const cz = z0 + (row[3] ?? 0) * cmToUnit;
    const sx = Math.max(0.05, (row[4] ?? 50) * cmToUnit);
    const sy = Math.max(0.02, (row[5] ?? 50) * cmToUnit);
    const sz = Math.max(0.05, (row[6] ?? 50) * cmToUnit);
    const yaw = (row[7] ?? 0) / 1000, pitch = (row[8] ?? 0) / 1000;
    const cyaw = Math.cos(yaw), syaw = Math.sin(yaw);
    const hasPitch = Math.abs(pitch) > 0.001, cp = hasPitch ? Math.cos(pitch) : 1, sp = hasPitch ? Math.sin(pitch) : 0;

    const r1 = row[9] ?? 120, g1 = row[10] ?? 120, b1 = row[11] ?? 120;
    const r2 = row[12] ?? 90, g2 = row[13] ?? 90, b2 = row[14] ?? 90;
    // Four per-instance RGB palette slots (0..1), tuned to match real aerial roof photos without neon sky glare.
    let s1r = c01(r1), s1g = c01(g1), s1b = c01(b1);
    let s2r = c01(r2), s2g = c01(g2), s2b = c01(b2);
    let s3r = 0.28, s3g = 0.30, s3b = 0.34;
    let s4r = 0.72, s4g = 0.70, s4b = 0.67;
    if (kind === 0) { s3r = 0.45; s3g = 0.31; s3b = 0.26; }
    else if (kind === 1) {
      // Preserve neutral-warm sunlit skylight domes on flat roofs; keep pitched Velux glass muted charcoal (never bright blue).
      const brightDome = r1 > 155;
      s1r = c01(r1 * 0.92); s1g = c01(g1 * 0.92); s1b = c01(b1 * 0.88);
      s2r = brightDome ? c01(r2 * 0.96) : 0.14; s2g = brightDome ? c01(g2 * 0.95) : 0.145; s2b = brightDome ? c01(b2 * 0.90) : 0.155;
      s3r = brightDome ? s1r * 0.84 : 0.20; s3g = brightDome ? s1g * 0.84 : 0.205; s3b = brightDome ? s1b * 0.82 : 0.21;
    }
    else if (kind === 2) { s1r = 0.22; s1g = 0.225; s1b = 0.23; s2r = 0.065; s2g = 0.072; s2b = 0.082; s3r = 0.14; s3g = 0.145; s3b = 0.155; }
    else if (kind === 3) { s3r = 0.24; s3g = 0.35; s3b = 0.20; s4r = s1r * 0.72; s4g = s1g * 0.70; s4b = s1b * 0.68; }
    else if (kind === 4) { s3r = 0.20; s3g = 0.22; s3b = 0.24; s4r = Math.min(0.85, s1r + 0.06); s4g = Math.min(0.85, s1g + 0.06); s4b = Math.min(0.85, s1b + 0.06); }
    else if (kind === 5) { s2r = s1r * 0.82; s2g = s1g * 0.84; s2b = s1b * 0.86; s3r = 0.16; s3g = 0.20; s3b = 0.26; s4r = c01(r2 * 0.88); s4g = c01(g2 * 0.88); s4b = c01(b2 * 0.86); }
    else { s1r = c01(r1); s1g = c01(g1); s1b = c01(b1); s2r = c01(r2); s2g = c01(g2); s2b = c01(b2); }

    for (let v = 0; v < model.length; v += 6) {
      const px = model[v]! * sx;
      let py = model[v + 1]! * sy, pz = model[v + 2]! * sz;
      if (hasPitch) { const ny = py * cp - pz * sp, nz = py * sp + pz * cp; py = ny; pz = nz; }
      out[at++] = cx + (cyaw * px - syaw * pz);
      out[at++] = cy + py;
      out[at++] = cz + (syaw * px + cyaw * pz);
      const slot = model[v + 3]!, shade = model[v + 4]!;
      if (slot < 1.5) { out[at++] = s1r * shade; out[at++] = s1g * shade; out[at++] = s1b * shade; }
      else if (slot < 2.5) { out[at++] = s2r * shade; out[at++] = s2g * shade; out[at++] = s2b * shade; }
      else if (slot < 3.5) { out[at++] = s3r * shade; out[at++] = s3g * shade; out[at++] = s3b * shade; }
      else { out[at++] = s4r * shade; out[at++] = s4g * shade; out[at++] = s4b * shade; }
    }
  }

  const geometry = new BufferGeometry();
  const buf = new InterleavedBuffer(out, 6);
  geometry.setAttribute("position", new InterleavedBufferAttribute(buf, 3, 0));
  geometry.setAttribute("color", new InterleavedBufferAttribute(buf, 3, 3));
  return geometry;
}

export class RoofPhotoSurface {
  readonly uniforms: RoofPhotoUniforms;
  private city = "";
  private unit = CITY_UNIT;
  private index: RoofPhotoIndexFile | null = null;
  private indexLoading = false;
  private indexFailed = false;
  private active: LoadedTile | null = null;
  private currentBodyFade = 0;
  private arriving = false;
  private disposed = false;
  private bodyGen = 0;

  constructor(uniforms?: RoofPhotoUniforms) {
    this.uniforms = uniforms ?? { roofPhotoMap: { value: null }, roofPhotoFrame: { value: [0, 0, 1, 1] }, roofPhotoFade: { value: 0 } };
  }

  get generation(): number { return this.bodyGen; }

  /** Updates active roof photo tile & 3D bodies once a frame. Strictly off in Default/Pixel/phone/other cities. */
  update(frame: SceneFrame, look: RenderLook, renderer: WebGLRenderer): void {
    const spec: RoofPhotoSpec | undefined =
      look === "detailed" && !phoneTier() && qualityProfile().tier !== "low" ? frame.backdrop?.roofPhotos : undefined;
    if (!spec || typeof fetch !== "function" || typeof createImageBitmap !== "function") {
      if (this.city || this.active) this.clear();
      return;
    }
    if (spec.city !== this.city) { this.clear(); this.city = spec.city; }
    if (!this.index) {
      this.uniforms.roofPhotoFade.value = 0;
      this.currentBodyFade = 0;
      this.arriving = false;
      if (!this.indexLoading && !this.indexFailed) this.loadIndex(spec.city);
      return;
    }
    let bestMeta: RoofPhotoTileIndex | null = null, bestDist = Infinity, bestScale = 0;
    for (const meta of this.index.tiles) {
      const { fx, fz, scale } = viewFocusAndScale(frame.view, meta.box);
      const dist = boxDistance(fx, fz, meta.box);
      if (dist < bestDist) { bestDist = dist; bestMeta = meta; bestScale = scale; }
    }
    if (this.active && (!bestMeta || this.active.meta.id !== bestMeta.id || bestDist > UNLOAD_DIST_UNITS || bestScale < PHOTO_UNLOAD_SCALE)) {
      this.releaseActive();
    }
    if (!bestMeta || bestDist > LOAD_DIST_UNITS || bestScale < PHOTO_LOAD_SCALE) {
      this.uniforms.roofPhotoFade.value = 0;
      this.currentBodyFade = 0;
      this.arriving = false;
      return;
    }
    if (!this.active || this.active.meta.id !== bestMeta.id) {
      this.active = { meta: bestMeta, texture: null, photoLoading: false, photoFailed: false, loadedAt: 0, bodiesLoading: false, bodiesFailed: false, bodyGeo: null };
    }
    const tile = this.active;
    if (!tile.texture && !tile.photoLoading && !tile.photoFailed) this.loadPhoto(this.city, tile, renderer);
    if (bestScale >= BODY_LOAD_SCALE && !tile.bodyGeo && !tile.bodiesLoading && !tile.bodiesFailed) this.loadBodies(this.city, tile);

    if (tile.texture) {
      const [x0, x1, z0, z1] = tile.meta.box;
      const now = typeof performance !== "undefined" ? performance.now() : tile.loadedAt + ARRIVE_FADE_MS;
      const arrive = Math.min(1, Math.max(0, (now - tile.loadedAt) / ARRIVE_FADE_MS));
      this.arriving = arrive < 1;
      this.uniforms.roofPhotoMap.value = tile.texture;
      this.uniforms.roofPhotoFrame.value = [x0, z0, 1 / Math.max(1e-3, x1 - x0), 1 / Math.max(1e-3, z1 - z0)];
      this.uniforms.roofPhotoFade.value = smoothstep(PHOTO_FADE_MIN, PHOTO_FADE_MAX, bestScale) * arrive;
    } else {
      this.uniforms.roofPhotoMap.value = null;
      this.uniforms.roofPhotoFade.value = 0;
      this.arriving = false;
    }
    this.currentBodyFade = tile.bodyGeo ? smoothstep(BODY_FADE_MIN, BODY_FADE_MAX, bestScale) : 0;
  }

  bodyFade(): number { return this.currentBodyFade; }

  bodies(): readonly BufferGeometry[] {
    return this.currentBodyFade > 0.01 && this.active?.bodyGeo ? [this.active.bodyGeo] : EMPTY_GEOS;
  }

  pending(): boolean {
    return this.indexLoading || !!this.active?.photoLoading || !!this.active?.bodiesLoading || this.arriving;
  }

  dispose(): void { this.disposed = true; this.clear(); }

  private clear(): void {
    this.city = ""; this.index = null; this.indexLoading = false; this.indexFailed = false;
    this.releaseActive();
  }

  private releaseActive(): void {
    if (this.active) {
      disposeBitmapTexture(this.active.texture);
      this.active.bodyGeo?.dispose();
      this.active.texture = null; this.active.bodyGeo = null; this.active = null;
      this.bodyGen++;
    }
    this.uniforms.roofPhotoMap.value = null;
    this.uniforms.roofPhotoFade.value = 0;
    this.currentBodyFade = 0;
    this.arriving = false;
  }

  private loadIndex(targetCity: string): void {
    const url = cityFileUrl(targetCity, "roof-photos.json");
    if (!url) { this.indexFailed = true; return; }
    this.indexLoading = true;
    void fetch(url)
      .then((res) => (res.ok ? res.json() as Promise<RoofPhotoIndexFile> : Promise.reject(Error("HTTP " + res.status))))
      .then((data) => { if (!this.disposed && this.city === targetCity) { this.index = data; this.unit = data.unit || CITY_UNIT; } })
      .catch(() => { if (this.city === targetCity) this.indexFailed = true; })
      .finally(() => { if (this.city === targetCity) this.indexLoading = false; });
  }

  private loadPhoto(targetCity: string, tile: LoadedTile, renderer: WebGLRenderer): void {
    const url = cityFileUrl(targetCity, `roof-photos/${tile.meta.photo}`);
    if (!url) { tile.photoFailed = true; return; }
    tile.photoLoading = true;
    void fetch(url)
      .then((res) => (res.ok ? res.blob() : Promise.reject(Error("HTTP " + res.status))))
      .then((blob) => createImageBitmap(blob, { imageOrientation: "none", premultiplyAlpha: "none" }))
      .then((bitmap) => {
        if (this.disposed || this.city !== targetCity || this.active !== tile) { bitmap.close(); return; }
        const tex = new Texture(bitmap);
        tex.flipY = false; tex.colorSpace = NoColorSpace;
        tex.wrapS = ClampToEdgeWrapping; tex.wrapT = ClampToEdgeWrapping;
        tex.magFilter = LinearFilter; tex.minFilter = LinearMipmapLinearFilter;
        tex.anisotropy = Math.min(4, renderer.capabilities.getMaxAnisotropy());
        tex.generateMipmaps = true; tex.needsUpdate = true;
        renderer.initTexture(tex);
        disposeBitmapTexture(tile.texture);
        tile.texture = tex;
        tile.loadedAt = typeof performance !== "undefined" ? performance.now() : 0;
      })
      .catch(() => { tile.photoFailed = true; })
      .finally(() => { tile.photoLoading = false; });
  }

  private loadBodies(targetCity: string, tile: LoadedTile): void {
    const url = cityFileUrl(targetCity, `roof-photos/${tile.meta.bodies}`);
    if (!url) { tile.bodiesFailed = true; return; }
    tile.bodiesLoading = true;
    void fetch(url)
      .then((res) => (res.ok ? res.json() as Promise<RoofPhotoBodiesFile> : Promise.reject(Error("HTTP " + res.status))))
      .then((data) => {
        if (this.disposed || this.city !== targetCity || this.active !== tile) return;
        tile.bodyGeo?.dispose();
        tile.bodyGeo = buildRoofBodiesGeometry(data, this.unit);
        this.bodyGen++;
      })
      .catch(() => { tile.bodiesFailed = true; })
      .finally(() => { tile.bodiesLoading = false; });
  }
}
