// Lazy Detailed-look per-house measured wall and trim colour atlas (house-colors.json).
// Loads zero bytes in Default and Pixel looks and in cities without house-colors.json.
// Disposes both GPU textures cleanly when leaving the city or Detailed look.
import { CanvasTexture, ClampToEdgeWrapping, NearestFilter, type Texture } from "three";
import { houseInkMapSteps } from "./house-ink.ts";
import { automaticPhone } from "./quality.ts";
import { decodeSteps, type RenderLook, type WorkSteps } from "../../core/index.ts";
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

type HousePolygons = ReturnType<HouseColorSpec["polygons"]>;

// Narrow houses paint after larger outlines. Compute the extent once and keep the original order of ties.
export function* orderedHousePolygons(polygons: HousePolygons): WorkSteps<HousePolygons> {
  const byExtent: Array<{ polygon: HousePolygons[number]; extent: number }> = [];
  for (const polygon of polygons) {
    byExtent.push({ polygon, extent: polyExtent(polygon.rings[0]) });
    yield;
  }
  return byExtent.sort((a, b) => b.extent - a.extent).map(({ polygon }) => polygon);
}

function* rasterizeAtlas(
  spec: HouseColorSpec,
  ordered: HousePolygons,
  rgbBytes: Uint8Array,
  size: number,
): WorkSteps<Texture | null> {
  if (typeof document === "undefined") return null;
  if (automaticPhone()) return yield* houseInkMapSteps(spec.bounds, ordered, rgbBytes, size);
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
    yield;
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
  private generation = 0;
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
    if (this.wallTex) return this.show(spec);
    if (!this.loading && !this.failed) void this.load(spec);
  }

  pending(): boolean {
    return this.loading;
  }

  dispose(): void {
    this.clear();
  }

  private clear(): void {
    this.generation++;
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

  private show(spec: HouseColorSpec): void {
    const [minX, maxX, minZ, maxZ] = spec.bounds;
    this.uniforms.houseColorFrame.value = [minX, minZ, 1 / Math.max(1e-3, maxX - minX), 1 / Math.max(1e-3, maxZ - minZ)];
    this.uniforms.houseWallMap.value = this.wallTex;
    this.uniforms.houseTrimMap.value = this.trimTex;
    this.uniforms.houseColorOn.value = spec.ironRails ? 2 : 1;
  }

  private async load(spec: HouseColorSpec): Promise<void> {
    const url = cityFileUrl(spec.city, "house-colors.json");
    if (!url || typeof fetch !== "function") { this.failed = true; return; }
    const generation = this.generation, cancelled = (): boolean => generation !== this.generation;
    let wall: Texture | null | undefined, trim: Texture | null | undefined;
    this.loading = true;
    try {
      const response = await fetch(url);
      if (!response.ok) throw Error("HTTP " + response.status);
      const payload = await response.json() as HouseColorsPayload;
      if (cancelled()) return;
      const order = await decodeSteps(orderedHousePolygons(spec.polygons()), cancelled, "houseAtlas");
      if (!order) return;
      wall = await decodeSteps(rasterizeAtlas(spec, order, decodeRgbBase64(payload.wall), WALL_SIZE), cancelled, "houseAtlas");
      if (!wall || cancelled()) return;
      // Iron rails follow the wall. Their buildings do not use a separate trim map.
      if (!spec.ironRails) trim = await decodeSteps(rasterizeAtlas(spec, order, decodeRgbBase64(payload.trim), TRIM_SIZE), cancelled, "houseAtlas");
      if (cancelled()) return;
      if (!spec.ironRails && !trim) { this.failed = true; return; }
      this.wallTex = wall;
      this.trimTex = trim ?? null;
      wall = trim = null;
      this.show(spec);
    } catch {
      if (!cancelled()) this.failed = true;
    } finally {
      wall?.dispose();
      trim?.dispose();
      if (!cancelled()) {
        this.loading = false;
        this.failed ||= !this.wallTex;
      }
    }
  }
}
