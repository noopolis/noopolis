// Lazily fetches and manages per-zone WebP textures for real-photo house facades (Detailed look only).
// Loads only the spatial zones visible near the camera, uses half-res _sm.webp on phones or mid/overview distances
// (seamlessly changing size as the camera moves), and frees the sheets the camera has left behind.
import {
  ClampToEdgeWrapping, DataTexture, DoubleSide, GLSL3, LessEqualDepth, LinearFilter, LinearMipmapLinearFilter,
  NoBlending, NoColorSpace, RawShaderMaterial, RGBAFormat, Texture, UnsignedByteType,
  type WebGLRenderer,
} from "three";
import { photoFacadeFragmentShader, photoFacadeVertexShader } from "./photo-facade-shader.ts";
import { DESKTOP_FACADES, PHONE_FACADES, planPhotoFacades, type PhotoFacadeTier } from "./photo-facade-plan.ts";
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
  tier: PhotoFacadeTier;
  loadingTier: PhotoFacadeTier;
  /** The size asked for last; a picture of another size that arrives late is thrown away. */
  want: PhotoFacadeTier;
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

  /** Registers the active city's photo facade atlas directory; frees the textures and materials of the city before. */
  configure(spec: PhotoFacadeAtlasSpec | null): void {
    if (this.spec?.city === spec?.city && this.spec?.baseUrl === spec?.baseUrl) return;
    this.clearZones();
    this.spec = spec;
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
    const want = !wantFull || qualityProfile().tier === "low" ? "phone" : "full";
    let entry = this.zones.get(zone);
    if (!entry) this.zones.set(zone, (entry = { texture: null, material: null, tier: "none", loadingTier: "none", want, failed: false }));
    entry.want = want;
    if (entry.tier !== want && entry.loadingTier !== want && !entry.failed) this.startLoad(zone, entry, want, renderer);
    entry.material ??= this.makeMaterial(entry.texture ?? this.placeholder, entry.texture ? 1 : 0, sharedUniforms);
    return entry.material;
  }

  /** Plans the sheets around a place on the map and frees those that are too far away now. */
  keep(at: readonly [number, number], sharp: boolean): ReadonlyMap<string, PhotoFacadeTier> {
    const limits = qualityProfile().tier === "low" ? PHONE_FACADES : DESKTOP_FACADES;
    const plan = planPhotoFacades(this.spec?.atlases ?? new Map(), at, (zone) => this.zones.get(zone)?.want ?? "none", sharp ? limits : { ...limits, near: 0 });
    for (const [zone, entry] of this.zones) if (plan.get(zone) === "none") {
      this.free(entry);
      this.zones.delete(zone);
    }
    return plan;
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

  private clearZones(): void {
    for (const e of this.zones.values()) this.free(e);
    this.zones.clear();
  }

  private free(entry: ZoneEntry): void {
    disposeBitmapTexture(entry.texture);
    entry.material?.dispose();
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
      // None by slope: it would pull jambs and cheeks, often seen edge on, through the photo as dots and dashes.
      polygonOffsetFactor: 0,
      polygonOffsetUnits: -1,
    });
  }

  private startLoad(zone: string, entry: ZoneEntry, tier: Exclude<PhotoFacadeTier, "none">, renderer: WebGLRenderer): void {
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
        if (this.disposed || this.zones.get(zone) !== entry || (entry.texture && entry.want !== tier)) {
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
