// Streamed Detailed-look aerial roof photo + instanced 3D roof bodies (chimneys, dormers, terraces,
// machines, skylights, solar panels) for Amsterdam. Asks once a frame (like city-yard-tiles.ts), loads
// 0 bytes on phones or in Default/Pixel looks or other cities, fades smoothly by camera distance, uses
// 0 extra draw calls for the roof photo and at most 4 instanced draw calls for all 3D bodies, and
// releases every GPU texture and buffer when the camera leaves the tile or switches city/look.
import {
  ClampToEdgeWrapping, LinearFilter, LinearMipmapLinearFilter, NoColorSpace, Texture,
  type InstancedBufferGeometry, type WebGLRenderer,
} from "three";
import type { RenderLook } from "../../core/index.ts";
import type { AxisView } from "./axis-camera.ts";
import { cityFileUrl } from "./house-colors.ts";
import { phoneTier, qualityProfile } from "./quality.ts";
import { ROOF_PHOTO_MODELS } from "./roof-photo-models.ts";
import type { RoofPhotoSpec, SceneFrame } from "./scene-frame.ts";
import { trafficInstanceFloats } from "./shader-chunks.ts";
import { TreeDraws, type InstanceFrame } from "./tree-draws.ts";
import type { TreeGroup } from "./tree-field.ts";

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
  bodiesLoading: boolean; bodiesFailed: boolean; bodyFrame: InstanceFrame | null;
}

const CITY_UNIT = 2.4, GROUND_Y = 0.33;
// Distance ladder (effective screen pixels per scene unit):
// Far (<2.4): procedural roofs, nothing loaded. Near (2.4..5.2): photo fades 0->1. Nearest (7.5..13.5): 3D bodies fade 0->1.
const PHOTO_LOAD_SCALE = 2.2, PHOTO_UNLOAD_SCALE = 1.5, PHOTO_FADE_MIN = 2.4, PHOTO_FADE_MAX = 5.2;
const BODY_LOAD_SCALE = 6.5, BODY_FADE_MIN = 7.5, BODY_FADE_MAX = 13.5;
const LOAD_DIST_UNITS = 140, UNLOAD_DIST_UNITS = 210, ARRIVE_FADE_MS = 160;
const SOURCE = { stride: trafficInstanceFloats };

const smoothstep = (e0: number, e1: number, x: number): number => {
  const t = Math.max(0, Math.min(1, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
};
const packRgb = (r: number, g: number, b: number): number =>
  ((Math.max(0, Math.min(255, Math.round(r))) << 16)
    | (Math.max(0, Math.min(255, Math.round(g))) << 8)
    | Math.max(0, Math.min(255, Math.round(b))));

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

const modelIndexForKind = (kind: number): number => (kind === 0 ? 0 : kind <= 2 ? 1 : kind === 3 ? 2 : 3);

function buildBodyInstanceFrame(file: RoofPhotoBodiesFile, unit: number): InstanceFrame | null {
  const rows = file.bodies;
  if (!rows.length) return null;
  const [x0, , z0] = file.box, cmToUnit = 1 / (unit * 100);
  const instances = new Float32Array(rows.length * trafficInstanceFloats);
  const buckets: number[][] = [[], [], [], []];

  for (let i = 0; i < rows.length; i++) {
    const row = rows[i]!, kind = row[0] ?? 0;
    const yaw = (row[7] ?? 0) / 1000, pitch = (row[8] ?? 0) / 1000;
    const r1 = row[9] ?? 128, g1 = row[10] ?? 128, b1 = row[11] ?? 128;
    const r2 = row[12] ?? 96, g2 = row[13] ?? 96, b2 = row[14] ?? 96;
    const p1 = packRgb(r1, g1, b1);
    let p2 = packRgb(r2, g2, b2), p3 = packRgb(64, 72, 82), p4 = packRgb(205, 202, 196);
    if (kind === 0) p3 = packRgb(128, 88, 72);
    else if (kind === 1) p3 = packRgb(r1 * 0.85, g1 * 0.85, b1 * 0.88);
    else if (kind === 2) p3 = packRgb(135, 145, 160);
    else if (kind === 3) { p3 = packRgb(68, 96, 56); p4 = packRgb(r1 * 0.72, g1 * 0.70, b1 * 0.68); }
    else if (kind === 4) { p3 = packRgb(52, 56, 60); p4 = packRgb(Math.min(230, r1 + 16), Math.min(230, g1 + 16), Math.min(230, b1 + 18)); }
    else if (kind === 5) { p2 = packRgb(r1 * 0.82, g1 * 0.84, b1 * 0.88); p3 = packRgb(42, 56, 72); p4 = packRgb(r2, g2, b2); }

    const o = i * trafficInstanceFloats;
    instances[o] = x0 + (row[1] ?? 0) * cmToUnit;
    instances[o + 1] = GROUND_Y + (row[2] ?? 0) * cmToUnit;
    instances[o + 2] = z0 + (row[3] ?? 0) * cmToUnit;
    instances[o + 3] = 1;
    instances[o + 4] = Math.cos(yaw);
    instances[o + 5] = Math.sin(yaw);
    instances[o + 10] = 24;
    instances[o + 11] = Math.max(0.05, (row[4] ?? 50) * cmToUnit);
    instances[o + 12] = Math.max(0.02, (row[5] ?? 50) * cmToUnit);
    instances[o + 13] = Math.max(0.05, (row[6] ?? 50) * cmToUnit);
    instances[o + 14] = pitch;
    instances[o + 16] = p1; instances[o + 17] = p2; instances[o + 18] = p3; instances[o + 19] = p4;
    buckets[modelIndexForKind(kind)]!.push(i);
  }
  const groups: TreeGroup[] = [];
  for (let m = 0; m < ROOF_PHOTO_MODELS.length; m++) {
    const ids = buckets[m]!;
    if (ids.length) groups.push({ model: ROOF_PHOTO_MODELS[m]!, trees: Int32Array.from(ids) });
  }
  return groups.length ? { instances, source: SOURCE, groups } : null;
}

export class RoofPhotoSurface {
  readonly uniforms = {
    roofPhotoMap: { value: null as Texture | null },
    roofPhotoFrame: { value: [0, 0, 1, 1] },
    roofPhotoFade: { value: 0 },
  };

  private readonly draws = new TreeDraws();
  private city = "";
  private unit = CITY_UNIT;
  private index: RoofPhotoIndexFile | null = null;
  private indexLoading = false;
  private indexFailed = false;
  private active: LoadedTile | null = null;
  private currentBodyFade = 0;
  private arriving = false;
  private disposed = false;

  get generation(): number { return this.draws.generation; }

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
      this.active = { meta: bestMeta, texture: null, photoLoading: false, photoFailed: false, loadedAt: 0, bodiesLoading: false, bodiesFailed: false, bodyFrame: null };
    }
    const tile = this.active;
    if (!tile.texture && !tile.photoLoading && !tile.photoFailed) this.loadPhoto(this.city, tile, renderer);
    if (bestScale >= BODY_LOAD_SCALE && !tile.bodyFrame && !tile.bodiesLoading && !tile.bodiesFailed) this.loadBodies(this.city, tile);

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
    this.currentBodyFade = tile.bodyFrame ? smoothstep(BODY_FADE_MIN, BODY_FADE_MAX, bestScale) : 0;
  }

  bodyFade(): number { return this.currentBodyFade; }

  bodies(): readonly InstancedBufferGeometry[] {
    if (this.currentBodyFade <= 0.01 || !this.active?.bodyFrame) return this.draws.draw(null);
    return this.draws.draw(this.active.bodyFrame);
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
      this.active.texture = null; this.active.bodyFrame = null; this.active = null;
    }
    this.draws.dispose();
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
      .then((data) => { if (!this.disposed && this.city === targetCity && this.active === tile) tile.bodyFrame = buildBodyInstanceFrame(data, this.unit); })
      .catch(() => { tile.bodiesFailed = true; })
      .finally(() => { tile.bodiesLoading = false; });
  }
}
