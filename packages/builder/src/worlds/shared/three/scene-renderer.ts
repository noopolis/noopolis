// Draws a SceneFrame with three.js, in the frame's order: the backdrop's tiles (their walls through the facade
// shader), the base model, district outlines and titles, moving bodies, each cutaway section with the robots seated
// in it, the backdrop's ghosts (a hair toward the viewer, so they never fight the walls and ground they lie on), then the weather, all in the axis camera with one depth buffer. A backdrop tile is
// uploaded once and its arrays dropped; its buffers go when the frame hands the tile back, or on dispose.
// A section below full opacity lays down its depth first and then blends its colour once over exactly
// that depth, so a fading cover never shows its own trim through a wall.
import { LineSegments, Matrix4, Mesh, Scene, type BufferGeometry, type Material, type Object3D } from "three";
import { AxisCamera, towardViewer } from "./axis-camera.ts";
import { createSurface, type GpuMemory } from "./surface.ts";
import { AtmosphereDraws } from "./atmosphere-draws.ts";
import { SkyDraws } from "./sky-draws.ts";
import { BodyDraws } from "./body-draws.ts";
import type { BodyInstance, DistrictDraw, LayerDraw, SceneFrame, Span, TileDraw, Vertices } from "./scene-frame.ts";
import type { MapTile } from "./map-tiles.ts";
import { SceneMaterials, type ModelPass } from "./scene-material.ts";
import { VertexRanges, type VertexLayout } from "./vertex-ranges.ts";
import { facadeLayout } from "./facade-shader.ts";
import { noteFrame } from "./quality.ts";

export interface SceneRenderer {
  paint(frame: SceneFrame): void;
  // Sizes the drawing buffer (CSS pixels and the pixel ratio) without drawing.
  prepare(width: number, height: number, ratio: number): void;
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
  // The frame's order is the draw order.
  renderer.sortObjects = false;
  const scene = new Scene(), camera = new AxisCamera(), sky = new SkyDraws(renderer), materials = new SceneMaterials(sky.uniforms);
  const bodies = new BodyDraws(), weather = new AtmosphereDraws();
  const models = new Map<Vertices, VertexRanges>(), drawn = new Set<Vertices>(), idle = new Map<Vertices, number>();
  const tiles = new Map<MapTile, [VertexRanges, VertexRanges | null] | null>(), tilesDrawn = new Set<MapTile>();
  const meshes: Mesh[] = [], lines: LineSegments[] = [], list: Object3D[] = [];
  let usedMeshes = 0, usedLines = 0;

  const identity = new Matrix4(), lifted = new Matrix4();
  function emit(geometry: BufferGeometry, material: Material, line = false, place: Matrix4 = identity): void {
    const object = line ? (lines[usedLines++] ??= fresh(new LineSegments())) : (meshes[usedMeshes++] ??= fresh(new Mesh()));
    object.geometry = geometry;
    object.material = material;
    object.matrix.copy(place);
    list.push(object);
  }
  function whole(vertices: Vertices): BufferGeometry {
    return model(vertices).range(0, vertices.length / 6);
  }
  // Ranges drawn whole, or around the vertex spans (in order, apart) left out of them.
  function around(ranges: VertexRanges, count: number, holes: readonly Span[]): BufferGeometry[] {
    const parts: BufferGeometry[] = [];
    let at = 0;
    for (const [from, to] of holes) {
      if (from > at) parts.push(ranges.range(at, from - at));
      at = Math.max(at, to);
    }
    if (at < count) parts.push(ranges.range(at, count - at));
    return parts;
  }
  // A backdrop tile's flat and facade ranges, uploaded on first sight; null once its arrays are gone.
  function tileRanges(tile: MapTile): [VertexRanges, VertexRanges | null] | null {
    let held = tiles.get(tile);
    if (held === undefined) {
      const data = tile.take(), load = (array: Float32Array, layout: VertexLayout): VertexRanges => {
        const ranges = new VertexRanges(layout);
        ranges.load(array);
        ranges.dropAfterUpload();
        return ranges;
      };
      tiles.set(tile, (held = data && [load(data.flats, modelLayout), data.facades && load(data.facades, facadeLayout)]));
    }
    if (held && !tilesDrawn.has(tile)) {
      tilesDrawn.add(tile);
      for (const ranges of held) ranges?.begin();
    }
    return held;
  }
  function dropTile(tile: MapTile): void {
    for (const ranges of tiles.get(tile) ?? []) ranges?.release();
    tiles.delete(tile);
  }
  // Backdrop tiles around their holes, solid, or (`ghost`) only the spans given, faint.
  function backdropTiles(draws: readonly TileDraw[], ghost = false): void {
    const flat = ghost ? materials.ghost() : materials.model(false, "solid"), wall = materials.facade(ghost);
    for (const { tile, flats, facades } of draws) {
      const held = tileRanges(tile);
      if (!held) continue;
      const [plain, walls] = held, pick = (ranges: VertexRanges, count: number, spans: readonly Span[]): BufferGeometry[] =>
        ghost ? spans.map(([from, to]) => ranges.range(from, to - from)) : around(ranges, count, spans);
      const place = ghost ? lifted : identity;
      for (const part of pick(plain, tile.flats, flats)) emit(part, flat, false, place);
      if (walls) for (const part of pick(walls, tile.facades, facades)) emit(part, wall, false, place);
    }
  }
  // The hovered district's wash blends over the ground, its line and every title draw solid; each title
  // in its own frame.
  const titleFrame = new Matrix4(), titleFrames: Matrix4[] = [];
  function districts({ highlight, titles }: DistrictDraw): void {
    if (highlight) {
      emit(whole(highlight.wash), materials.wash(highlight.alpha));
      emit(whole(highlight.line), materials.model(false, "solid"));
    }
    titles.forEach((title, i) => {
      const place = (titleFrames[i] ??= titleFrame.clone()).fromArray(title.matrix);
      emit(whole(title.letters), materials.model(false, "solid"), false, place);
      if (title.accent) emit(whole(title.accent), materials.model(false, "solid"), false, place);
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
    opacity(draw.alpha, parts, bodies.draw(draw.bodies));
  }
  function moving(alpha: number, items: readonly BodyInstance[]): void {
    if (alpha > 0 && items.length) opacity(alpha, [], bodies.draw(items));
  }
  function opacity(alpha: number, parts: readonly BufferGeometry[], instanced: readonly BufferGeometry[]): void {
    const passes: readonly ModelPass[] = alpha >= 1 ? ["solid"] : ["depth", "blend"];
    for (const pass of passes) {
      if (parts.length) {
        const material = materials.model(false, pass, alpha);
        for (const part of parts) emit(part, material);
      }
      if (instanced.length) {
        const material = materials.model(true, pass, alpha);
        for (const part of instanced) emit(part, material);
      }
    }
  }

  return {
    paint(frame) {
      if (!surface.resize(frame.view.w, frame.view.h, frame.ratio)) return;
      noteFrame();
      camera.set(frame.view, frame.reach);
      materials.begin(frame.lighting);
      sky.prepare(frame.atmosphere?.sky, frame.view);
      bodies.begin();
      drawn.clear();
      tilesDrawn.clear();
      list.length = usedMeshes = usedLines = 0;
      if (frame.backdrop) {
        for (const tile of frame.backdrop.released) dropTile(tile);
        backdropTiles(frame.backdrop.tiles);
      }
      if (frame.base) layer(frame.base);
      if (frame.districts) districts(frame.districts);
      for (const batch of frame.traffic) moving(batch.alpha, batch.bodies);
      for (const section of frame.layers) layer(section);
      const ghosts = frame.backdrop?.ghosts;
      if (ghosts) {
        towardViewer(frame.view, GHOST_LIFT, lifted);
        backdropTiles(ghosts.tiles, true);
        if (ghosts.lines?.length) emit(whole(ghosts.lines), materials.ghost(true), true, lifted);
      }
      if (frame.atmosphere) weather.emit(frame.atmosphere, materials, emit);
      sky.emit(emit);
      scene.clear();
      if (list.length) scene.add(...list);
      renderer.clear();
      renderer.render(scene, camera);
      // Models no frame has drawn for a while give their buffers back; a later frame uploads them again.
      // A short grace keeps a hover or a cutaway that toggles a model from uploading it every time.
      for (const [vertices, ranges] of models) {
        const frames = drawn.has(vertices) ? 0 : (idle.get(vertices) ?? 0) + 1;
        if (frames <= keptFrames) idle.set(vertices, frames);
        else {
          ranges.release();
          models.delete(vertices);
          idle.delete(vertices);
        }
      }
      bodies.end();
    },
    prepare(width, height, ratio) {
      surface.resize(width, height, ratio);
    },
    memory: () => surface.memory(),
    dispose() {
      scene.clear();
      for (const ranges of models.values()) ranges.release();
      models.clear();
      for (const tile of [...tiles.keys()]) dropTile(tile);
      idle.clear();
      bodies.dispose();
      weather.dispose();
      sky.dispose();
      materials.dispose();
      surface.dispose(scene);
    },
  };
}

function fresh<T extends Object3D>(object: T): T {
  object.frustumCulled = false;
  object.matrixAutoUpdate = false;
  return object;
}
