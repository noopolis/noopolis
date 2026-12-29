// Lazily fetches and manages per-zone WebP textures for real-photo house facades (Detailed look only).
// Loads only the spatial zones visible near the camera, uses half-res _sm.webp on phones or mid/overview distances
// (seamlessly changing size as the camera moves), and frees the sheets the camera has left behind.
import {
  ClampToEdgeWrapping, DoubleSide, GLSL3, LessEqualDepth, LinearFilter, LinearMipmapLinearFilter,
  NoBlending, NoColorSpace, RawShaderMaterial, Texture,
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
  // The picture as every material of the zone reads it, and those materials: by day, and by night (NIGHT_LAMPS).
  readonly atlas: { value: Texture | null };
  readonly materials: Map<boolean, RawShaderMaterial>;
  tier: PhotoFacadeTier;
  loadingTier: PhotoFacadeTier;
  /** The size asked for last; a picture of another size that arrives late is thrown away. */
  want: PhotoFacadeTier;
  failures: number;
  retryAt: number;
}

// How long after its first and its second failure a picture is asked for again, in milliseconds; after a third, never.
const RETRY_AFTER = [5_000, 30_000];

export class PhotoFacadeSurfaces {
  private readonly zones = new Map<string, ZoneEntry>();
  private spec: PhotoFacadeAtlasSpec | null = null;
  private ready: Set<string> | null = null;
  private disposed = false;

  /** Registers the active city's photo facade atlas directory; frees the textures and materials of the city before.
   *  `ready` holds, from here on, the zones whose picture is on the graphics card. */
  configure(spec: PhotoFacadeAtlasSpec | null, ready: Set<string> | null = null): void {
    if (this.spec?.city !== spec?.city || this.spec?.baseUrl !== spec?.baseUrl) this.clearZones();
    this.spec = spec;
    if (this.ready === ready) return;
    this.ready = ready;
    for (const [zone, entry] of this.zones) if (entry.texture) ready?.add(zone);
  }

  /** The shader material of a zone's photo walls, or null while its picture is not on the graphics card. Asks for the picture that suits the distance. */
  materialFor(
    zone: string,
    renderer: WebGLRenderer,
    sharedUniforms: Readonly<Record<string, { value: unknown }>>,
    wantFull = true,
    night = false,
  ): RawShaderMaterial | null {
    const want = !wantFull || qualityProfile().tier === "low" ? "phone" : "full";
    let entry = this.zones.get(zone);
    if (!entry) this.zones.set(zone, (entry = { texture: null, atlas: { value: null }, materials: new Map(), tier: "none", loadingTier: "none", want, failures: 0, retryAt: 0 }));
    entry.want = want;
    if (entry.tier !== want && entry.loadingTier === "none" && entry.failures <= RETRY_AFTER.length && performance.now() >= entry.retryAt) this.startLoad(zone, entry, want, renderer);
    if (!entry.texture) return null;
    let material = entry.materials.get(night);
    if (!material) entry.materials.set(night, (material = this.makeMaterial(entry.atlas, sharedUniforms, night)));
    return material;
  }

  /** Plans the sheets around a place on the map and frees those that are too far away now. */
  keep(at: readonly [number, number], sharp: boolean): ReadonlyMap<string, PhotoFacadeTier> {
    const limits = qualityProfile().tier === "low" ? PHONE_FACADES : DESKTOP_FACADES;
    const plan = planPhotoFacades(this.spec?.atlases ?? new Map(), at, (zone) => this.zones.get(zone)?.want ?? "none", sharp ? limits : { ...limits, near: 0 });
    for (const [zone, entry] of this.zones) if (plan.get(zone) === "none") {
      this.free(entry);
      this.zones.delete(zone);
      this.ready?.delete(zone);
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
  }

  private clearZones(): void {
    for (const e of this.zones.values()) this.free(e);
    this.zones.clear();
    this.ready?.clear();
  }

  private free(entry: ZoneEntry): void {
    disposeBitmapTexture(entry.texture);
    for (const material of entry.materials.values()) material.dispose();
  }

  private makeMaterial(
    photoAtlas: { value: Texture | null },
    sharedUniforms: Readonly<Record<string, { value: unknown }>>,
    night: boolean,
  ): RawShaderMaterial {
    return new RawShaderMaterial({
      vertexShader: photoFacadeVertexShader,
      fragmentShader: photoFacadeFragmentShader,
      glslVersion: GLSL3,
      ...(night && { defines: { NIGHT_LAMPS: 1 } }),
      uniforms: {
        ...sharedUniforms,
        photoAtlas,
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
        renderer.initTexture(tex);
        disposeBitmapTexture(entry.texture);
        entry.texture = entry.atlas.value = tex;
        entry.tier = tier;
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
