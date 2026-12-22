// Lazily fetches and manages per-zone WebP textures for real-photo house facades (Detailed look only).
// Loads only the spatial zones visible near the camera, uses half-res _sm.webp on phones or mid/overview distances
// (seamlessly upgrading to full-res desktop WebP as the camera moves close), and disposes every GPU texture cleanly.
import {
  ClampToEdgeWrapping, DataTexture, DoubleSide, GLSL3, LessEqualDepth, LinearFilter, LinearMipmapLinearFilter,
  NoBlending, NoColorSpace, RawShaderMaterial, RGBAFormat, Texture, UnsignedByteType,
  type WebGLRenderer,
} from "three";
import { photoFacadeFragmentShader, photoFacadeVertexShader } from "./photo-facade-shader.ts";
import type { PhotoFacadeAtlasSpec } from "./photo-facade-types.ts";
import { qualityProfile } from "./quality.ts";

function disposeBitmapTexture(texture: Texture | null): void {
  if (!texture) return;
  const img = texture.image as { close?: () => void } | undefined;
  img?.close?.();
  texture.dispose();
}

interface ZoneEntry {
  texture: Texture | null;
  material: RawShaderMaterial | null;
  tier: "none" | "phone" | "full";
  loadingTier: "none" | "phone" | "full";
  failed: boolean;
}

export class PhotoFacadeSurfaces {
  private readonly placeholder: DataTexture;
  private readonly zones = new Map<string, ZoneEntry>();
  private untexturedMat: RawShaderMaterial | null = null;
  private spec: PhotoFacadeAtlasSpec | null = null;
  private disposed = false;

  constructor() {
    this.placeholder = new DataTexture(new Uint8Array([0, 0, 0, 0]), 1, 1, RGBAFormat, UnsignedByteType);
    this.placeholder.needsUpdate = true;
  }

  /** Registers the active city's photo facade atlas directory; clears prior city textures and returns disposed material UUIDs. */
  configure(spec: PhotoFacadeAtlasSpec | null): readonly string[] {
    if (this.spec?.city === spec?.city && this.spec?.baseUrl === spec?.baseUrl) return [];
    const removed = this.clearZones();
    this.spec = spec;
    return removed;
  }

  /** Returns the shader material for a spatial zone (or "" for side/rear/3D relief) and kicks off distance-appropriate WebP load. */
  materialFor(
    zone: string,
    renderer: WebGLRenderer,
    sharedUniforms: Readonly<Record<string, { value: unknown }>>,
    wantFull = true,
  ): RawShaderMaterial {
    if (!zone) {
      return (this.untexturedMat ??= this.makeMaterial(this.placeholder, 0, sharedUniforms));
    }
    const targetTier: "phone" | "full" = !wantFull || qualityProfile().tier === "low" ? "phone" : "full";
    let entry = this.zones.get(zone);
    if (!entry) {
      entry = { texture: null, material: null, tier: "none", loadingTier: "none", failed: false };
      this.zones.set(zone, entry);
      this.startLoad(zone, entry, targetTier, renderer);
    } else if (
      targetTier === "full" && entry.tier !== "full" && entry.loadingTier !== "full" && !entry.failed
    ) {
      this.startLoad(zone, entry, "full", renderer);
    }
    entry.material ??= this.makeMaterial(entry.texture ?? this.placeholder, entry.texture ? 1 : 0, sharedUniforms);
    return entry.material;
  }

  pending(): boolean {
    for (const e of this.zones.values()) if (e.loadingTier !== "none") return true;
    return false;
  }

  dispose(): void {
    this.disposed = true;
    this.clearZones();
    this.untexturedMat?.dispose();
    this.untexturedMat = null;
    this.placeholder.dispose();
  }

  private clearZones(): string[] {
    const removed: string[] = [];
    for (const e of this.zones.values()) {
      disposeBitmapTexture(e.texture);
      if (e.material) { removed.push(e.material.uuid); e.material.dispose(); }
    }
    this.zones.clear();
    return removed;
  }

  private makeMaterial(
    texture: Texture,
    ready: number,
    sharedUniforms: Readonly<Record<string, { value: unknown }>>,
  ): RawShaderMaterial {
    return new RawShaderMaterial({
      vertexShader: photoFacadeVertexShader,
      fragmentShader: photoFacadeFragmentShader,
      glslVersion: GLSL3,
      uniforms: {
        ...sharedUniforms,
        photoAtlas: { value: texture },
        photoAtlasReady: { value: ready },
        opacity: { value: 1 },
        lodFade: { value: 1 },
        cutHeight: { value: 1e9 },
      },
      side: DoubleSide,
      depthFunc: LessEqualDepth,
      depthWrite: true,
      transparent: false,
      blending: NoBlending,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
  }

  private startLoad(zone: string, entry: ZoneEntry, tier: "phone" | "full", renderer: WebGLRenderer): void {
    const info = this.spec?.atlases.get(zone);
    if (!info || !this.spec?.baseUrl || typeof fetch !== "function" || typeof createImageBitmap !== "function") {
      entry.failed = true;
      return;
    }
    const url = this.spec.baseUrl + (tier === "phone" ? info.phoneFile : info.file);
    entry.loadingTier = tier;
    void fetch(url)
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
        return res.blob();
      })
      .then((blob) => createImageBitmap(blob, { imageOrientation: "flipY", premultiplyAlpha: "none" }))
      .then((bitmap) => {
        if (this.disposed || this.zones.get(zone) !== entry || (entry.tier === "full" && tier === "phone")) {
          bitmap.close();
          return;
        }
        const tex = new Texture(bitmap);
        tex.colorSpace = NoColorSpace;
        tex.wrapS = ClampToEdgeWrapping;
        tex.wrapT = ClampToEdgeWrapping;
        tex.magFilter = LinearFilter;
        tex.minFilter = LinearMipmapLinearFilter;
        tex.anisotropy = Math.min(4, renderer.capabilities.getMaxAnisotropy());
        tex.generateMipmaps = true;
        tex.needsUpdate = true;
        disposeBitmapTexture(entry.texture);
        entry.texture = tex;
        entry.tier = tier;
        if (entry.material) {
          entry.material.uniforms["photoAtlas"]!.value = tex;
          entry.material.uniforms["photoAtlasReady"]!.value = 1;
        }
      })
      .catch(() => {
        if (entry.tier === "none") entry.failed = true;
      })
      .finally(() => {
        if (entry.loadingTier === tier) entry.loadingTier = "none";
      });
  }
}
