import type { BackdropDraw, TileDraw, Span } from "./scene-frame.ts";
import type { ShadowCaster } from "./sun-shadow-pass.ts";
import type { TileOrder } from "./tile-order.ts";
import type { TileOcclusion } from "./tile-occlusion.ts";
import { around, type VertexRanges } from "./vertex-ranges.ts";
import type { SceneMaterials } from "./scene-material.ts";
import type { MapTile } from "./map-tile.ts";
export { paintingLayout } from "./painting-shader.ts";
// Small pieces the scene renderer shares: the night light texture and objects drawn exactly as placed.
import { ClampToEdgeWrapping, DataTexture, LinearFilter, RGBAFormat, UnsignedByteType, type BufferGeometry, type Camera, type Material, type Matrix4, type Object3D, Scene, type WebGLRenderer } from "three";
import type { LightMap } from "./map-tiles.ts";
import { LampFieldTexture } from "./lamp-field-texture.ts";

// Lamps that came in later laid into the night light a frame.
const LATE_LAMPS = 12;
// Texels of the night light uploaded a frame (about 1 MB).
export const LIGHT_BAND = 1 << 18;

export function lightTexture({ data, width, height }: LightMap): DataTexture {
  const texture = new DataTexture(data, width, height, RGBAFormat, UnsignedByteType);
  texture.magFilter = texture.minFilter = LinearFilter;
  texture.wrapS = texture.wrapT = ClampToEdgeWrapping;
  texture.generateMipmaps = false;
  texture.unpackAlignment = 4;
  return texture;
}
export function fresh<T extends Object3D>(object: T): T {
  object.frustumCulled = false;
  object.matrixAutoUpdate = false;
  return object;
}

export class NightLight {
  private readonly lamps = new LampFieldTexture();
  private light: { map: LightMap; texture: DataTexture; rows: number; laid: number; late: boolean } | null = null;

  pending(): boolean {
    const { light } = this;
    return this.lamps.pending() || !!light && !light.texture.updateRanges.length
      && (light.rows < light.map.height || light.late && light.laid < (light.map.lamps?.later().length ?? 0));
  }

  dispose(): void {
    this.lamps.dispose();
    this.light?.texture.dispose();
    this.light = null;
  }

  // The baked night light, uploaded once per map, a band of rows a frame: the whole map (some 16 MB) in one upload is
  // a long task. A band goes up once the one before it has (the texture is only uploaded in frames that sample it).
  // The Detailed look lights its walls by the field of single lamps too, and by lamps that only it has.
  apply(materials: SceneMaterials, map: LightMap | null | undefined, detailed = false, night = false): void {
    let light = this.light;
    if (light?.map !== map) {
      light?.texture.dispose();
      light = map ? { map, texture: lightTexture(map), rows: 0, laid: 0, late: false } : null;
    }
    if (light && light.rows < light.map.height && !light.texture.updateRanges.length) {
      const { width, height } = light.map, end = Math.min(height, light.rows + Math.max(1, Math.floor(LIGHT_BAND / width)));
      // One range a row: an update range never spans rows.
      for (let row = light.rows; row < end; row++) light.texture.addUpdateRange(row * width * 4, width * 4);
      light.rows = end;
      light.texture.needsUpdate = true;
    }
    this.light = light;
    const lamps = detailed && night && light ? this.lamps.of(light.map) : undefined;
    if (light) this.layLate(light, detailed, night);
    materials.lightWith(light && { texture: light.texture, frame: light.map.frame, floor: light.map.floor, sources: light.map.sources, lamps,
      ...(light.map.accent && { accent: light.map.accent }) });
  }

  // The pools of the lamps that came in later go into a copy of the baked light, which the other looks never see.
  private layLate(light: NonNullable<NightLight["light"]>, detailed: boolean, night: boolean): void {
    const { map, texture } = light;
    if (light.laid && !detailed) {
      texture.image.data = map.data;
      texture.clearUpdateRanges();
      texture.needsUpdate = true;
      light.laid = 0;
    }
    light.late = detailed && night;
    const lamps = light.late ? map.lamps?.later().slice(light.laid, light.laid + LATE_LAMPS) : undefined;
    if (!lamps?.length || light.rows < map.height || texture.updateRanges.length) return;
    if (!light.laid) texture.image.data = map.data.slice();
    for (const [start, count] of map.lamps!.lay(texture.image.data as Uint8Array, lamps)) texture.addUpdateRange(start, count);
    texture.needsUpdate = true;
    light.laid += lamps.length;
  }
}

export type TileRanges = [VertexRanges, VertexRanges | null, VertexRanges | null, VertexRanges | null, VertexRanges | null];

/** Lazily prepares painting atlases and emits opaque fresco/mosaic and alpha-blended inscription passes for visible tiles. */
export function paintTilePaintings(
  renderer: WebGLRenderer,
  backdrop: BackdropDraw,
  tiles: ReadonlyMap<MapTile, TileRanges | null>,
  materials: SceneMaterials,
  emit: (geometry: BufferGeometry, material: Material) => void,
): void {
  let opaqueMat: ReturnType<SceneMaterials["painting"]> | null = null;
  let decalMat: ReturnType<SceneMaterials["painting"]> | null = null;
  let ensuredArt = false, ensuredText = false;
  const ensure = (needsArt: boolean): void => {
    if (!backdrop.paintings) return;
    if (needsArt ? ensuredArt : ensuredText) return;
    if (needsArt) ensuredArt = ensuredText = true;
    else ensuredText = true;
    materials.ensurePaintings(renderer, backdrop.paintings, needsArt);
  };
  for (const { tile, fade = 1 } of backdrop.tiles) {
    if (!fade || !tile.paintings) continue;
    const ranges = tiles.get(tile)?.[3];
    if (!ranges) continue;
    ensure(true);
    opaqueMat ??= materials.painting(false);
    emit(ranges.range(0, tile.paintings), materials.faded(opaqueMat, fade));
  }
  for (const { tile, fade = 1 } of backdrop.tiles) {
    if (!fade || !tile.decals) continue;
    const ranges = tiles.get(tile)?.[4];
    if (!ranges) continue;
    ensure(false);
    decalMat ??= materials.painting(true);
    emit(ranges.range(0, tile.decals), materials.faded(decalMat, fade));
  }
}

/** Adds off-screen shadow-casting spans of a culled base layer to the sun shadow caster list. */
export function castLayerSpans(parts: readonly BufferGeometry[], casters: ShadowCaster[]): void {
  for (const geometry of parts) casters.push({ geometry, instanced: false });
}

/** Compact signature of a layer's visible + shadow-only spans so shadow maps update when culled districts shift. */
export function layerSpanSig(spans: readonly Span[] | undefined, shadowSpans: readonly Span[] | undefined): number {
  let h = 0;
  for (const [a, b] of spans ?? []) h = (((h * 31 + a) | 0) * 31 + b) | 0;
  for (const [a, b] of shadowSpans ?? []) h = (((h * 31 + a) | 0) * 31 + b) | 0;
  return h;
}

// A building tile outside the camera needs only the solid spans in the depth pass.
export function castTile(draw: TileDraw, [plain, walls]: TileRanges,
  visibility: TileOcclusion, casters: ShadowCaster[]): void {
  for (const geometry of around(plain, draw.tile.flats, draw.flats))
    casters.push({ geometry, instanced: false, bounds: visibility.casterBounds(draw.tile, "flat") });
  if (walls) for (const geometry of around(walls, draw.tile.facades, draw.facades))
    casters.push({ geometry, instanced: false, bounds: visibility.casterBounds(draw.tile, "wall") });
}

interface LandmarkPass {
  readonly active: boolean;
  landmarks(tile: TileDraw["tile"], ranges: VertexRanges, emit: (geometry: BufferGeometry, material: Material) => void): readonly Span[];
}

// Keep the full set of shadow casters, even when only part of a building
// draws in the camera pass. Share a single geometry for the common case.
export function paintTile(
  draw: TileDraw, ranges: VertexRanges, spans: readonly Span[], material: Material, kind: "flat" | "wall",
  visibility: TileOcclusion, casters: ShadowCaster[] | null,
  emit: (geometry: BufferGeometry, material: Material, line?: boolean, place?: Matrix4) => void, ghost: Matrix4 | null,
  far?: LandmarkPass, order?: TileOrder, reflect?: (geometry: BufferGeometry, material: Material) => void,
): void {
  const count = kind === "flat" ? draw.tile.flats : draw.tile.facades;
  if (!count) return;
  if (ghost) {
    for (const [from, to] of spans) emit(ranges.range(from, to - from), material, false, ghost);
    return;
  }
  // Cards replace the camera pass only. Keep the entire landmark for shadows.
  const visible = far?.active && draw.tile.landmarks.length && !spans.length && !draw.sections?.length && (draw.fade ?? 1) === 1
    ? far.landmarks(draw.tile, ranges, emit) : spans;
  const holes = visibility.active ? visibility.holes(draw, kind, visible) : visible;
  const bounds = visibility.casterBounds(draw.tile, kind);
  if (!spans.length && !holes.length) {
    const geometry = ranges.range(0, count);
    if (casters) casters.push({ geometry, instanced: false, bounds });
    reflect?.(geometry, material);
    if (order) order.wall(geometry, material, bounds);
    else emit(geometry, material);
    return;
  }
  const parts = around(ranges, count, spans);
  for (const geometry of parts) {
    if (casters) casters.push({ geometry, instanced: false, bounds });
    reflect?.(geometry, material);
  }
  for (const part of holes === spans ? parts : around(ranges, count, holes)) {
    if (order) order.wall(part, material, bounds);
    else emit(part, material);
  }
}

/** Reuses one empty draw scene to upload a mesh or prime its shader without changing the displayed frame. */
export function prepareObject(renderer: WebGLRenderer, camera: Camera): (object: Object3D) => void {
  const probe = new Scene();
  return object => {
    const scissor = renderer.getScissorTest();
    probe.add(object);
    try {
      renderer.setScissorTest(true);
      renderer.setScissor(0, 0, 0, 0);
      renderer.render(probe, camera);
    } finally {
      renderer.setScissorTest(scissor);
      probe.remove(object);
    }
  };
}

// The lists are ordered, parentless leaves in world space. Attach each
// for one render without unlinking and reparenting every leaf.
export function renderList(renderer: WebGLRenderer, camera: Camera, scene: Scene, objects: Object3D[]): void {
  const children = scene.children;
  scene.children = objects;
  try { renderer.render(scene, camera); } finally { scene.children = children; }
}
