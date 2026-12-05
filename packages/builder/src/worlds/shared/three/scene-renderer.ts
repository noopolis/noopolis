// Draws a SceneFrame with three.js, in the frame's order: the backdrop (its walls through the facade shader) and its
// near-camera detail tiles, the base model, district outlines and titles, moving bodies, each cutaway section with
// the robots seated in it, then the weather, all in the axis camera with one depth buffer.
// A section below full opacity lays down its depth first and then blends its colour once over exactly
// that depth, so a fading cover never shows its own trim through a wall.
import { LineSegments, Matrix4, Mesh, Scene, type BufferGeometry, type Material, type Object3D } from "three";
import { AxisCamera } from "./axis-camera.ts";
import { createSurface, type GpuMemory } from "./surface.ts";
import { AtmosphereDraws } from "./atmosphere-draws.ts";
import { SkyDraws } from "./sky-draws.ts";
import { BodyDraws } from "./body-draws.ts";
import type { BodyInstance, DistrictDraw, LayerDraw, SceneFrame, Span, Vertices } from "./scene-frame.ts";
import { SceneMaterials, type ModelPass } from "./scene-material.ts";
import { VertexRanges, type VertexLayout } from "./vertex-ranges.ts";
import { facadeFloats, facadeLayout } from "./facade-shader.ts";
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
// Frames a model may go undrawn before its buffers are released.
const keptFrames = 30;

// Null when the browser gives no WebGL context.
export function sceneRenderer(canvas: HTMLCanvasElement): SceneRenderer | null {
  const surface = createSurface(canvas);
  if (!surface) return null;
  const { renderer } = surface;
  // The frame's order is the draw order.
  renderer.sortObjects = false;
  const scene = new Scene(), camera = new AxisCamera(), sky = new SkyDraws(), materials = new SceneMaterials(sky.uniforms);
  const bodies = new BodyDraws(), weather = new AtmosphereDraws();
  const models = new Map<Vertices, VertexRanges>(), drawn = new Set<Vertices>(), idle = new Map<Vertices, number>();
  const meshes: Mesh[] = [], lines: LineSegments[] = [], list: Object3D[] = [];
  let usedMeshes = 0, usedLines = 0;

  const identity = new Matrix4();
  function emit(geometry: BufferGeometry, material: Material, line = false, place: Matrix4 = identity): void {
    const object = line ? (lines[usedLines++] ??= fresh(new LineSegments())) : (meshes[usedMeshes++] ??= fresh(new Mesh()));
    object.geometry = geometry;
    object.material = material;
    object.matrix.copy(place);
    list.push(object);
  }
  function whole(vertices: Vertices, layout: VertexLayout = modelLayout, stride = 6): BufferGeometry {
    return model(vertices, layout).range(0, vertices.length / stride);
  }
  // A model drawn whole, or around the vertex spans (in order, apart) left out of it.
  function around(vertices: Vertices, layout: VertexLayout, stride: number, holes: readonly Span[] = []): BufferGeometry[] {
    if (!holes.length) return [whole(vertices, layout, stride)];
    const ranges = model(vertices, layout), parts: BufferGeometry[] = [];
    let at = 0;
    for (const [from, to] of [...holes].sort((a, b) => a[0] - b[0])) {
      if (from > at) parts.push(ranges.range(at, from - at));
      at = Math.max(at, to);
    }
    if (at < vertices.length / stride) parts.push(ranges.range(at, vertices.length / stride - at));
    return parts;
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
  // Frees a model's buffers now, as when a detail tile leaves the cache.
  function drop(vertices: Vertices): void {
    models.get(vertices)?.release();
    models.delete(vertices);
    idle.delete(vertices);
  }
  // A layer's spans and its bodies, at full opacity or as a depth pass followed by a blend over it.
  // The base model (`low`) is lowered around an opened building with the backdrop.
  function layer(draw: LayerDraw, low = false): void {
    if (draw.alpha <= 0) return;
    const ranges = model(draw.vertices);
    const parts = draw.spans.filter(([from, to]) => to > from).map(([from, to]) => ranges.range(from, to - from));
    if (low && draw.alpha >= 1) {
      for (const part of parts) emit(part, materials.low());
      opacity(1, [], bodies.draw(draw.bodies));
    } else opacity(draw.alpha, parts, bodies.draw(draw.bodies));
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
      materials.begin(frame.lighting, frame.lowered);
      sky.prepare(frame.atmosphere?.sky, frame.view);
      bodies.begin();
      drawn.clear();
      list.length = usedMeshes = usedLines = 0;
      if (frame.backdrop) {
        const { flats, facades } = frame.backdrop, hole = frame.backdropHole;
        for (const part of around(flats, modelLayout, 6, hole?.flats)) emit(part, materials.low());
        if (facades.length) for (const part of around(facades, facadeLayout, facadeFloats, hole?.facades)) emit(part, materials.facade());
      }
      if (frame.detail) {
        for (const vertices of frame.detail.released) drop(vertices);
        for (const tile of frame.detail.tiles) emit(whole(tile), materials.low());
      }
      if (frame.base) layer(frame.base, true);
      if (frame.districts) districts(frame.districts);
      for (const batch of frame.traffic) moving(batch.alpha, batch.bodies);
      for (const section of frame.layers) layer(section);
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
