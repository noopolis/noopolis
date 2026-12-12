// Draws a SceneFrame with three.js, in the frame's order: the backdrop's ground, layer by layer across all its tiles
// (each layer over the last whatever its depth: drawn top layer first, each pixel shaded once by the first surface
// that takes it), the backdrop's tiles (their walls through the facade shader) and its instanced trees, the base model, district outlines and titles, moving bodies, each cutaway section with the robots seated
// in it, the backdrop's ghosts (a hair toward the viewer, so they never fight the walls and ground they lie on), then the weather, all in the axis camera with one depth buffer. A backdrop tile is
// uploaded once and its arrays dropped; its buffers go when the frame hands the tile back, or on dispose.
// A section below full opacity lays down its depth first and then blends its colour once over exactly
// that depth, so a fading cover never shows its own trim through a wall.
import { BufferGeometry, LineSegments, Matrix4, Mesh, Scene, type DataTexture, type Material, type Object3D } from "three";
import { CanalSurface } from "./canal-surface.ts";
import { fresh, scissored, LIGHT_BAND, lightTexture } from "./scene-renderer-parts.ts";
import { sceneSurfacePoint } from "./scene-surface-point.ts";
import { AxisCamera, towardViewer, type AxisView, type Vec3 } from "./axis-camera.ts";
import { createSurface, type GpuMemory } from "./surface.ts";
import { AtmosphereDraws } from "./atmosphere-draws.ts";
import { SkyDraws } from "./sky-draws.ts";
import { SunShadowPass, type ShadowCaster } from "./sun-shadow-pass.ts";
import { BodyDraws } from "./body-draws.ts";
import { DotDraws } from "./dot-draws.ts";
import { TreeDraws } from "./tree-draws.ts";
import { TileProps } from "./tile-props.ts";
import type { BodyInstance, DistrictDraw, LayerDraw, SceneFrame, Span, SunkenWater, TileDraw, Vertices } from "./scene-frame.ts";
import type { LightMap, MapTile } from "./map-tiles.ts";
import { StoreySections } from "./storey-section.ts";
import { SceneMaterials, type ModelPass } from "./scene-material.ts";
import { around, VertexRanges, type VertexLayout } from "./vertex-ranges.ts";
import { GroundBatches } from "./ground-batches.ts";
import { facadeLayout } from "./facade-shader.ts";
import { groundLayout, terrainGroundFloats, terrainGroundLayout, topFirstGround } from "./ground-shader.ts";
import { celShadingFor, renderLook } from "../../core/index.ts";
import { LookPipeline } from "./look-pipeline.ts";
import { MoonDisc } from "./moon-disc.ts";
import { noteFrame } from "./quality.ts";

export interface SceneRenderer {
  paint(frame: SceneFrame): void;
  surfaceAt(view: AxisView, x: number, y: number): Vec3 | null;
  // Sizes the drawing buffer (CSS pixels and the pixel ratio) without drawing.
  prepare(width: number, height: number, ratio: number): void;
  // Compiles every program a frame may draw with; settles once they are linked. Where the browser links off the main
  // thread (KHR_parallel_shader_compile) no frame then waits on a link. Draws nothing.
  warm(): Promise<void>;
  // Reads a small batch of warmed programs' uniforms (each program's first use), drawing nothing; true once all are done.
  use(): boolean;
  // Puts a model's vertices on the GPU ahead of the first frame that draws it, drawing nothing on the canvas.
  upload(vertices: Vertices): void;
  // Whether the backdrop's night light is still going up to the GPU, a band of rows a frame: draw again while it is.
  uploading(): boolean;
  // GPU geometries and textures still held; zero after dispose.
  memory(): GpuMemory;
  dispose(): void;
}

const modelLayout = [["position", 3], ["color", 3]] as const;
// How far toward the viewer the ghosts draw, in units: their faces and contours lie exactly on the walls and ground
// of the solid city around them and would otherwise fight those for every pixel.
const GHOST_LIFT = 0.02;
// Frames a model may go undrawn before its buffers are released.
const keptFrames = 30;

// Null when the browser gives no WebGL context.
export function sceneRenderer(canvas: HTMLCanvasElement): SceneRenderer | null {
  const surface = createSurface(canvas);
  if (!surface) return null;
  const { renderer } = surface;
  renderer.sortObjects = false;
  const bodies = new BodyDraws(), props = new TileProps(), sections = new StoreySections(), compressed = renderer.extensions.has("WEBGL_compressed_texture_s3tc");
  const scene = new Scene(), camera = new AxisCamera(), sky = new SkyDraws(renderer), sun = new SunShadowPass(renderer, bodies.uniforms);
  const looks = new LookPipeline(renderer), canal = new CanalSurface();
  const materials = new SceneMaterials({ ...canal.uniforms, ...sky.uniforms, ...sun.uniforms, ...bodies.uniforms });
  const dots = new DotDraws(), weather = new AtmosphereDraws(), moon = new MoonDisc(), trees = new TreeDraws();
  const models = new Map<Vertices, VertexRanges>(), drawn = new Set<Vertices>(), idle = new Map<Vertices, number>();
  type TileRanges = [VertexRanges, VertexRanges | null, VertexRanges | null];
  const groundBatches = new GroundBatches(renderer.getContext());
  const tiles = new Map<MapTile, TileRanges | null>(), tilesDrawn = new Set<MapTile>();
  const tileIds = new WeakMap<MapTile, number>();
  let nextTileId = 1;
  let light: { map: LightMap; texture: DataTexture; rows: number } | null = null;
  const meshes: Mesh[] = [], lines: LineSegments[] = [], list: Object3D[] = [], sharp: Object3D[] = [], casters: ShadowCaster[] = [];
  const horizonMesh = fresh(new Mesh()), horizonPropsMesh = fresh(new Mesh());
  const programs = new Scene(), useBatch = new Scene(), empty = new BufferGeometry();
  const pendingUse: Mesh[] = [];
  let usedMeshes = 0, usedLines = 0, surfaceCount = 0, castTraffic = false, uploadedTiles = false, shadowPrepared = false, detailedLook = false;
  const identity = new Matrix4(), lifted = new Matrix4(), street = new Matrix4();
  function emitTo(target: Object3D[], geometry: BufferGeometry, material: Material, line = false, place: Matrix4 = identity): void {
    const object = line ? (lines[usedLines++] ??= fresh(new LineSegments())) : (meshes[usedMeshes++] ??= fresh(new Mesh()));
    object.geometry = geometry;
    object.material = material;
    object.matrix.copy(place);
    target.push(object);
  }
  const emit = (geometry: BufferGeometry, material: Material, line = false, place: Matrix4 = identity): void => emitTo(list, geometry, material, line, place);
  const whole = (vertices: Vertices): BufferGeometry => model(vertices).range(0, vertices.length / 6);
  // A backdrop tile's flat and facade ranges, uploaded on first sight; null once its arrays are gone.
  function tileRanges(tile: MapTile): TileRanges | null {
    let held = tiles.get(tile);
    if (held === undefined) {
      const data = tile.take(), load = (array: Float32Array, layout: VertexLayout): VertexRanges => {
        const ranges = new VertexRanges(layout);
        ranges.load(array);
        ranges.dropAfterUpload();
        return ranges;
      };
      const isTerrain = tile.groundFloats === terrainGroundFloats;
      const ground = data?.ground && !groundBatches.store(tile, data.ground) && topFirstGround(data.ground, tile.layers, tile.groundFloats);
      tiles.set(tile, (held = data && [load(data.flats, modelLayout), data.facades && load(data.facades, facadeLayout),
        ground ? load(ground, isTerrain ? terrainGroundLayout : groundLayout) : null]));
      if (held) uploadedTiles = true;
    }
    if (held && !tilesDrawn.has(tile)) {
      tilesDrawn.add(tile);
      for (const ranges of held) ranges?.begin();
    }
    return held;
  }
  function dropTile(tile: MapTile): void {
    for (const ranges of tiles.get(tile) ?? []) ranges?.release();
    groundBatches.drop(tile);
    tiles.delete(tile);
  }
  // The ground of every tile in view, a layer at a time: flat maps use stencil top-layer-first, while hilly terrain
  // maps use depth testing so hills properly occlude valleys and streets behind them. Sunken water takes its pixels
  // at street level as an opening (lifted to the street), then draws at its own depth through it.
  function backdropGround(draws: readonly TileDraw[], hasTerrain = false, sunken?: SunkenWater): void {
    const material = hasTerrain ? materials.groundTerrain(detailedLook) : materials.ground(detailedLook);
    const layers = Math.max(0, ...draws.map(({ tile }) => tile.layers.length - 1)), sink = hasTerrain ? undefined : sunken;
    groundBatches.begin();
    const enqueue = (mesh: Mesh): void => { list.push(mesh); };
    const layerDraw = (layer: number, pass: Material, lift = 0): void => {
      if (lift) street.makeTranslation(0, lift, 0);
      for (const { tile } of draws) {
        const from = tile.layers[layer] ?? 0, count = (tile.layers[layer + 1] ?? from) - from;
        if (count <= 0) continue;
        const ground = tileRanges(tile)?.[2];
        if (!groundBatches.add(tile, from, count, pass, lift, enqueue) && ground)
          emit(ground.range(from, count), pass, false, lift ? street : identity);
      }
    };
    for (let layer = layers - 1; layer >= 0; layer--)
      if (layer === sink?.layer) layerDraw(layer, materials.groundHole(), sink.lift);
      else layerDraw(layer, material);
    if (sink) layerDraw(sink.layer, materials.groundSunken(detailedLook));
  }
  // The baked night light, uploaded once per map, a band of rows a frame: the whole map (some 16 MB) in one upload is
  // a long task. A band goes up once the one before it has (the texture is only uploaded in frames that sample it).
  function nightLight(map: LightMap | null | undefined): void {
    if (light?.map !== map) {
      light?.texture.dispose();
      light = map ? { map, texture: lightTexture(map), rows: 0 } : null;
    }
    if (light && light.rows < light.map.height && !light.texture.updateRanges.length) {
      const { width, height } = light.map, end = Math.min(height, light.rows + Math.max(1, Math.floor(LIGHT_BAND / width)));
      // One range a row: an update range never spans rows.
      for (let row = light.rows; row < end; row++) light.texture.addUpdateRange(row * width * 4, width * 4);
      light.rows = end;
      light.texture.needsUpdate = true;
    }
    materials.lightWith(light && { texture: light.texture, frame: light.map.frame, floor: light.map.floor, sources: light.map.sources,
      ...(light.map.accent && { accent: light.map.accent }) });
  }
  // Backdrop tiles around their holes, solid, or (`ghost`) only the spans given, faint.
  function backdropTiles(draws: readonly TileDraw[], ghost = false): void {
    const solidFlat = ghost ? materials.ghost() : materials.model(false, "solid"), solidWall = materials.facade(ghost, detailedLook);
    for (const { tile, flats, facades, sections: cuts, fade = 1 } of draws) {
      const held = tileRanges(tile);
      if (!held || !fade) continue;
      const flat = materials.faded(solidFlat, fade), wall = materials.faded(solidWall, fade);
      const [plain, walls] = held, pick = (ranges: VertexRanges, count: number, spans: readonly Span[]): BufferGeometry[] =>
        ghost ? spans.map(([from, to]) => ranges.range(from, to - from)) : around(ranges, count, spans);
      for (const { span: [a, b, c, d], height } of cuts ?? []) {
        if (b > a) for (const material of sections.materials(flat, height)) emit(plain.range(a, b - a), material);
        if (walls && d > c) for (const material of sections.materials(wall, height)) emit(walls.range(c, d - c), material);
      }
      const place = ghost ? lifted : identity;
      const castShadow = !ghost && tile.level < 3 && fade > 0;
      for (const part of pick(plain, tile.flats, flats)) {
        emit(part, flat, false, place);
        if (castShadow) casters.push({ geometry: part, instanced: false });
      }
      if (walls) for (const part of pick(walls, tile.facades, facades)) {
        emit(part, wall, false, place);
        if (castShadow) casters.push({ geometry: part, instanced: false });
      }
    }
  }
  // The hovered district's wash blends over the ground, its line and every title draw solid; each title
  // in its own frame.
  const titleFrame = new Matrix4(), titleFrames: Matrix4[] = [];
  function districts({ highlight, titles }: DistrictDraw, titlesTarget: Object3D[]): void {
    if (highlight) {
      emit(whole(highlight.wash), materials.wash(highlight.alpha));
      emit(whole(highlight.line), materials.model(false, "solid"));
    }
    titles.forEach((title, i) => {
      const place = (titleFrames[i] ??= titleFrame.clone()).fromArray(title.matrix), alpha = title.alpha ?? 1;
      for (const pass of alpha >= 1 ? ["solid"] as const : ["depth", "blend"] as const) {
        const material = materials.model(false, pass, alpha);
        emitTo(titlesTarget, whole(title.letters), material, false, place);
        if (title.accent) emitTo(titlesTarget, whole(title.accent), material, false, place);
      }
    });
  }
  // A model's ranges; an array keeps the layout it was first drawn with.
  function model(vertices: Vertices, layout: VertexLayout = modelLayout): VertexRanges {
    let ranges = models.get(vertices);
    if (!ranges) {
      models.set(vertices, (ranges = new VertexRanges(layout)));
      ranges.load(vertices);
    }
    if (!drawn.has(vertices)) {
      drawn.add(vertices);
      ranges.begin();
    }
    return ranges;
  }
  // A layer's spans and its bodies, at full opacity or as a depth pass followed by a blend over it.
  function layer(draw: LayerDraw): void {
    if (draw.alpha <= 0) return;
    const ranges = model(draw.vertices);
    const parts = draw.spans.filter(([from, to]) => to > from).map(([from, to]) => ranges.range(from, to - from));
    if (draw.cutHeight !== undefined) {
      for (const material of sections.materials(materials.model(false, "solid"), draw.cutHeight))
        for (const part of parts) emit(part, material);
      return;
    }
    opacity(draw.alpha, parts, bodies.draw(draw.bodies), draw.indoor);
  }
  function moving(alpha: number, items: readonly BodyInstance[]): void { if (alpha > 0 && items.length) opacity(alpha, [], bodies.draw(items)); }
  function opacity(alpha: number, parts: readonly BufferGeometry[], instanced: readonly BufferGeometry[], indoor = false): void {
    const passes: readonly ModelPass[] = alpha >= 1 ? ["solid"] : ["depth", "blend"];
    for (const pass of passes) {
      if (parts.length) {
        const material = materials.model(false, pass, alpha, indoor);
        for (const part of parts) emit(part, material);
      }
      if (instanced.length) {
        const material = materials.instances(pass, alpha, compressed);
        for (const part of instanced) emit(part, material(part));
      }
    }
    if (alpha >= 1) {
      for (const part of parts) casters.push({ geometry: part, instanced: false });
      if (castTraffic) for (const part of instanced) if (!part.userData["cabin"]) casters.push({ geometry: part, instanced: true });
    }
  }

  return {
    paint(frame) {
      if (!surface.resize(frame.view.w, frame.view.h, frame.ratio)) return;
      noteFrame();
      const look = renderLook(), isPixel = look === "pixel", cel = celShadingFor(look), overlay = isPixel || cel ? sharp : list;
      detailedLook = look === "detailed";
      materials.detailWith(looks.texturesFor(look));
      camera.set(frame.view, frame.reach);
      const [fx, fy, fz] = frame.view.front, flat = Math.hypot(fx, fz) || 1;
      materials.begin(frame.lighting, [-fx / flat, -fz / flat], Math.atan2(fy, Math.hypot(fx, fz)), frame.view.front, frame.view.perspective?.eye);
      materials.roomWith(frame.layers);
      materials.waterWith(frame.water);
      sun.uniforms.treeClock.value = frame.water?.clock ?? 0;
      sky.prepare(frame.atmosphere?.sky, frame.view, frame.lighting.sky);
      bodies.begin();
      sections.begin();
      drawn.clear(); tilesDrawn.clear();
      list.length = sharp.length = usedMeshes = usedLines = 0;
      casters.length = 0;
      uploadedTiles = false;
      castTraffic = sun.wantsTrafficCasters(frame.view, frame.lighting.sun, isPixel);
      let tileSig = 0;
      nightLight(frame.backdrop?.light);
      if (frame.groundCut?.cavity.length) {
        emit(whole(frame.groundCut.cavity), materials.stencilMask(1));
        if (frame.groundCut.cap?.length) emit(whole(frame.groundCut.cap), materials.stencilMask(0));
      }
      if (frame.backdrop) {
        materials.setFacadeMode(frame.backdrop.facadeMode ?? 0, frame.backdrop.openWindows);
        for (const tile of frame.backdrop.released) dropTile(tile);
        backdropGround(frame.backdrop.tiles, !!frame.backdrop.hasTerrain, frame.backdrop.sunken);
        backdropTiles(frame.backdrop.tiles);
        for (const geometry of [...trees.draw(frame.backdrop.trees ?? null), ...props.visible(frame.backdrop.tiles, frame.view)]) {
          emit(geometry, materials.model(true, "solid")); casters.push({ geometry, instanced: true, still: true });
        }
        for (const draw of frame.backdrop.tiles) {
          let id = tileIds.get(draw.tile);
          if (!id) tileIds.set(draw.tile, (id = nextTileId++));
          tileSig = ((tileSig * 31 + id) + draw.flats.length * 7 + draw.facades.length * 13) | 0;
        }
      }
      if (frame.base) layer(frame.base);
      if (frame.districts) districts(frame.districts, overlay);
      for (const batch of frame.traffic) moving(batch.alpha, batch.bodies);
      if (frame.dots && frame.dots.count > 0) {
        const dotMesh = dots.prepare(frame.dots, frame.view, frame.reach, frame.lighting);
        if (dotMesh) overlay.push(dotMesh);
      }
      for (const section of frame.layers) layer(section);
      const casterSig = `${tileSig}:${casters.length}:${frame.base?.spans.length ?? 0}:${frame.layers.length}:${trees.generation}:${props.generation}`;
      const deferShadow = uploadedTiles || (!!frame.backdrop && frame.backdrop.tiles.length === 0);
      sun.render(frame.lighting.sun, frame.view, frame.reach, casters, casterSig, deferShadow, isPixel, frame.lighting.moon);
      scene.clear();
      canal.render(renderer, camera, frame, look, list);
      const ghosts = frame.backdrop?.ghosts;
      if (ghosts) {
        towardViewer(frame.view, GHOST_LIFT, lifted);
        backdropTiles(ghosts.tiles, true);
        // Drop occluder outline contours near the camera so close-follow streets stay clear.
        const closeFade = Math.max(0, Math.min(1, (26 - frame.view.scale) / 16));
        const lineAlpha = 0.22 * closeFade;
        if (ghosts.lines?.length && lineAlpha > 0.01) emit(whole(ghosts.lines), materials.ghost(true, lineAlpha), true, lifted);
      }
      surfaceCount = list.length; // Pick through weather and sky.
      if (frame.atmosphere) weather.emit(frame.atmosphere, materials, emit);
      sky.emit(emit);
      moon.sync(frame, list, canvas);
      const state = looks.beginScene(look, frame.view, frame.ratio, cel), activeView = state.snapped?.view ?? frame.view;
      sky.drawBackdrop(activeView);
      const horizon = frame.backdrop?.horizon;
      if (horizon && horizon.vertices.length >= terrainGroundFloats * 3) {
        camera.setHorizon(activeView, Math.max(frame.reach, horizon.reach));
        horizonMesh.geometry = model(horizon.vertices, terrainGroundLayout).range(0, horizon.vertices.length / terrainGroundFloats);
        horizonMesh.material = materials.groundTerrain(detailedLook);
        scene.clear(); scene.add(horizonMesh);
        if (horizon.structures && horizon.structures.length >= 18) {
          horizonPropsMesh.geometry = model(horizon.structures).range(0, horizon.structures.length / 6);
          horizonPropsMesh.material = materials.model(false, "solid");
          scene.add(horizonPropsMesh);
        }
        renderer.render(scene, camera); renderer.clearDepth();
        camera.set(activeView, frame.reach);
      } else if (state.snapped) camera.set(state.snapped.view, frame.reach);
      scene.clear(); if (list.length) scene.add(...list); renderer.render(scene, camera);
      looks.finishScene(state, frame.view, frame.reach, frame.lighting.glow);
      if (sharp.length) { camera.set(frame.view, frame.reach); scene.clear(); scene.add(...sharp); renderer.render(scene, camera); }
      for (const [vertices, ranges] of models) {
        const frames = drawn.has(vertices) ? 0 : (idle.get(vertices) ?? 0) + 1;
        if (frames <= keptFrames) idle.set(vertices, frames);
        else { ranges.release(); models.delete(vertices); idle.delete(vertices); }
      }
      bodies.end();
    },
    surfaceAt: (view, x, y) => sceneSurfacePoint(renderer, camera, list.slice(0, surfaceCount), view, x, y),
    prepare(width, height, ratio) { surface.resize(width, height, ratio); },
    warm() {
      programs.clear(); pendingUse.length = 0;
      shadowPrepared = false;
      for (const material of [materials.model(false, "solid"), materials.model(true, "solid"), materials.surface("solid"),
        materials.model(true, "solid", 1, false, true), materials.surface("solid", 1, undefined, true), materials.surface("blend"),
        materials.model(false, "depth"), materials.model(true, "depth"), materials.model(false, "blend"), materials.model(true, "blend"),
        materials.ground(), materials.groundHole(), materials.groundSunken(), materials.groundTerrain(), materials.facade(), materials.weather(1), materials.weather(2),
        ...sections.materials(materials.model(false, "solid"), 0), ...sections.materials(materials.facade(), 0),
        ...sky.materials(), ...sun.materials(), ...moon.materials(), ...looks.warmMaterials(renderLook(), materials)]) {
        const probe = fresh(new Mesh(empty, material));
        programs.add(probe);
        pendingUse.push(probe);
      }
      const dotProbe = dots.warmMesh();
      programs.add(dotProbe); pendingUse.push(dotProbe);
      const textures = materials.warmSurfaces(renderer).then(() => looks.warmTextures(renderLook()));
      return Promise.all([renderer.compileAsync(programs, camera), textures])
        .then(() => { programs.clear(); });
    },
    use() {
      // One warmed program per step through an empty scissor box: each reads its uniforms on first use,
      // keeping every GPU round trip well below 50 ms even under heavy CPU contention; the shadow FBO
      // allocates in one final step of its own.
      const next = pendingUse.shift();
      if (next) {
        useBatch.clear();
        useBatch.add(next);
        scissored(renderer, camera, useBatch);
        useBatch.clear();
        return false;
      }
      if (!shadowPrepared) {
        shadowPrepared = true;
        sun.prepare();
      }
      return true;
    },
    upload(vertices) {
      // Drawn once through an empty scissor box, which colours no pixel: three uploads a buffer the first time it draws it.
      const probe = new Scene();
      probe.add(fresh(new Mesh(whole(vertices), materials.model(false, "solid"))));
      scissored(renderer, camera, probe);
    },
    // A band the last frame did not take up (it sampled no night light) or a shadow pass deferred off a tile-upload frame waits for the next frame.
    uploading: () => (!!light && light.rows < light.map.height && !light.texture.updateRanges.length) || sun.pending(),
    memory: () => surface.memory(),
    dispose() {
      scene.clear();
      for (const ranges of models.values()) ranges.release();
      models.clear();
      for (const tile of [...tiles.keys()]) dropTile(tile);
      light?.texture.dispose(); light = null;
      idle.clear();
      for (const part of [bodies, dots, weather, sky, sun, moon, looks, canal, materials, sections, trees, props, groundBatches, empty]) part.dispose();
      programs.clear(); useBatch.clear(); pendingUse.length = 0;
      surface.dispose(scene);
    },
  };
}
