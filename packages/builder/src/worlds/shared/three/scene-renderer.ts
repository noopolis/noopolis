// Draw the backdrop, trees, buildings, moving bodies, cutaways, ghosts and weather with a shared
// depth buffer. Ground layers draw top first. Fading covers lay down depth before blending so their
// trim cannot show through a wall. A tile gives up its arrays after upload and its buffers on release.
import { BufferGeometry, LineSegments, Matrix4, Mesh, Scene, type Material, type Object3D } from "three";
import { districtPainter, beginTileRanges, castLayerSpans, castTile, fresh, layerSpanSig, layersSig, modelLayout, NightLight, paintTile, paintTilePaintings, paintTilePhotoFacades, paintingLayout, photoFacadeLayout, prepareObject, releaseTileRanges, renderList, type TileRanges } from "./scene-renderer-parts.ts";
import { CanalSurface } from "./canal-surface.ts";
import { FloorBuffers } from "./floor-buffers.ts";
import { sceneSurfacePoint } from "./scene-surface-point.ts";
import { AxisCamera, towardViewer, type AxisView, type Vec3 } from "./axis-camera.ts";
import { createSurface, type GpuMemory } from "./surface.ts";
import { AtmosphereDraws } from "./atmosphere-draws.ts";
import { SkyDraws } from "./sky-draws.ts";
import { SunShadowPass, type ShadowCaster } from "./sun-shadow-pass.ts";
import { FarField } from "./far-field.ts";
import { BodyDraws } from "./body-draws.ts";
import { releaseDetailLooks } from "./look-kit.ts";
import { PersonLayer } from "./person-glb-layer.ts";
import { StreetPeople } from "./library/gate.ts";
import { StreetCarView } from "./street-car-view.ts";
import { loadCharacterFile } from "#person-characters";
import { LandmarkGlbLayer } from "./landmark-glb-layer.ts";
import { DotDraws } from "./dot-draws.ts";
import { TreeLayer } from "./tree-material.ts";
import { TileProps } from "./tile-props.ts";
import type { BodyInstance, DrawnVertices, LayerDraw, Pool, SceneFrame, SunkenWater, TileDraw, Vertices, VenueScene } from "./scene-frame.ts";
import { InstanceOcclusion } from "./instance-occlusion.ts";
import { TileOrder } from "./tile-order.ts";
import { TileOcclusion } from "./tile-occlusion.ts";
import type { MapTile } from "./map-tiles.ts";
import { StoreySections } from "./storey-section.ts";
import { cameraRedraw } from "./camera-redraw.ts";
import { SceneMaterials, type ModelPass } from "./scene-material.ts";
import { ModelRanges, VertexRanges, type VertexLayout } from "./vertex-ranges.ts";
import { GroundBatches } from "./ground-batches.ts";
import { facadeLayout } from "./facade-shader.ts";
import { groundLayout, terrainGroundFloats, terrainGroundLayout, topFirstGround } from "./ground-shader.ts";
import { celShadingFor, chosenLook, cinematicLighting, renderLook } from "../../core/index.ts";
import { LookPipeline } from "./look-pipeline.ts";
import { MoonDisc } from "./moon-disc.ts";
import { isStanding, keepsStill, StillLayer } from "./still-layer.ts";
import { isSoftwareWebGl, noteFrame, takePicture, zoomDetail } from "./quality.ts";
export interface WarmHints { readonly terrain?: boolean; readonly sunken?: boolean; readonly ancient?: boolean; readonly portrait?: boolean; readonly amsterdam?: boolean }
export interface SceneRenderer {
  moveCamera?(view: AxisView, steady?: boolean): boolean;
  canRefreshTraffic?(): boolean; refreshTraffic?(frame: Pick<SceneFrame, "view" | "traffic" | "people" | "dots">): void;
  paint(frame: SceneFrame, disableOcclusion?: boolean): void;
  surfaceAt(view: AxisView, x: number, y: number): Vec3 | null;
  prepare(width: number, height: number, ratio: number): void;
  warm(hints?: WarmHints): Promise<void>;
  use(): boolean;
  upload(vertices: DrawnVertices, terrain?: boolean): void;
  uploadFloor(vertices: Vertices): boolean;
  warmAncient(): void;
  readonly cars?: StreetCarView | null;
  uploading(): boolean; uploadingAsyncOnly?(): boolean; memory(): GpuMemory;
  characters(): number;
  landmarkReady?(id: string): boolean;
  dispose(): void;
}
const GHOST_LIFT = 0.02;
// Whether the eye stands in a closed hall, whose people its daylight reaches only dimly.
const insideHall = ({ view, landmarkModels }: SceneFrame): boolean => {
  const eye = view.perspective?.eye;
  return !!eye && !!landmarkModels?.some((lm) => lm.hall && Math.hypot((eye[0] ?? 0) - lm.at[0], (eye[2] ?? 0) - lm.at[2]) < 26 && (eye[1] ?? 0) < lm.at[1] + 2.8);
};
// Null when the browser gives no WebGL context.
export function sceneRenderer(canvas: HTMLCanvasElement): SceneRenderer | null {
  const surface = createSurface(canvas, renderLook() !== "detailed");
  if (!surface) return null;
  const { renderer } = surface; renderer.sortObjects = false;
  const bodies = new BodyDraws(), props = new TileProps(), sections = new StoreySections(), compressed = renderer.extensions.has("WEBGL_compressed_texture_s3tc");
  const isCapture = typeof location !== "undefined" && new URLSearchParams(location.search).get("capture") === "landing";
  const scene = new Scene(), camera = new AxisCamera(), sky = new SkyDraws(renderer), sun = new SunShadowPass(renderer, bodies.uniforms);
  const looks = new LookPipeline(renderer), stillLayer = new StillLayer(renderer), canal = new CanalSurface();
  const landmarks = new LandmarkGlbLayer({ prepare: (object, lights) => renderer.compileAsync(object, camera, lights), renderer, sunUniforms: sun.uniforms, eyeDepth: camera.eyeDepth, cityUniforms: () => materials.cityUniforms() });
  let streetCars: StreetCarView | null = null, venues: VenueScene | null = null, own: SceneFrame["own"]; const library = new StreetPeople();
  const materials = new SceneMaterials({ eyeDepth: camera.eyeDepth, ...canal.uniforms, ...sky.uniforms, ...sun.uniforms, ...bodies.uniforms });
  const people = new PersonLayer({ load: loadCharacterFile, prepare: (object, lights) => renderer.compileAsync(object, camera, lights) }, materials.cityUniforms());
  const far = new FarField(renderer, materials), dots = new DotDraws(camera.eyeDepth, materials.cityUniforms()), weather = new AtmosphereDraws(), moon = new MoonDisc(), trees = new TreeLayer(materials.model(true, "solid"));
  const floors = new FloorBuffers(), models = new ModelRanges(modelLayout, canvas), groundBatches = new GroundBatches(renderer.getContext());
  const tiles = new Map<MapTile, TileRanges | null>(), tilesDrawn = new Set<MapTile>();
  const tileIds = new WeakMap<MapTile, number>(); let nextTileId = 1;
  const light = new NightLight(), visibility = new TileOcclusion(), instances = new InstanceOcclusion();
  bodies.visibility = props.visibility = trees.visibility = instances;
  const meshes: Mesh[] = [], lines: LineSegments[] = [], list: Object3D[] = [], sharp: Object3D[] = [], casters: ShadowCaster[] = [];
  const redraw = cameraRedraw(surface, camera, scene, list, sky, sun, looks, bodies, library, dots, materials, compressed);
  const horizonMesh = fresh(new Mesh()), horizonPropsMesh = fresh(new Mesh()), programs = new Scene(), prime = prepareObject(renderer, camera), empty = new BufferGeometry(), pendingUse: Mesh[] = [];
  let usedMeshes = 0, usedLines = 0, surfaceCount = 0, castTraffic = false, uploadedTiles = false, shadowPrepared = false, detailedLook = false, waterLayer = -1;
  const identity = new Matrix4(), lifted = new Matrix4(), street = new Matrix4();
  function emitTo(target: Object3D[], geometry: BufferGeometry, material: Material, line = false, place: Matrix4 = identity): void {
    const object = line ? (lines[usedLines++] ??= fresh(new LineSegments())) : (meshes[usedMeshes++] ??= fresh(new Mesh()));
    object.geometry = geometry; object.material = material; object.matrixWorldAutoUpdate = false; object.matrixWorld.copy(place);
    target.push(object);
  }
  const emit = (geometry: BufferGeometry, material: Material, line = false, place: Matrix4 = identity): void => emitTo(list, geometry, material, line, place);
  const order = new TileOrder(emit), reflections: Object3D[] = [];
  const mirror = (geometry: BufferGeometry, material: Material): void => emitTo(reflections, geometry, material);
  const whole = (vertices: DrawnVertices): BufferGeometry => models.get(vertices).range(0, vertices.length / 6);
  // A backdrop tile's flat and facade ranges, uploaded on first sight; null once its arrays are gone.
  function tileRanges(tile: MapTile): TileRanges | null {
    let held = tiles.get(tile);
    if (held === undefined) {
      const data = tile.take(), load = (array: Float32Array, layout: VertexLayout): VertexRanges => {
        const ranges = new VertexRanges(layout);
        ranges.load(array); ranges.dropAfterUpload();
        return ranges;
      };
      if (data) visibility.capture(tile, data, waterLayer);
      const isTerrain = tile.groundFloats === terrainGroundFloats;
      const ground = data?.ground && !groundBatches.store(tile, data.ground) && topFirstGround(data.ground, tile.layers, tile.groundFloats);
      tiles.set(tile, (held = data && [load(data.flats, modelLayout), data.facades && load(data.facades, facadeLayout),
        ground ? load(ground, isTerrain ? terrainGroundLayout : groundLayout) : null,
        data.paintings && load(data.paintings, paintingLayout), data.decals && load(data.decals, paintingLayout),
        data.photoFacades && data.photoFacades.map((c) => load(c.vertices, photoFacadeLayout))]));
      if (held) uploadedTiles = true;
    }
    if (held && !tilesDrawn.has(tile)) {
      tilesDrawn.add(tile); beginTileRanges(held);
    }
    return held;
  }
  function dropTile(tile: MapTile): void {
    releaseTileRanges(tiles.get(tile));
    groundBatches.drop(tile); tiles.delete(tile);
  }
  // The ground of every tile in view, a layer at a time: flat maps use stencil top-layer-first, while hilly terrain
  // maps use depth testing so hills properly occlude valleys and streets behind them. Sunken water takes its pixels
  // at street level as an opening (lifted to the street), then draws at its own depth through it.
  // An eye below the street (in a boat) has the paving over it like a ceiling: only the water draws there.
  function backdropGround(draws: readonly TileDraw[], hasTerrain = false, sunken?: SunkenWater, streetY = -Infinity, eyeY = Infinity): void {
    const material = hasTerrain ? materials.groundTerrain(detailedLook) : materials.ground(detailedLook);
    const sink = hasTerrain ? undefined : sunken, open = detailedLook && !!sink && eyeY < streetY;
    draws = draws.filter(({ tile }) => tile.ground && (!visibility.active || !visibility.groundHidden(tile, sink?.lift ?? 0)));
    const layers = Math.max(0, ...draws.map(({ tile }) => tile.layers.length - 1));
    groundBatches.begin();
    const enqueue = (mesh: Mesh): void => { list.push(mesh); };
    const layerDraw = (layer: number, pass: Material, lift = 0): void => {
      if (lift) street.makeTranslation(0, lift, 0);
      for (const { tile } of draws) {
        const from = tile.layers[layer] ?? 0, count = (tile.layers[layer + 1] ?? from) - from;
        if (count <= 0) continue;
        const ground = tiles.get(tile)?.[2];
        if (!groundBatches.add(tile, from, count, pass, lift, enqueue) && ground)
          emit(ground.range(from, count), pass, false, lift ? street : identity);
      }
    };
    for (let layer = layers - 1; layer >= 0 && !open; layer--)
      if (layer === sink?.layer) layerDraw(layer, materials.groundHole(), sink.lift);
      else layerDraw(layer, material);
    if (sink) canal.water.hold(list, () => layerDraw(sink.layer, materials.groundSunken(detailedLook, open)));
  }
  // Backdrop tiles around their holes, solid, or (`ghost`) only the spans given, faint.
  function backdropTiles(draws: readonly TileDraw[], ghost = false, reflect?: typeof mirror, grounds = false): void {
    const solidFlat = ghost ? materials.ghost() : materials.model(false, "solid", 1, grounds ? "grounds" : false), solidWall = materials.facade(ghost, detailedLook);
    const enclosedFlat = ghost ? solidFlat : materials.model(false, "solid", 1, "enclosed");
    let block: typeof solidWall | undefined;
    for (const draw of draws) {
      const { tile, flats, facades, sections: cuts, fade = 1 } = draw;
      const held = ghost ? tileRanges(tile) : tiles.get(tile);
      if (!held || !fade) continue;
      const base = tile.mergedBlock ? block ??= materials.facade(ghost, detailedLook, true) : solidWall;
      const flat = materials.faded(tile.indoor ? enclosedFlat : solidFlat, fade), wall = materials.faded(base, fade);
      const [plain, walls] = held;
      const tileReflect = reflect && (!canal.planarActive || canal.withinReflectRange(visibility.casterBounds(tile, "flat") ?? visibility.casterBounds(tile, "wall"), tile.level, visibility.active)) ? reflect : undefined;
      if (!ghost && order.active) order.before(visibility.casterBounds(tile, "flat"), !!cuts?.length || fade < 1);
      for (const { span: [a, b, c, d], height } of cuts ?? []) {
        if (b > a) for (const material of sections.materials(flat, height)) emit(plain.range(a, b - a), material);
        if (walls && d > c) for (const material of sections.materials(wall, height)) {
          const geometry = walls.range(c, d - c); emit(geometry, material); tileReflect?.(geometry, material);
        }
      }
      const shadow = !ghost && (tile.level < 3 || tile.photoFacades.length || tile.castsShadow) ? casters : null;
      paintTile(draw, plain, flats, flat, "flat", visibility, shadow, emit, ghost ? lifted : null, far, undefined, shadow && canal.reflectsBanks ? tileReflect : undefined);
      if (walls) paintTile(draw, walls, facades, wall, "wall", visibility, shadow, emit, ghost ? lifted : null, undefined, order.active ? order : undefined,
        tileReflect && canal.planarActive ? (g) => tileReflect(g, materials.facade(false, false, tile.mergedBlock, true)) : tileReflect);
    }
  }
  const districts = districtPainter(materials, whole, emit, emitTo);
  const part = (buffer: DrawnVertices, from: number, count: number): BufferGeometry => models.get(buffer).range(from, count);
  // A layer's spans and its bodies, at full opacity or as a depth pass followed by a blend over it.
  function layer(draw: LayerDraw, base = false): void {
    if (draw.alpha <= 0) return;
    const parts = floors.ranges(draw.vertices, draw.spans, part);
    if (draw.cutHeight !== undefined) {
      for (const material of sections.materials(materials.model(false, "solid"), draw.cutHeight)) for (const part of parts) emit(part, material);
      return;
    }
    if (base && canal.reflectsBanks && draw.alpha >= 1) for (const p of parts) mirror(p, materials.model(false, "solid"));
    opacity(draw.alpha, parts, bodies.draw(people.others(draw.bodies)), draw.indoor, draw.shadeless, draw.fade);
    if (draw.alpha >= 1 && draw.shadowSpans?.length) castLayerSpans(floors.ranges(draw.vertices, draw.shadowSpans, part), casters);
  }
  const pool = (cavity: Vertices, { vertices, lift, clear = 0 }: Pool, steep: number): void => { emit(whole(cavity), materials.stencilMask(0)); emit(models.get(vertices, terrainGroundLayout).range(0, vertices.length / terrainGroundFloats), materials.pool(detailedLook, clear * Math.min(1, Math.max(0, steep * 1.5 - .15))), false, street.makeTranslation(0, lift, 0)); };
  function moving(alpha: number, items: readonly BodyInstance[], fade?: number): void { if (alpha > 0 && items.length) opacity(alpha, [], bodies.draw(people.others(items)), false, false, fade); }
  function opacity(alpha: number, parts: readonly BufferGeometry[], instanced: readonly BufferGeometry[], indoor = false, shadeless = false, fade = 1): void {
    const passes: readonly ModelPass[] = alpha >= 1 ? ["solid"] : ["depth", "blend"];
    for (const pass of passes) {
      if (parts.length) {
        const material = materials.faded(materials.model(false, pass, alpha, indoor), fade);
        for (const part of parts) emit(part, material);
      }
      if (instanced.length) {
        const instance = materials.instances(pass, alpha, compressed);
        const material = (g: BufferGeometry) => materials.faded(instance(g), fade);
        if (canal.reflectsBanks && pass === "solid" && !indoor)
          for (const part of instanced) if (canal.reflectsHull(part)) mirror(part, material(part));
        if (far.active && !instances.active && !indoor) for (const part of instanced) far.draw(part, material(part), emit);
        else for (const part of instanced) emit(part, material(part));
      }
    }
    if (alpha >= 1 && !shadeless) {
      for (const part of parts) casters.push({ geometry: part, instanced: false });
      if (castTraffic) for (const part of instanced) if (!part.userData["cabin"]) casters.push({ geometry: part, instanced: true });
    }
  }
  return {
    canRefreshTraffic: redraw.canRefreshTraffic, moveCamera: redraw.draw, refreshTraffic: frame => { surfaceCount += redraw.refresh(frame); },
    get cars() { return streetCars; },
    paint(frame, disableOcclusion = false) {
      const picture = takePicture();
      const venue = frame.backdrop?.venue ? venues ??= frame.backdrop.venue.open(renderer) : null;
      if (frame.backdrop) for (const tile of frame.backdrop.released) dropTile(tile);
      if (venue?.hold(frame.view)) return;
      if (!surface.resize(frame.view.w, frame.view.h, frame.ratio, renderLook() === "detailed")) return;
      if (renderer.info.autoReset === false) renderer.info.reset();
      noteFrame(undefined, picture);
      const look = renderLook(), isPixel = look === "pixel", cel = celShadingFor(look), overlay = isPixel || cel ? sharp : list;
      detailedLook = look === "detailed";
      const isAmsDetail = detailedLook && Boolean(frame.backdrop?.amsterdamSurface), fastShadow = isPixel || (!!venue && frame.view.w < 640);
      const overview = !chosenLook() && !frame.layers.length && zoomDetail(canvas, frame.view) === 0;
      materials.detailWith(looks.texturesFor(look, frame.view), looks.surfaceAmount, detailedLook);
      camera.set(frame.view, frame.reach);
      const [fx, fy, fz] = frame.view.front, flat = Math.hypot(fx, fz) || 1;
      materials.begin(frame.lighting, [-fx / flat, -fz / flat], Math.atan2(fy, Math.hypot(fx, fz)), frame.view.front, frame.view.perspective?.eye);
      materials.roomWith(frame.layers);
      materials.waterWith(frame.water);
      sun.uniforms.treeClock.value = frame.water?.clock ?? 0;
      sky.prepare(frame.atmosphere?.sky, frame.view, frame.lighting.sky, surface.share);
      far.begin(frame); bodies.begin(); people.begin(detailedLook || (!isPixel && (cel || cinematicLighting()))); sections.begin();
      models.begin(); tilesDrawn.clear();
      list.length = sharp.length = reflections.length = usedMeshes = usedLines = 0;
      casters.length = 0;
      uploadedTiles = false;
      castTraffic = sun.wantsTrafficCasters(frame.view, frame.lighting.sun, fastShadow);
      let tileSig = 0;
      waterLayer = frame.backdrop?.streetSurface?.planarWater ? frame.backdrop.streetSurface.waterLayer : -1;
      light.apply(materials, frame.backdrop?.light, detailedLook, frame.lighting.glow > 0, frame.lighting.glow);
      if (frame.groundCut?.cavity.length) {
        emit(whole(frame.groundCut.cavity), materials.stencilMask(1));
        if (frame.groundCut.cap?.length) emit(whole(frame.groundCut.cap), materials.stencilMask(0));
      }
      for (const lm of frame.landmarkModels ?? [])
        if (lm.groundCavity?.length && landmarks.ready(lm.id)) emit(whole(lm.groundCavity), materials.stencilMask(1));
      const collect = (draw: TileDraw, shadowOnly = false): void => {
        const held = tileRanges(draw.tile);
        if (shadowOnly && held) castTile(draw, held, visibility, casters);
        let id = tileIds.get(draw.tile);
        if (!id) tileIds.set(draw.tile, (id = nextTileId++));
        tileSig = ((tileSig * 31 + id) + draw.flats.length * 7 + draw.facades.length * 13) | 0;
      };
      for (const draw of frame.backdrop?.tiles ?? []) collect(draw);
      visibility.begin(frame, disableOcclusion || isPixel);
      instances.active = visibility.active;
      const reflecting = canal.begin(frame, look, { renderer, defer: uploadedTiles, waterInView: () => visibility.waterInView(frame, camera.projectionMatrix) });
      materials.setAncientMaterial(frame.backdrop?.ancientMaterial ?? 0, detailedLook);
      materials.groundPatch = frame.backdrop?.groundPatch;
      materials.roofTiles = venue?.roofTiles; materials.villaWindow = venue?.villaWindow;
      materials.setAmsterdamSurface(!!frame.backdrop?.amsterdamSurface, frame.lighting.day); materials.setRoofPhotos(canal.roofPhotos.active(frame, look)); materials.fallen.update(detailedLook ? frame.backdrop?.trees : null, frame.view.perspective?.eye);
      const rest = venue?.begin(frame);
      if (frame.backdrop) {
        const mapTiles = rest?.tiles ?? frame.backdrop.tiles;
        for (const draw of frame.backdrop.shadowTiles ?? []) collect(draw, true);
        materials.setFacadeMode(frame.backdrop.facadeMode ?? 0, frame.backdrop.openWindows);
        backdropGround(mapTiles, !!frame.backdrop.hasTerrain, frame.backdrop.sunken,
          (frame.backdrop.streetSurface?.waterY ?? -Infinity) + (frame.backdrop.sunken?.lift ?? 0), frame.view.perspective?.eye[1]);
        order.begin(frame.view, frame.reach, disableOcclusion || isPixel);
        backdropTiles(mapTiles, false, reflecting ? mirror : undefined, !!venue && detailedLook);
        if (detailedLook) paintTilePhotoFacades(renderer, frame.view, frame.backdrop, tiles, materials, emit, reflecting ? mirror : undefined, casters);
        else materials.configurePhotoFacades(null);
        order.flush();
        if (!rest?.bare) trees.emit(renderer, frame.backdrop.trees, emit, casters, look, overview);
        if (!rest?.bare) for (const geometry of props.visible(frame.backdrop.tiles, frame.view, frame.backdrop.hidden, streetCars, detailedLook, frame.lighting)) {
          const material = materials.model(true, "solid");
          if (instances.visible(geometry)) { if (instances.active) emit(geometry, material); else far.draw(geometry, material, emit); }
          casters.push({ geometry, instanced: true, still: true });
        }
        for (const g of canal.roofPhotos.bodies()) { const rf = canal.roofPhotos.bodyFade(); emit(g, materials.faded(materials.model(false, "solid"), rf)); if (rf >= 0.5) casters.push({ geometry: g, instanced: false, still: true }); }
      }
      for (const part of canal.treeCards(canal.reflectsBanks ? frame.backdrop?.trees : null)) mirror(part, trees.colour); for (const hulls of canal.moored(props)) mirror(hulls, materials.model(true, "solid"));
      if (frame.base) layer(rest?.base ?? frame.base, true); // Draw decals after opaque places.
      if (frame.backdrop) paintTilePaintings(renderer, frame.backdrop, tiles, materials, emit);
      if (frame.districts) districts(frame.districts, overlay);
      landmarks.emit(list, frame.landmarkModels, frame.lighting, false, false, overview);
      const standing = detailedLook && frame.layers.every(isStanding), layers = (): void => { for (const section of frame.layers) layer(section); };
      if (standing) layers();
      const stillCount = list.length; // From here on things move by themselves.
      if (frame.own) (own = frame.own).emit({ list, casters, view: frame.view, city: () => materials.cityUniforms(), renderer, camera }); // Before the vehicles, whose windows blend over it.
      const firstActor = list.length, crowd = frame.people;
      if (crowd) crowd.moving = library.use(() => new crowd.library.Crowd(crowd.library.data, materials.cityUniforms(), renderer, camera)).emit(crowd.figures, frame.view, crowd.seconds, list, castTraffic ? casters : null);
      else library.away(detailedLook, overview);
      for (const batch of frame.traffic) moving(batch.alpha, batch.bodies, batch.fade);
      const dotMesh = frame.dots && frame.dots.count > 0 ? dots.prepare(frame.dots, frame.view, frame.reach, frame.lighting, cel ? null : visibility.active) : null;
      if (dotMesh) overlay.push(dotMesh);
      const afterActors = list.length;
      frame.flat?.emit(list, materials.model(false, "solid", 1, true), renderer);
      if (!standing) layers();
      if (frame.groundCut?.pool) pool(frame.groundCut.cavity, frame.groundCut.pool, fy);
      const casterSig = `${tileSig}:${casters.length}:${layerSpanSig(frame.base?.spans, frame.base?.shadowSpans)}:${layersSig(frame.layers)}:${trees.generation}:${props.generation}:${canal.roofPhotos.generation}`;
      const deferShadow = uploadedTiles || (!!frame.backdrop && frame.backdrop.tiles.length === 0);
      const extraShadows = [...(cinematicLighting() ? people.prepare() : []), ...landmarks.shadowObjects(frame.landmarkModels)];
      sun.render(frame.lighting.sun, frame.view, frame.reach, casters, casterSig, deferShadow, fastShadow, frame.lighting.moon, extraShadows.length ? extraShadows : undefined);
      const ghosts = frame.backdrop?.ghosts;
      if (ghosts) {
        towardViewer(frame.view, GHOST_LIFT, lifted);
        backdropTiles(ghosts.tiles, true);
        const lineAlpha = 0.22 * Math.max(0, Math.min(1, (26 - frame.view.scale) / 16));
        if (ghosts.lines?.length && lineAlpha > 0.01) emit(whole(ghosts.lines), materials.ghost(true, lineAlpha), true, lifted);
      }
      surfaceCount = list.length; // Pick through weather and sky.
      const carTiles = venue?.emit(frame, list) ?? frame.backdrop?.tiles ?? [];
      if (frame.backdrop && !overview && (isAmsDetail || detailedLook && (frame.backdrop.trafficCity || carTiles.some(({ tile }) => tile.cars?.length)))) (streetCars ??= new StreetCarView(visibility, renderer, camera.eyeDepth, materials.cityUniforms())).draw(frame, list, canal.reflectsBanks ? reflections : null, moving, carTiles); else if (streetCars) { streetCars.dispose(); streetCars = null; }
      people.emit(list, frame.lighting, insideHall(frame) ? 0.42 : 1, frame.flat, overview);
      landmarks.emit(list, frame.landmarkModels, frame.lighting, true, people.drawn() > 0);
      if (frame.backdrop) light.link(materials, frame.backdrop, (list) => { const probes = new Scene(); for (const material of list) probes.add(fresh(new Mesh(empty, material))); return renderer.compileAsync(probes, camera); },
        (geometry, material) => { emit(geometry, material); if (canal.reflectsBanks) mirror(geometry, material); });
      if (frame.atmosphere) weather.emit(frame.atmosphere, materials, emit);
      sky.emit(emit);
      moon.sync(frame, list, canvas, detailedLook);
      const state = looks.beginScene(look, frame.view, frame.ratio, cel), activeView = state.snapped?.view ?? frame.view;
      canal.render(renderer, camera, reflections);
      instances.afterShadows(); // Both the sun and mirror need the hidden hulls.
      sky.drawBackdrop(activeView);
      venue?.drawSky(frame, activeView);
      const horizon = frame.backdrop?.horizon;
      if (horizon && horizon.vertices.length >= terrainGroundFloats * 3) {
        camera.setHorizon(activeView, Math.max(frame.reach, horizon.reach));
        horizonMesh.geometry = models.get(horizon.vertices, terrainGroundLayout).range(0, horizon.vertices.length / terrainGroundFloats);
        horizonMesh.material = materials.groundTerrain(detailedLook);
        scene.clear(); scene.add(horizonMesh);
        if (horizon.structures && horizon.structures.length >= 18) {
          horizonPropsMesh.geometry = models.get(horizon.structures).range(0, horizon.structures.length / 6);
          horizonPropsMesh.material = materials.model(false, "solid"); scene.add(horizonPropsMesh);
        }
        renderer.render(scene, camera); renderer.clearDepth(); camera.set(activeView, frame.reach);
      } else if (state.snapped) camera.set(state.snapped.view, frame.reach);
      const keeps = detailedLook && !stillLayer.flashes(frame.lighting) && !castTraffic && !reflecting && !extraShadows.length && keepsStill(frame, uploadedTiles || this.uploading());
      const stood = stillLayer.paint(list, stillCount, camera, keeps ? [casterSig, ...sun.uniforms.sunLightMatrix.value.elements, horizon?.vertices, horizon?.structures] : null,
        (objects) => renderList(renderer, camera, scene, objects)); if (picture) picture.stood = stood; canal.water.count(renderer, camera); frame.flat?.prime?.(renderer, camera);
      venue?.draw(frame, activeView, streetCars?.drawn);
      looks.finishScene(state, frame.view, frame.reach, frame.lighting.glow, camera.projectionMatrixInverse, { groundY: frame.backdrop ? 0.30 : 0, indoor: frame.layers.some(l => l.indoor) || (!frame.base && frame.layers.length > 0), clock: frame.water?.clock, sunElevation: frame.lighting.sun?.elevation, evening: frame.lighting.sun?.evening, sun: sun.uniforms, captureMode: isCapture });
      if (sharp.length) { camera.set(frame.view, frame.reach); renderList(renderer, camera, scene, sharp); }
      redraw.keep(detailedLook && frame.backdrop && !frame.flat && !venue ? frame : undefined, horizon?.vertices.length ? horizon.reach : 0, firstActor, afterActors);
      models.end(overview); bodies.end(overview); if (overview) releaseDetailLooks(true);
    },
    surfaceAt: (view, x, y) => sceneSurfacePoint(renderer, camera, list.slice(0, surfaceCount), view, x, y),
    prepare(width, height, ratio) { surface.resize(width, height, ratio); },
    warm(hints) {
      programs.clear(); pendingUse.length = 0; shadowPrepared = false;
      if (hints?.ancient !== undefined) materials.setSceneMode(hints.ancient); materials.setAmsterdamSurface(!!hints?.amsterdam);
      const textures = materials.warmSurfaces(renderer).then(() => looks.warmTextures(renderLook()));
      if (isSoftwareWebGl()) return textures;
      const terrain = hints?.terrain, sunken = hints?.sunken ?? true, portrait = hints?.portrait ?? true;
      const warmed: Material[] = [
        materials.model(false, "solid"), materials.model(true, "solid"), materials.model(false, "solid", 1, true), materials.surface("solid"),
        ...(portrait ? [materials.surface("solid", 1, undefined, true), materials.surface("blend")] : []),
        ...(terrain !== true ? [materials.ground(), ...(sunken ? [materials.groundHole(), materials.groundSunken()] : [])] : []),
        ...(terrain !== false ? [materials.groundTerrain()] : []),
        materials.facade(), materials.facade(false, false, true), sections.materials(materials.model(false, "solid"), 0)[1]!,
        trees.colour, trees.depth, ...sky.materials(), ...sun.materials(), ...moon.materials(renderLook() === "detailed"), ...looks.warmMaterials(renderLook(), materials),
      ];
      for (const material of warmed) { const probe = fresh(new Mesh(empty, material)); programs.add(probe); pendingUse.push(probe); }
      const dotProbe = dots.warmMesh(); programs.add(dotProbe); pendingUse.push(dotProbe);
      return Promise.all([renderer.compileAsync(programs, camera), textures]).then(() => { programs.clear(); });
    },
    use() {
      const next = pendingUse.shift();
      if (next) { prime(next); return false; }
      if (!shadowPrepared) { shadowPrepared = true; sun.prepare(); }
      return true;
    },
    upload(vertices, terrain = false) {
      const geometry = terrain ? models.get(vertices, terrainGroundLayout).range(0, vertices.length / terrainGroundFloats) : whole(vertices);
      prime(fresh(new Mesh(geometry, terrain ? materials.groundTerrain(renderLook() === "detailed") : materials.model(false, "solid"))));
    },
    uploadFloor(vertices) { return floors.prepare(vertices, part => models.retain(part), part => this.upload(part)); },
    warmAncient() { materials.warmAncient(renderer); },
    uploading: () => looks.streaming || !!streetCars?.loading || light.pending() || sun.pending() || materials.paintingsPending() || !!venues?.pending() || canal.pending() || (detailedLook && materials.photoFacadesPending()),
    uploadingAsyncOnly: () => materials.paintingsPending() && !(looks.streaming || streetCars?.loading || light.pending() || sun.pending() || !!venues?.pending() || canal.pending() || (detailedLook && materials.photoFacadesPending())),
    memory: () => surface.memory(),
    characters: () => people.drawn(),
    landmarkReady: (id: string) => landmarks.ready(id),
    dispose() {
      scene.clear(); models.dispose();
      for (const tile of [...tiles.keys()]) dropTile(tile);
      light.dispose();
      for (const part of [redraw, far, bodies, people, landmarks, dots, weather, sky, sun, moon, looks, stillLayer, canal, materials, sections, trees, props, groundBatches, empty]) part.dispose();
      streetCars?.dispose(); streetCars = null; library.dispose(); venues?.dispose(); venues = null; own?.dispose(); programs.clear(); pendingUse.length = 0; surface.dispose(scene);
    },
  };
}
