// Draws a BuildingFrame with three.js, in the frame's order: the base model, moving bodies, each floor
// section with the robots seated in it, then the weather, all in the axis camera with one depth buffer.
// A section below full opacity lays down its depth first and then blends its colour once over exactly
// that depth, so a fading cover never shows its own trim through a wall.
import { LineSegments, Mesh, Scene, type BufferGeometry, type Material, type Object3D } from "three";
import { AxisCamera } from "../../../shared/three/axis-camera.ts";
import { createSurface, type GpuMemory } from "../../../shared/three/surface.ts";
import { AtmosphereDraws } from "./atmosphere-draws.ts";
import { BodyDraws } from "./body-draws.ts";
import type { BodyInstance, BuildingFrame, LayerDraw, Vertices } from "./building-frame.ts";
import { SceneMaterials, type ModelPass } from "./scene-material.ts";
import { VertexRanges } from "./vertex-ranges.ts";

export interface BuildingRenderer {
  paint(frame: BuildingFrame): void;
  // GPU geometries and textures still held; zero after dispose.
  memory(): GpuMemory;
  dispose(): void;
}

const modelLayout = [["position", 3], ["color", 3]] as const;

// Null when the browser gives no WebGL context.
export function buildingRenderer(canvas: HTMLCanvasElement): BuildingRenderer | null {
  const surface = createSurface(canvas);
  if (!surface) return null;
  const { renderer } = surface;
  // The frame's order is the draw order.
  renderer.sortObjects = false;
  const scene = new Scene(), camera = new AxisCamera(), materials = new SceneMaterials();
  const bodies = new BodyDraws(), weather = new AtmosphereDraws();
  const models = new Map<Vertices, VertexRanges>(), drawn = new Set<Vertices>();
  const meshes: Mesh[] = [], lines: LineSegments[] = [], list: Object3D[] = [];
  let usedMeshes = 0, usedLines = 0;

  function emit(geometry: BufferGeometry, material: Material, line = false): void {
    const object = line ? (lines[usedLines++] ??= fresh(new LineSegments())) : (meshes[usedMeshes++] ??= fresh(new Mesh()));
    object.geometry = geometry;
    object.material = material;
    list.push(object);
  }
  function model(vertices: Vertices): VertexRanges {
    let ranges = models.get(vertices);
    if (!ranges) {
      models.set(vertices, (ranges = new VertexRanges(modelLayout)));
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
      camera.set(frame.view, frame.reach);
      materials.begin(frame.lighting);
      bodies.begin();
      drawn.clear();
      list.length = usedMeshes = usedLines = 0;
      if (frame.base) layer(frame.base);
      for (const batch of frame.traffic) moving(batch.alpha, batch.bodies);
      for (const section of frame.layers) layer(section);
      if (frame.atmosphere) weather.emit(frame.atmosphere, materials, emit);
      scene.clear();
      if (list.length) scene.add(...list);
      renderer.clear();
      renderer.render(scene, camera);
      // Models the frame no longer draws give their buffers back; a later frame uploads them again.
      for (const [vertices, ranges] of models)
        if (!drawn.has(vertices)) {
          ranges.release();
          models.delete(vertices);
        }
      bodies.end();
    },
    memory: () => surface.memory(),
    dispose() {
      scene.clear();
      for (const ranges of models.values()) ranges.release();
      models.clear();
      bodies.dispose();
      weather.dispose();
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
