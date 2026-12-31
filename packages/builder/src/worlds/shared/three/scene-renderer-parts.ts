import type { DistrictDraw, Vertices, BackdropDraw, LayerDraw, SceneFrame, Span, TileDraw } from "./scene-frame.ts";
import type { ShadowCaster } from "./sun-shadow-pass.ts";
import type { TileOrder } from "./tile-order.ts";
import type { TileOcclusion } from "./tile-occlusion.ts";
import { around, VertexRanges, type VertexLayout } from "./vertex-ranges.ts";
import type { SceneMaterials } from "./scene-material.ts";
import type { MapTile } from "./map-tile.ts";
export { paintingLayout } from "./painting-shader.ts";
export { photoFacadeLayout } from "./photo-facade-shader.ts";
import { photoFacadeFragmentShader, photoFacadeLayout, photoFacadeVertexShader } from "./photo-facade-shader.ts";
// Small pieces the scene renderer shares: the night light texture and objects drawn exactly as placed.
import { ClampToEdgeWrapping, DataTexture, GLSL3, LinearFilter, RawShaderMaterial, RGBAFormat, UnsignedByteType, type BufferGeometry, type Camera, type Material, Matrix4, type Object3D, Scene, Texture, type WebGLRenderer } from "three";
import type { LightMap } from "./map-tiles.ts";
import { automaticPhone } from "./quality.ts";
import { LampFieldTexture } from "./lamp-field-texture.ts";
import type { LightTexture } from "./lamp-field.ts";
import { facadeLayout } from "./facade-shader.ts";
import { groundLayout, terrainGroundLayout } from "./ground-shader.ts";

export const modelLayout: VertexLayout = [["position", 3], ["color", 3]];

// Lamps that came in later laid into the night light a frame.
const LATE_LAMPS = 4;
// Frames between the first draws of two night programs, each of which holds the card for 0.2 to 0.5 s. A jump into the night
// (glow) skips them: there the light changes at once, and a held frame shows less than walls without their lamps.
const WARM_GAP = 20, JUMP_GLOW = 0.5;
// Frames of daylight after which a lamp-lit city links its night programs, so that a jump need not wait for them.
const DAY_FRAMES = 90;
// Texels of the night light uploaded a frame (about 1 MB).
export const LIGHT_BAND = 1 << 18;

const NO_LIGHT = { data: new Uint8Array(4), width: 1, height: 1 };

export function lightTexture({ data, width, height }: Pick<LightMap, "data" | "width" | "height">): DataTexture {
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
  private light: { map: LightMap; texture: DataTexture; rows: number; laid: number; late: boolean; resting: boolean } | null = null;
  // The night programs of the Detailed look, and the field that waits for them.
  private programs: "none" | "linking" | "warming" | "linked" = "none";
  private readonly probes: { material: Material; ranges: VertexRanges; drawn: boolean }[] = [];
  private wait = 0;
  private waiting: LightTexture["lamps"];
  private stand: Texture | null = null;
  private photo: Material | null = null;
  // Whether the night came at once (a jump, a page opened at night) and not through a dusk.
  private jumped = false;
  private dark = false;
  private days = 0;

  pending(): boolean {
    const { light } = this;
    if (!light) return false;
    // The lamps' field waits, half done, while a day or another look draws: only frames that ask for it count it as work.
    const free = !light.texture.updateRanges.length;
    return light.late && (this.lamps.pending() || this.programs === "linking" || this.programs === "warming") || free && (light.rows < light.map.height || light.late && light.laid < (light.map.lamps?.later().length ?? 0));
  }

  dispose(): void {
    this.lamps.dispose();
    this.photo?.dispose();
    for (const { ranges } of this.probes) ranges.release();
    this.light?.texture.dispose();
    this.light = null;
  }

  // The baked night light, uploaded once per map, a band of rows a frame: the whole map (some 16 MB) in one upload is
  // a long task. A band goes up once the one before it has (the texture is only uploaded in frames that sample it).
  // The Detailed look lights its walls by the field of single lamps too, and by lamps that only it has.
  apply(materials: SceneMaterials, source: LightMap | null | undefined, detailed = false, night = false, glow = 0): void {
    const lit = detailed && night;
    if (lit && !this.dark) this.jumped = glow > JUMP_GLOW;
    this.dark = lit;
    const map = source && lit ? this.lamps.light(source, this.jumped) : source;
    let light = this.light;
    const resting = !night && automaticPhone(); // By day nothing reads the map: a phone keeps its memory for what it shows.
    if (light?.map !== map || light && light.resting !== resting) {
      light?.texture.dispose();
      light = map ? { map, texture: lightTexture(resting ? NO_LIGHT : map), rows: resting ? map.height : 0, laid: 0, late: false, resting } : null;
      if (light && resting) light.texture.needsUpdate = true;
    }
    if (light && light.rows < light.map.height && !light.texture.updateRanges.length) {
      const { width, height } = light.map, end = Math.min(height, light.rows + Math.max(1, Math.floor(LIGHT_BAND / width)));
      // One range a row: an update range never spans rows.
      for (let row = light.rows; row < end; row++) light.texture.addUpdateRange(row * width * 4, width * 4);
      light.rows = end;
      light.texture.needsUpdate = true;
    }
    this.light = light;
    const lamps = lit && source ? this.lamps.of(source, this.jumped) : undefined;
    if (light) this.layLate(light, detailed, night);
    // The programs link while the field is still worked out: they only need to know that there will be one.
    const early = !lit && detailed && !!source?.lamp && ++this.days > DAY_FRAMES;
    this.waiting = this.programs === "none" && (lit || early) && source?.lamps ? lamps ?? { texture: (this.stand ??= new Texture()), frame: [0, 0, 1, 1] } : undefined;
    this.give(materials, this.programs === "linked" ? lamps : undefined);
  }

  // Links the night programs beside the frames. Then, at dusk, each draws one triangle without a size, with
  // frames between them: the card builds the second part of a program at its first draw, for that vertex layout and target.
  // The walls take the lamps' light only after the last of them. Called when the frame is laid out.
  link(materials: SceneMaterials, backdrop: Pick<BackdropDraw, "hasTerrain" | "horizon" | "sunken" | "photoFacades">, compile: (list: readonly Material[]) => Promise<unknown>, draw: (geometry: BufferGeometry, material: Material) => void): void {
    if (this.programs === "warming" && this.light?.late && --this.wait < 0) {
      const probe = this.jumped ? undefined : this.probes.find(({ drawn }) => !drawn);
      if (probe) {
        draw(probe.ranges.range(0, 3), probe.material);
        probe.drawn = true;
        this.wait = WARM_GAP;
      } else {
        for (const { ranges } of this.probes.splice(0)) ranges.release();
        this.programs = "linked";
      }
    }
    if (!this.waiting) return;
    this.programs = "linking";
    this.give(materials, this.waiting);
    const add = (layout: VertexLayout, ...list: readonly Material[]): void => {
      for (const material of list) {
        const ranges = new VertexRanges(layout);
        ranges.load(new Float32Array(3 * layout.reduce((sum, [, size]) => sum + size, 0)));
        this.probes.push({ material, ranges, drawn: false });
      }
    };
    add(modelLayout, materials.model(false, "solid"));
    add(facadeLayout, materials.facade(false, true), materials.facade(false, true, true));
    if (!backdrop.hasTerrain) add(groundLayout, materials.ground(true), ...(backdrop.sunken ? [materials.groundSunken(true)] : []));
    if (backdrop.hasTerrain || backdrop.horizon) add(terrainGroundLayout, materials.groundTerrain(true));
    if (backdrop.photoFacades) add(photoFacadeLayout, this.photo = new RawShaderMaterial({
      vertexShader: photoFacadeVertexShader, fragmentShader: photoFacadeFragmentShader, glslVersion: GLSL3, defines: { NIGHT_LAMPS: 1 },
    }));
    this.give(materials, undefined);
    const done = (): void => { this.programs = "warming"; };
    void compile(this.probes.map(({ material }) => material)).then(done, done);
  }

  private give(materials: SceneMaterials, lamps: LightTexture["lamps"]): void {
    const { light } = this;
    materials.lightWith(light && { texture: light.texture, frame: light.map.frame, floor: light.map.floor, sources: light.map.sources, lamps,
      ...(light.map.accent && { accent: light.map.accent }), ...(light.map.lamp && { lamp: light.map.lamp }), ...(light.map.rise && { rise: light.map.rise }) });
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
    const lamps = light.late && !this.lamps.pending() ? map.lamps?.later().slice(light.laid, light.laid + LATE_LAMPS) : undefined;
    if (!lamps?.length || light.rows < map.height || texture.updateRanges.length) return;
    if (!light.laid) texture.image.data = map.data.slice();
    for (const [start, count] of map.lamps!.lay(texture.image.data as Uint8Array, lamps)) texture.addUpdateRange(start, count);
    texture.needsUpdate = true;
    light.laid += lamps.length;
  }
}

export type TileRanges = [
  VertexRanges, VertexRanges | null, VertexRanges | null, VertexRanges | null, VertexRanges | null,
  // The photo walls, in the order of the tile's `photoFacades`.
  readonly VertexRanges[] | null,
];

export function beginTileRanges(held: TileRanges): void {
  for (let i = 0; i < 5; i++) (held[i] as VertexRanges | null)?.begin();
  for (const ranges of held[5] ?? []) ranges.begin();
}

export function releaseTileRanges(held: TileRanges | null | undefined): void {
  if (!held) return;
  for (let i = 0; i < 5; i++) (held[i] as VertexRanges | null)?.release();
  for (const ranges of held[5] ?? []) ranges.release();
}

/** Draws the photo walls whose picture is there, without those of hidden houses (opened, or before an open floor), and asks for
 *  pictures by camera distance (near: full size, mid/overview: half size, far: freed). The built houses stand until then (view/backdrop-painter.ts). */
export function paintTilePhotoFacades(
  renderer: WebGLRenderer,
  view: SceneFrame["view"],
  backdrop: BackdropDraw,
  tiles: ReadonlyMap<MapTile, TileRanges | null>,
  materials: SceneMaterials,
  emit: (geometry: BufferGeometry, material: Material) => void,
  reflect?: (geometry: BufferGeometry, material: Material) => void,
  casters?: ShadowCaster[],
): void {
  if (!backdrop.photoFacades) {
    materials.configurePhotoFacades(null);
    return;
  }
  materials.configurePhotoFacades(backdrop.photoFacades, backdrop.photoReady);
  const eye = view.perspective?.eye;
  let refX = eye?.[0] ?? 0, refZ = eye?.[2] ?? 0, hasRef = !!eye;
  const eyeY = eye?.[1] ?? 0;
  if (!eye) {
    const { right: r, down: d, scale, ox, oy, w, h } = view;
    const r0 = r[0] ?? 0, r2 = r[2] ?? 0, d0 = d[0] ?? 0, d2 = d[2] ?? 0;
    const det = r0 * d2 - r2 * d0;
    if (Math.abs(det) > 1e-5 && scale > 0) {
      const rx = (w * 0.5 - ox) / scale, dy = (h * 0.5 - oy) / scale;
      refX = (rx * d2 - dy * r2) / det;
      refZ = (r0 * dy - d0 * rx) / det;
      hasRef = true;
    }
  }
  // Sharp sheets need a camera near the ground (or a close map view); far sheets leave the memory.
  const sharp = eye ? eyeY < 45 : view.scale >= 28;
  const plan = hasRef ? materials.keepPhotoFacades([refX, refZ], sharp) : null;
  for (const { tile, fade = 1 } of backdrop.tiles) {
    if (!fade || !tile.photoFacades.length) continue;
    const chunks = tiles.get(tile)?.[5];
    if (!chunks) continue;
    for (const [i, { zone, count, spans }] of tile.photoFacades.entries()) {
      const tier = plan?.get(zone) ?? "phone";
      if (tier === "none") continue;
      const base = materials.photoFacade(zone, renderer, tier === "full");
      if (!base) continue;
      const mat = materials.faded(base, fade), out = [...spans].flatMap(([building, span]) => backdrop.hidden?.has(building) ? [span] : []);
      for (const geo of around(chunks[i]!, count, out)) {
        emit(geo, mat);
        reflect?.(geo, mat);
        if (casters && fade >= 1) casters.push({ geometry: geo, instanced: false });
      }
    }
  }
}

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

/** The layers as the shadow maps know them: how many, and which models stand in them. */
export const layersSig = (layers: readonly LayerDraw[]): string => layers.reduce((sig, { version }) => (version === undefined ? sig : `${sig}.${version}`), String(layers.length));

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

export function districtPainter(materials: SceneMaterials, whole: (v: Vertices) => BufferGeometry,
  emit: (g: BufferGeometry, m: Material, line?: boolean) => void,
  emitTo: (list: Object3D[], g: BufferGeometry, m: Material, line: boolean, place: Matrix4) => void) {
  // The hovered district's wash blends over the ground, its line and every title draw solid.
  const titleFrame = new Matrix4(), titleFrames: Matrix4[] = [];
  return function districts({ highlight, titles }: DistrictDraw, titlesTarget: Object3D[]): void {
    if (highlight) { emit(whole(highlight.wash), materials.wash(highlight.alpha)); emit(whole(highlight.line), materials.model(false, "solid")); }
    titles.forEach((title, i) => {
      const place = (titleFrames[i] ??= titleFrame.clone()).fromArray(title.matrix), alpha = title.alpha ?? 1;
      for (const pass of alpha >= 1 ? ["solid"] as const : ["depth", "blend"] as const) {
        const material = materials.model(false, pass, alpha);
        emitTo(titlesTarget, whole(title.letters), material, false, place);
        if (title.accent) emitTo(titlesTarget, whole(title.accent), material, false, place);
      }
    });
  };
}
