// Lazy Detailed-look per-house measured wall and trim colour atlas (house-colors.json).
// Loads zero bytes in Default and Pixel looks and in cities without house-colors.json.
// Disposes both GPU textures cleanly when leaving the city or Detailed look.
import { CanvasTexture, ClampToEdgeWrapping, NearestFilter, type Texture } from "three";
import { houseInkMap } from "./house-ink.ts";
import { automaticPhone } from "./quality.ts";
import type { RenderLook } from "../../core/index.ts";
import type { HouseColorSpec, SceneFrame } from "./scene-frame.ts";

interface HouseColorsPayload {
  readonly version: number;
  readonly count: number;
  readonly wall: string;
  readonly trim: string;
}

const WALL_SIZE = 2048;
const TRIM_SIZE = 1024;

/** Where a file of a city is served, or null where the renderer runs without files. */
export function cityFileUrl(city: string, file: string): string | null {
  const relative = `cities/${city}/${file}`;
  if ((import.meta as { env?: { DEV?: boolean } }).env?.DEV) return "/" + relative;
  if (import.meta.url.startsWith("blob:")) return null;
  return new URL("../" + relative, import.meta.url).href;
}

export function decodeRgbBase64(encoded: string): Uint8Array {
  if (typeof atob === "function") {
    const bin = atob(encoded);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }
  return new Uint8Array(Buffer.from(encoded, "base64"));
}

function polyExtent(ring: readonly (readonly [number, number])[] | undefined): number {
  if (!ring || ring.length < 3) return 0;
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
  for (const [x, z] of ring) {
    if (x < x0) x0 = x;
    if (x > x1) x1 = x;
    if (z < z0) z0 = z;
    if (z > z1) z1 = z;
  }
  return (x1 - x0) * (z1 - z0);
}

function rasterizeAtlas(
  spec: HouseColorSpec,
  rgbBytes: Uint8Array,
  size: number,
): Texture | null {
  if (typeof document === "undefined") return null;
  // Paint larger outlines first so narrow houses win cleanly without edge-stroke bleed into neighbours.
  const ordered = [...spec.polygons()].sort((a, b) => polyExtent(b.rings[0]) - polyExtent(a.rings[0]));
  if (automaticPhone()) return houseInkMap(spec.bounds, ordered, rgbBytes, size);
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  ctx.clearRect(0, 0, size, size);
  const [minX, maxX, minZ, maxZ] = spec.bounds;
  const sx = size / Math.max(1e-3, maxX - minX);
  const sz = size / Math.max(1e-3, maxZ - minZ);
  for (const poly of ordered) {
    const o = poly.index * 3;
    if (o + 2 >= rgbBytes.length) continue;
    const r = rgbBytes[o]!, g = rgbBytes[o + 1]!, b = rgbBytes[o + 2]!;
    if ((r | g | b) === 0) continue;
    const ring = poly.rings[0];
    if (!ring || ring.length < 3) continue;
    ctx.fillStyle = `rgb(${r},${g},${b})`;
    ctx.beginPath();
    ctx.moveTo((ring[0]![0] - minX) * sx, (ring[0]![1] - minZ) * sz);
    for (let i = 1; i < ring.length; i++) {
      ctx.lineTo((ring[i]![0] - minX) * sx, (ring[i]![1] - minZ) * sz);
    }
    ctx.closePath();
    ctx.fill();
  }
  const tex = new CanvasTexture(canvas);
  tex.flipY = false;
  tex.wrapS = ClampToEdgeWrapping;
  tex.wrapT = ClampToEdgeWrapping;
  tex.minFilter = NearestFilter;
  tex.magFilter = NearestFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  return tex;
}

export class HouseColorSurface {
  readonly uniforms = {
    houseWallMap: { value: null as Texture | null },
    houseTrimMap: { value: null as Texture | null },
    houseColorFrame: { value: [0, 0, 1, 1] },
    houseColorOn: { value: 0 },
  };

  private city = "";
  private loading = false;
  private failed = false;
  private wallTex: Texture | null = null;
  private trimTex: Texture | null = null;

  update(frame: SceneFrame, look: RenderLook): void {
    const spec = look === "detailed" ? frame.backdrop?.houseColors : undefined;
    if (!spec || typeof document === "undefined") {
      if (this.city) this.clear();
      return;
    }
    if (spec.city !== this.city) {
      this.clear();
      this.city = spec.city;
    }
    if (this.wallTex) {
      const [minX, maxX, minZ, maxZ] = spec.bounds;
      this.uniforms.houseColorFrame.value = [minX, minZ, 1 / Math.max(1e-3, maxX - minX), 1 / Math.max(1e-3, maxZ - minZ)];
      this.uniforms.houseWallMap.value = this.wallTex;
      this.uniforms.houseTrimMap.value = this.trimTex;
      this.uniforms.houseColorOn.value = spec.ironRails ? 2 : 1;
      return;
    }
    this.uniforms.houseColorOn.value = 0;
    if (!this.loading && !this.failed) this.load(spec);
  }

  pending(): boolean {
    return this.loading;
  }

  dispose(): void {
    this.clear();
  }

  private clear(): void {
    this.city = "";
    this.loading = false;
    this.failed = false;
    for (const tex of [this.wallTex, this.trimTex]) {
      const img = tex?.image as { width?: number; height?: number } | undefined;
      if (img && "width" in img && "height" in img) { img.width = 0; img.height = 0; }
      tex?.dispose();
    }
    this.wallTex = null;
    this.trimTex = null;
    this.uniforms.houseWallMap.value = null;
    this.uniforms.houseTrimMap.value = null;
    this.uniforms.houseColorOn.value = 0;
  }

  private load(spec: HouseColorSpec): void {
    const url = cityFileUrl(spec.city, "house-colors.json");
    if (!url || typeof fetch !== "function") { this.failed = true; return; }
    const targetCity = spec.city;
    this.loading = true;
    fetch(url)
      .then((res) => (res.ok ? res.json() as Promise<HouseColorsPayload> : Promise.reject(Error("HTTP " + res.status))))
      .then((payload) => {
        if (this.city !== targetCity) return;
        this.loading = false;
        const wallBytes = decodeRgbBase64(payload.wall);
        const trimBytes = decodeRgbBase64(payload.trim);
        this.wallTex = rasterizeAtlas(spec, wallBytes, WALL_SIZE);
        // Where the rails are iron the frames follow the wall (house-color-chunks.ts): nothing reads a map of them.
        this.trimTex = spec.ironRails ? null : rasterizeAtlas(spec, trimBytes, TRIM_SIZE);
        if (!this.wallTex || !this.trimTex && !spec.ironRails) { this.failed = true; return; }
        const [minX, maxX, minZ, maxZ] = spec.bounds;
        this.uniforms.houseColorFrame.value = [minX, minZ, 1 / Math.max(1e-3, maxX - minX), 1 / Math.max(1e-3, maxZ - minZ)];
        this.uniforms.houseWallMap.value = this.wallTex;
        this.uniforms.houseTrimMap.value = this.trimTex;
        this.uniforms.houseColorOn.value = spec.ironRails ? 2 : 1;
      })
      .catch(() => {
        if (this.city !== targetCity) return;
        this.loading = false;
        this.failed = true;
      });
  }
}
