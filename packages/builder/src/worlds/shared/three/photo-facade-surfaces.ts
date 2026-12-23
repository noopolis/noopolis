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
  failures: number;
  retryAt: number;
}

// How long after its first and its second failure a picture is asked for again, in milliseconds; after a third, never.
const RETRY_AFTER = [5_000, 30_000];

export class PhotoFacadeSurfaces {
  private readonly placeholder: DataTexture;
  private readonly zones = new Map<string, ZoneEntry>();
  private untexturedMat: RawShaderMaterial | null = null;
  private spec: PhotoFacadeAtlasSpec | null = null;
  private ready: Set<string> | null = null;
  private disposed = false;

  constructor() {
    this.placeholder = new DataTexture(new Uint8Array([0, 0, 0, 0]), 1, 1, RGBAFormat, UnsignedByteType);
    this.placeholder.needsUpdate = true;
  }

  /** Registers the active city's photo facade atlas directory; frees the textures and materials of the city before.
   *  `ready` holds, from here on, the zones whose picture is on the graphics card. */
  configure(spec: PhotoFacadeAtlasSpec | null, ready: Set<string> | null = null): void {
    if (this.spec?.city !== spec?.city || this.spec?.baseUrl !== spec?.baseUrl) this.clearZones();
    this.spec = spec;
    if (this.ready === ready) return;
    this.ready = ready;
    for (const [zone, entry] of this.zones) if (entry.texture) ready?.add(zone);
  }

  /** The shader material of a zone's photo walls (or of its `plain` ones: sides, backs, caps), or null while its picture is
   *  not on the graphics card. Asks for the picture that suits the distance. */
  materialFor(
    zone: string,
    plain: boolean,
    renderer: WebGLRenderer,
    sharedUniforms: Readonly<Record<string, { value: unknown }>>,
    wantFull = true,
  ): RawShaderMaterial | null {
    const targetTier: "phone" | "full" = !wantFull || qualityProfile().tier === "low" ? "phone" : "full";
    let entry = this.zones.get(zone);
    if (!entry) this.zones.set(zone, (entry = { texture: null, material: null, tier: "none", loadingTier: "none", failures: 0, retryAt: 0 }));
    const wants = entry.loadingTier === "none" && (entry.tier === "none" || (targetTier === "full" && entry.tier === "phone"));
    if (wants && entry.failures <= RETRY_AFTER.length && performance.now() >= entry.retryAt) this.startLoad(zone, entry, targetTier, renderer);
    if (!entry.texture) return null;
    if (plain) return (this.untexturedMat ??= this.makeMaterial(this.placeholder, sharedUniforms));
    return (entry.material ??= this.makeMaterial(entry.texture, sharedUniforms));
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
    for (const e of this.zones.values()) {
      disposeBitmapTexture(e.texture);
      e.material?.dispose();
    }
    this.zones.clear();
    this.ready?.clear();
  }

  private makeMaterial(
    texture: Texture,
    sharedUniforms: Readonly<Record<string, { value: unknown }>>,
  ): RawShaderMaterial {
    return new RawShaderMaterial({
      vertexShader: photoFacadeVertexShader,
      fragmentShader: photoFacadeFragmentShader,
      glslVersion: GLSL3,
      uniforms: {
        ...sharedUniforms,
        photoAtlas: { value: texture },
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

  private startLoad(zone: string, entry: ZoneEntry, tier: "phone" | "full", renderer: WebGLRenderer): void {
    const info = this.spec?.atlases.get(zone);
    if (!info || !this.spec?.baseUrl || typeof fetch !== "function" || typeof createImageBitmap !== "function") {
      entry.failures = Infinity;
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
        if (this.disposed || this.zones.get(zone) !== entry) {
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
        renderer.initTexture(tex);
        disposeBitmapTexture(entry.texture);
        entry.texture = tex;
        entry.tier = tier;
        if (entry.material) entry.material.uniforms["photoAtlas"]!.value = tex;
        this.ready?.add(zone);
      })
      .catch(() => {
        entry.retryAt = performance.now() + (RETRY_AFTER[entry.failures++] ?? 0);
      })
      .finally(() => {
        entry.loadingTier = "none";
      });
  }
}
