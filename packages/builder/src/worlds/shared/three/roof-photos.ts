// Streamed Detailed-look aerial roof photos + batched 3D roof bodies for Amsterdam. Loads 0 roof asset bytes
// on phones or in Default/Pixel looks or other cities, binds up to 6 whole-house tiles, enforces a hard LRU
// cap (MAX_NEAR=2 near 2048 + bodies, MAX_RETAINED=6 total textures, evicting oldest first) so GPU memory
// stays <=8 MiB at 400 m and <=52 MiB near, and releases every GPU texture and buffer on departure.
import {
  BufferGeometry, ClampToEdgeWrapping, InterleavedBuffer, InterleavedBufferAttribute,
  LinearFilter, LinearMipmapLinearFilter, NoColorSpace, Texture, type WebGLRenderer,
} from "three";
import { clearRetryPause, nextRetryAt, nowMs, type RenderLook } from "../../core/index.ts";
import type { AxisView } from "./axis-camera.ts";
import { cityFileUrl } from "./house-colors.ts";
import { phoneTier, qualityProfile } from "./quality.ts";
import {
  createRoofPhotoUniforms, ROOF_PHOTO_MODELS, ROOF_PHOTO_SLOTS, type RoofPhotoUniforms as GenericUniforms,
} from "./roof-photo-models.ts";
import type { RoofPhotoSpec, SceneFrame } from "./scene-frame.ts";

export type RoofPhotoUniforms = GenericUniforms<Texture>;

interface RoofPhotoTileIndex {
  readonly id: string; readonly box: readonly [number, number, number, number];
  readonly photo: string; readonly far?: string; readonly bodies: string;
}
interface RoofPhotoIndexFile { readonly version: number; readonly unit: number; readonly tiles: readonly RoofPhotoTileIndex[] }
interface RoofPhotoBodiesFile { readonly version: number; readonly box: readonly [number, number, number, number]; readonly bodies: readonly (readonly number[])[] }
type PhotoTier = "near" | "far";
interface LoadedTile {
  readonly meta: RoofPhotoTileIndex; texture: Texture | null; tier: PhotoTier | null; texBytes: number;
  loadingTier: PhotoTier | null; nearRetryAt: number; farRetryAt: number; loadedAt: number; lastUsed: number;
  bodiesLoading: boolean; bodiesRetryAt: number; bodyGeo: BufferGeometry | null; bodyBytes: number;
}

const CITY_UNIT = 2.4, GROUND_Y = 0.3, MAX_NEAR = 2, MAX_RETAINED = 6;
const PHOTO_LOAD_SCALE = 2.2, PHOTO_UNLOAD_SCALE = 1.5, PHOTO_FADE_MIN = 2.4, PHOTO_FADE_MAX = 5.2;
const NEAR_LOAD_SCALE = 6.5, NEAR_UNLOAD_SCALE = 5.2;
const BODY_LOAD_SCALE = 6.5, BODY_FADE_MIN = 7.5, BODY_FADE_MAX = 13.5;
const LOAD_MARGIN_U = 55, UNLOAD_MARGIN_U = 110, ARRIVE_FADE_MS = 160;
const EMPTY_GEOS: readonly BufferGeometry[] = [];
const MAP_KEYS = ["roofPhotoMap0", "roofPhotoMap1", "roofPhotoMap2", "roofPhotoMap3", "roofPhotoMap4", "roofPhotoMap5"] as const;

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

function viewRectAndScale(view: AxisView): { fx: number; fz: number; rx: number; rz: number; scale: number; eye?: readonly [number, number, number]; focal?: number } {
  if (view.perspective) {
    const [ex = 0, ey = 0, ez = 0] = view.perspective.eye;
    const lx = -(view.front[0] ?? 0), ly = -(view.front[1] ?? 0), lz = -(view.front[2] ?? 0);
    const reach = ly < -0.05 ? Math.min(140, Math.max(0, (ey - (GROUND_Y + 5)) / -ly)) : 45;
    const fx = ex + lx * reach, fz = ez + lz * reach;
    const dist = Math.max(4, Math.hypot(fx - ex, Math.max(0, ey - (GROUND_Y + 5)), fz - ez));
    return { fx, fz, rx: 160, rz: 160, scale: view.perspective.focal / dist, eye: [ex, ey, ez], focal: view.perspective.focal };
  }
  const { right: r, down: d, scale, ox, oy, w, h } = view;
  const s = Math.max(1e-5, scale);
  const u = (w * 0.5 - ox) / s, v = (h * 0.5 - oy) / s;
  const det = r[0]! * d[2]! - r[2]! * d[0]!;
  const fx = Math.abs(det) < 1e-6 ? 0 : (u * d[2]! - v * r[2]!) / det;
  const fz = Math.abs(det) < 1e-6 ? 0 : (r[0]! * v - d[0]! * u) / det;
  const hw = w * 0.5 / s, hh = h * 0.5 / s;
  const rx = Math.abs(r[0]!) * hw + Math.abs(d[0]!) * hh;
  const rz = Math.abs(r[2]!) * hw + Math.abs(d[2]!) * hh;
  return { fx, fz, rx: Math.max(60, rx), rz: Math.max(60, rz), scale };
}

function tileScale(info: ReturnType<typeof viewRectAndScale>, box: readonly [number, number, number, number]): number {
  if (!info.eye || !info.focal) return info.scale;
  const [ex, ey, ez] = info.eye;
  const cx = Math.max(box[0], Math.min(box[1], ex)), cz = Math.max(box[2], Math.min(box[3], ez));
  return info.focal / Math.max(4, Math.hypot(ex - cx, Math.max(0, ey - (GROUND_Y + 5)), ez - cz));
}

const boxDistance = (fx: number, fz: number, [x0, x1, z0, z1]: readonly [number, number, number, number]): number =>
  Math.hypot(Math.max(0, x0 - fx, fx - x1), Math.max(0, z0 - fz, fz - z1));

const boxOverlaps = (fx: number, fz: number, rx: number, rz: number, [x0, x1, z0, z1]: readonly [number, number, number, number]): boolean =>
  x1 >= fx - rx && x0 <= fx + rx && z1 >= fz - rz && z0 <= fz + rz;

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
    const cx = x0 + (row[1] ?? 0) * cmToUnit, cy = GROUND_Y + (row[2] ?? 0) * cmToUnit, cz = z0 + (row[3] ?? 0) * cmToUnit;
    const sx = Math.max(0.05, (row[4] ?? 50) * cmToUnit), sy = Math.max(0.02, (row[5] ?? 50) * cmToUnit), sz = Math.max(0.05, (row[6] ?? 50) * cmToUnit);
    const yaw = (row[7] ?? 0) / 1000, pitch = (row[8] ?? 0) / 1000, cyaw = Math.cos(yaw), syaw = Math.sin(yaw);
    const hasPitch = Math.abs(pitch) > 0.001, cp = hasPitch ? Math.cos(pitch) : 1, sp = hasPitch ? Math.sin(pitch) : 0;

    const r1 = row[9] ?? 120, g1 = row[10] ?? 120, b1 = row[11] ?? 120;
    const r2 = row[12] ?? 90, g2 = row[13] ?? 90, b2 = row[14] ?? 90;
    const cap = (v: number, hi = 0.56): number => Math.min(hi, c01(v));
    let s1r = cap(r1), s1g = cap(g1), s1b = cap(b1);
    let s2r = cap(r2), s2g = cap(g2), s2b = cap(b2);
    let s3r = 0.24, s3g = 0.26, s3b = 0.30;
    let s4r = 0.52, s4g = 0.50, s4b = 0.48;
    if (kind === 0) { s3r = 0.38; s3g = 0.25; s3b = 0.20; }
    else if (kind === 1) {
      const frosted = r1 > 155;
      s1r = cap(r1 * 0.64, 0.44); s1g = cap(g1 * 0.63, 0.43); s1b = Math.min(cap(b1 * 0.60, 0.41), Math.max(0.12, s1r - 0.022));
      s2r = frosted ? 0.35 : 0.12; s2g = frosted ? 0.355 : 0.135; s2b = frosted ? 0.32 : 0.16;
      s3r = frosted ? 0.28 : 0.18; s3g = frosted ? 0.285 : 0.19; s3b = frosted ? 0.255 : 0.20;
    }
    else if (kind === 2) { s1r = 0.20; s1g = 0.205; s1b = 0.21; s2r = 0.06; s2g = 0.068; s2b = 0.078; s3r = 0.13; s3g = 0.135; s3b = 0.145; }
    else if (kind === 3) { s3r = 0.22; s3g = 0.32; s3b = 0.18; s4r = s1r * 0.72; s4g = s1g * 0.70; s4b = s1b * 0.68; }
    else if (kind === 4) { s1r = Math.max(0.36, cap(r1 * 0.68, 0.44)); s1g = Math.max(0.35, cap(g1 * 0.67, 0.43)); s1b = Math.min(cap(b1 * 0.64, 0.41), s1r - 0.022); s2r = cap(r2 * 0.68, 0.40); s2g = cap(g2 * 0.67, 0.39); s2b = Math.min(cap(b2 * 0.64, 0.37), Math.max(0.12, s2r - 0.022)); s3r = 0.18; s3g = 0.20; s3b = 0.22; s4r = Math.min(0.46, s1r + 0.02); s4g = Math.min(0.45, s1g + 0.02); s4b = Math.min(0.43, s4r - 0.022); }
    else if (kind === 5) { s2r = s1r * 0.80; s2g = s1g * 0.82; s2b = s1b * 0.84; s3r = 0.14; s3g = 0.17; s3b = 0.22; s4r = cap(r2 * 0.70, 0.50); s4g = cap(g2 * 0.68, 0.48); s4b = Math.min(cap(b2 * 0.64, 0.45), Math.max(0.18, s4r - 0.03)); }
    else { s1r = cap(r1, 0.52); s1g = cap(g1, 0.52); s1b = cap(b1, 0.52); s2r = cap(r2, 0.52); s2g = cap(g2, 0.52); s2b = cap(b2, 0.52); }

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
  private city = ""; private unit = CITY_UNIT; private index: RoofPhotoIndexFile | null = null;
  private indexLoading = false; private indexRetryAt = 0;
  private readonly loaded = new Map<string, LoadedTile>();
  private activeNear = new Set<string>();
  private activeGeos: readonly BufferGeometry[] = EMPTY_GEOS;
  private currentBodyFade = 0; private arriving = false; private disposed = false; private bodyGen = 0; private tick = 0;

  constructor(uniforms?: RoofPhotoUniforms) { this.uniforms = uniforms ?? createRoofPhotoUniforms<Texture>(); }
  get generation(): number { return this.bodyGen; }
  vramBytes(): number { let total = 0; for (const tile of this.loaded.values()) total += tile.texBytes + tile.bodyBytes; return total; }

  /** Updates active roof photo tiles & 3D bodies once a frame. Strictly off in Default/Pixel/phone/other cities. */
  update(frame: SceneFrame, look: RenderLook, renderer: WebGLRenderer): void {
    const spec: RoofPhotoSpec | undefined =
      look === "detailed" && !phoneTier() && qualityProfile().tier !== "low" ? frame.backdrop?.roofPhotos : undefined;
    if (!spec || typeof fetch !== "function" || typeof createImageBitmap !== "function") {
      if (this.city || this.loaded.size) this.clear();
      return;
    }
    if (spec.city !== this.city) { this.clear(); this.city = spec.city; }
    if (!this.index) {
      this.resetSlots();
      if (!this.indexLoading && nowMs() >= this.indexRetryAt) this.loadIndex(spec.city);
      return;
    }

    const info = viewRectAndScale(frame.view);
    const ranked: { meta: RoofPhotoTileIndex; dist: number; scale: number }[] = [];
    for (const meta of this.index.tiles) {
      if (!boxOverlaps(info.fx, info.fz, info.rx + LOAD_MARGIN_U, info.rz + LOAD_MARGIN_U, meta.box)) continue;
      ranked.push({ meta, dist: boxDistance(info.fx, info.fz, meta.box), scale: tileScale(info, meta.box) });
    }
    ranked.sort((a, b) => a.dist - b.dist);
    const visible = ranked.slice(0, ROOF_PHOTO_SLOTS);
    const maxScale = visible.reduce((m, c) => Math.max(m, c.scale), 0);
    const tick = ++this.tick;

    // Release tiles outside the viewport/hysteresis band and mark active tiles fresh for LRU eviction.
    const wantIds = new Set(maxScale >= PHOTO_UNLOAD_SCALE ? visible.map((v) => v.meta.id) : []);
    for (const id of wantIds) { const t = this.loaded.get(id); if (t) t.lastUsed = tick; }
    for (const [id, tile] of [...this.loaded]) {
      const keep = maxScale >= PHOTO_UNLOAD_SCALE && (wantIds.has(id) ||
        boxOverlaps(info.fx, info.fz, info.rx + UNLOAD_MARGIN_U, info.rz + UNLOAD_MARGIN_U, tile.meta.box));
      if (!keep) this.releaseTile(id);
    }

    if (!visible.length || maxScale < PHOTO_LOAD_SCALE) {
      this.activeNear.clear();
      this.evictOldest(wantIds, MAX_RETAINED);
      this.resetSlots();
      return;
    }

    // Hard LOD cap: <=MAX_NEAR (2) near 2048 tiles + bodies, <=MAX_RETAINED (6) total textures (oldest freed first).
    const nearIds = new Set<string>();
    for (let i = 0; i < visible.length && nearIds.size < MAX_NEAR; i++) {
      const entry = visible[i]!;
      const existing = this.loaded.get(entry.meta.id);
      const keepNear = existing?.tier === "near" && entry.scale >= NEAR_UNLOAD_SCALE;
      if (entry.scale >= NEAR_LOAD_SCALE || keepNear) nearIds.add(entry.meta.id);
    }
    this.activeNear = nearIds;

    // Release excess near textures/bodies first so VRAM never spikes above MAX_NEAR near tiles simultaneously.
    for (const tile of this.loaded.values()) {
      if (!nearIds.has(tile.meta.id)) {
        if (tile.bodyGeo) { tile.bodyGeo.dispose(); tile.bodyGeo = null; tile.bodyBytes = 0; this.bodyGen++; }
        if (tile.tier === "near" && tile.meta.far) {
          disposeBitmapTexture(tile.texture);
          tile.texture = null; tile.tier = null; tile.texBytes = 0;
        }
      }
    }

    // Enforce hard retained texture cache cap before loading new tiles (free oldest non-visible first).
    let missingVisible = 0;
    for (const entry of visible) if (!this.loaded.has(entry.meta.id)) missingVisible++;
    this.evictOldest(wantIds, Math.max(0, MAX_RETAINED - missingVisible));

    const now = typeof performance !== "undefined" ? performance.now() : ARRIVE_FADE_MS;
    const frames = this.uniforms.roofPhotoFrames.value, fades = this.uniforms.roofPhotoFades.value;
    const bodyGeos: BufferGeometry[] = [];
    let slot = 0, anyArriving = false, maxBodyScale = 0;

    for (const entry of visible) {
      let tile = this.loaded.get(entry.meta.id);
      if (!tile) {
        if (this.loaded.size >= MAX_RETAINED) this.evictOldest(wantIds, MAX_RETAINED - 1);
        tile = {
          meta: entry.meta, texture: null, tier: null, texBytes: 0, loadingTier: null,
          nearRetryAt: 0, farRetryAt: 0, loadedAt: 0, lastUsed: tick,
          bodiesLoading: false, bodiesRetryAt: 0, bodyGeo: null, bodyBytes: 0,
        };
        this.loaded.set(entry.meta.id, tile);
      } else { tile.lastUsed = tick; }
      const wantNear = nearIds.has(tile.meta.id);
      const wantTier: PhotoTier = wantNear || !tile.meta.far ? "near" : "far";
      const blocked = (wantTier === "near" ? tile.nearRetryAt : tile.farRetryAt) > now;
      if (tile.tier !== wantTier && tile.loadingTier !== wantTier && !blocked) {
        this.loadPhoto(this.city, tile, wantTier, renderer);
      }
      if (wantNear && entry.scale >= BODY_LOAD_SCALE && !tile.bodyGeo && !tile.bodiesLoading && tile.bodiesRetryAt <= now) {
        this.loadBodies(this.city, tile);
      }
      if (tile.texture && slot < ROOF_PHOTO_SLOTS) {
        const [x0, x1, z0, z1] = tile.meta.box;
        const arrive = Math.min(1, Math.max(0, (now - tile.loadedAt) / ARRIVE_FADE_MS));
        if (arrive < 1) anyArriving = true;
        this.uniforms[MAP_KEYS[slot]!].value = tile.texture;
        frames[slot * 4] = x0; frames[slot * 4 + 1] = z0;
        frames[slot * 4 + 2] = 1 / Math.max(1e-3, x1 - x0); frames[slot * 4 + 3] = 1 / Math.max(1e-3, z1 - z0);
        fades[slot] = smoothstep(PHOTO_FADE_MIN, PHOTO_FADE_MAX, entry.scale) * arrive;
        slot++;
      }
      if (wantNear && tile.bodyGeo) {
        bodyGeos.push(tile.bodyGeo);
        if (entry.scale > maxBodyScale) maxBodyScale = entry.scale;
      }
    }

    for (let i = slot; i < ROOF_PHOTO_SLOTS; i++) {
      this.uniforms[MAP_KEYS[i]!].value = null;
      fades[i] = 0;
    }
    this.arriving = anyArriving;
    this.currentBodyFade = bodyGeos.length ? smoothstep(BODY_FADE_MIN, BODY_FADE_MAX, maxBodyScale) : 0;
    this.activeGeos = this.currentBodyFade > 0.01 ? bodyGeos : EMPTY_GEOS;
  }

  bodyFade(): number { return this.currentBodyFade; }
  bodies(): readonly BufferGeometry[] { return this.activeGeos; }

  pending(): boolean {
    if (this.indexLoading || this.arriving) return true;
    for (const tile of this.loaded.values()) if (tile.loadingTier !== null || tile.bodiesLoading) return true;
    return false;
  }

  dispose(): void { this.disposed = true; this.clear(); }

  private resetSlots(): void {
    const fades = this.uniforms.roofPhotoFades.value;
    for (let i = 0; i < ROOF_PHOTO_SLOTS; i++) { this.uniforms[MAP_KEYS[i]!].value = null; fades[i] = 0; }
    this.currentBodyFade = 0; this.activeGeos = EMPTY_GEOS; this.arriving = false;
  }

  private clear(): void {
    this.city = ""; this.index = null; this.indexLoading = false; this.indexRetryAt = 0; this.activeNear.clear();
    for (const id of [...this.loaded.keys()]) this.releaseTile(id);
    this.resetSlots();
  }

  private evictOldest(keep: Set<string>, limit: number): void {
    if (this.loaded.size <= limit) return;
    const victims = [...this.loaded.entries()].sort((a, b) =>
      Number(keep.has(a[0])) - Number(keep.has(b[0])) || a[1].lastUsed - b[1].lastUsed,
    );
    for (const [id] of victims) {
      if (this.loaded.size <= limit) break;
      this.releaseTile(id);
    }
  }

  private releaseTile(id: string): void {
    const tile = this.loaded.get(id);
    if (!tile) return;
    disposeBitmapTexture(tile.texture);
    if (tile.bodyGeo) { tile.bodyGeo.dispose(); this.bodyGen++; }
    tile.texture = null; tile.tier = null; tile.texBytes = 0; tile.bodyGeo = null; tile.bodyBytes = 0;
    this.loaded.delete(id);
  }

  private loadIndex(targetCity: string): void {
    const url = cityFileUrl(targetCity, "roof-photos.json");
    if (!url) { this.indexRetryAt = Infinity; return; }
    this.indexLoading = true;
    void fetch(url)
      .then((res) => (res.ok ? res.json() as Promise<RoofPhotoIndexFile> : Promise.reject(Error("HTTP " + res.status))))
      .then((data) => { if (!this.disposed && this.city === targetCity) { clearRetryPause("roof-idx:" + targetCity); this.index = data; this.unit = data.unit || CITY_UNIT; } })
      .catch(() => { if (this.city === targetCity) this.indexRetryAt = nextRetryAt("roof-idx:" + targetCity); })
      .finally(() => { if (this.city === targetCity) this.indexLoading = false; });
  }

  private loadPhoto(targetCity: string, tile: LoadedTile, tier: PhotoTier, renderer: WebGLRenderer): void {
    const file = tier === "far" && tile.meta.far ? tile.meta.far : tile.meta.photo;
    const url = cityFileUrl(targetCity, `roof-photos/${file}`);
    if (!url) { if (tier === "near") tile.nearRetryAt = Infinity; else tile.farRetryAt = Infinity; return; }
    tile.loadingTier = tier;
    void fetch(url)
      .then((res) => (res.ok ? res.blob() : Promise.reject(Error("HTTP " + res.status))))
      .then((blob) => createImageBitmap(blob, { imageOrientation: "none", premultiplyAlpha: "none" }))
      .then((bitmap) => {
        const staleNear = tier === "near" && !!tile.meta.far && !this.activeNear.has(tile.meta.id);
        if (this.disposed || this.city !== targetCity || this.loaded.get(tile.meta.id) !== tile || staleNear) {
          bitmap.close(); return;
        }
        const tex = new Texture(bitmap);
        tex.flipY = false; tex.colorSpace = NoColorSpace;
        tex.wrapS = ClampToEdgeWrapping; tex.wrapT = ClampToEdgeWrapping;
        tex.magFilter = LinearFilter; tex.minFilter = LinearMipmapLinearFilter;
        tex.anisotropy = Math.min(4, renderer.capabilities.getMaxAnisotropy());
        tex.generateMipmaps = true; tex.needsUpdate = true;
        renderer.initTexture(tex);
        disposeBitmapTexture(tile.texture);
        tile.texture = tex;
        tile.tier = tier;
        tile.texBytes = Math.round((bitmap.width || 512) * (bitmap.height || 512) * 4 * (4 / 3));
        clearRetryPause(`roof-${tier}:${targetCity}:${tile.meta.id}`);
        tile.loadedAt = tile.loadedAt || (typeof performance !== "undefined" ? performance.now() : 0);
      })
      .catch(() => { const until = nextRetryAt(`roof-${tier}:${targetCity}:${tile.meta.id}`); if (tier === "near") tile.nearRetryAt = until; else tile.farRetryAt = until; })
      .finally(() => { if (tile.loadingTier === tier) tile.loadingTier = null; });
  }

  private loadBodies(targetCity: string, tile: LoadedTile): void {
    const url = cityFileUrl(targetCity, `roof-photos/${tile.meta.bodies}`);
    if (!url) { tile.bodiesRetryAt = Infinity; return; }
    tile.bodiesLoading = true;
    void fetch(url)
      .then((res) => (res.ok ? res.json() as Promise<RoofPhotoBodiesFile> : Promise.reject(Error("HTTP " + res.status))))
      .then((data) => {
        if (this.disposed || this.city !== targetCity || this.loaded.get(tile.meta.id) !== tile) return;
        tile.bodyGeo?.dispose();
        const geo = buildRoofBodiesGeometry(data, this.unit);
        tile.bodyGeo = geo;
        tile.bodyBytes = geo ? ((geo.getAttribute("position")?.count ?? 0) * 6 * 4) : 0;
        clearRetryPause(`roof-body:${targetCity}:${tile.meta.id}`);
        this.bodyGen++;
      })
      .catch(() => { tile.bodiesRetryAt = nextRetryAt(`roof-body:${targetCity}:${tile.meta.id}`); })
      .finally(() => { tile.bodiesLoading = false; });
  }
}
