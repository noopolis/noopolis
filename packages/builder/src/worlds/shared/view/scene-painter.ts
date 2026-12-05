// Paints a street or building scene: chooses the detailed robots, the visible spans of each model and the weather
// order, hands them to the three.js renderer as one SceneFrame, and reports whether an idle robot
// is on screen. Without WebGL the shared software painter draws the same scene on a 2D canvas.
import type { Point, SceneCamera, Vec3 } from "../layout/scene-camera.ts";
import type { GpuMemory } from "../three/surface.ts";
import { visibleSpans } from "../three/city-mesh.ts";
import { atmosphereOrder } from "../layout/city-atmosphere-order.ts";
import { citySoftwarePainter } from "./city-software-painter.ts";
import { drawTrafficOpacity, robotBodyFrame, robotDetailBudget } from "../three/robot-body-render.ts";
import { qualityProfile } from "../three/quality.ts";
import { trafficVisible } from "../layout/traffic-render.ts";
import type {
  AirSlot, Atmosphere, BodyBatch, BodyInstance, DetailDraw, DistrictDraw, LayerDraw, SceneFrame, SceneLighting, Span,
} from "../three/scene-frame.ts";
import { sceneRenderer } from "../three/scene-renderer.ts";
import { facadeFloats } from "../three/facade-shader.ts";
import { DetailTiles, type DetailStats } from "../three/detail-tiles.ts";
import type { DistrictScene, MeshLayer, Overlay, SceneMesh, TrafficItem } from "../three/scene-input.ts";

export type { DistrictScene, DistrictTitle, MeshLayer, Overlay, SceneMesh, TrafficItem } from "../three/scene-input.ts";

export interface PaintInput {
  camera: SceneCamera;
  ratio: number;
  mesh: SceneMesh;
  overlay?: Overlay;
  traffic?: readonly TrafficItem[];
  lighting?: unknown;
  atmosphere?: unknown;
  selected?: string | null | undefined;
  motion?: unknown;
  districts?: DistrictScene | null | undefined;
}
export interface ScenePainter {
  // Draws and returns whether an idle (breathing or working) robot is on screen.
  paint(input: PaintInput): boolean;
  // Sizes the drawing buffer ahead of the first paint (CSS pixels and the pixel ratio); draws nothing.
  prepare(width: number, height: number, ratio: number): void;
  // Derives a model's vertex array ahead of the first paint that draws it; draws nothing.
  load(mesh: SceneMesh): void;
  // The backdrop's near-camera detail: tiles held, and those in view still to build (draw again while any are).
  detail(): DetailStats | null;
  memory(): GpuMemory | null;
  dispose(): void;
}

interface BodySection { hidden: ReadonlySet<string>; parts: TrafficItem[] }
interface BodyFrame { base?: BodySection; layers: Map<MeshLayer, BodySection>; traffic?: TrafficItem[]; idleVisible: boolean }
interface WeatherSlot extends AirSlot { extent: number }
interface Software { draw(...args: unknown[]): boolean; replace(mesh: SceneMesh): void; dispose(): void }

const bodyFrame: (camera: SceneCamera, mesh: SceneMesh, overlay: Overlay | undefined, traffic: readonly TrafficItem[] | undefined,
  limit: number, selected: string | null | undefined, motion: unknown) => BodyFrame = robotBodyFrame;
const byOpacity: (traffic: readonly TrafficItem[] | undefined, draw: (items: TrafficItem[], alpha: number) => void) => void = drawTrafficOpacity;
const spansOf: (figures: SceneMesh["figures"], hidden: ReadonlySet<string>, first: number, end: number) => (readonly number[])[] = visibleSpans;
const onScreen: (item: TrafficItem, camera: SceneCamera) => boolean = trafficVisible;
const neutral: SceneLighting = { gain: [1, 1, 1], glow: 0 };

const vec3 = ([x = 0, y = 0, z = 0]: Point): Vec3 => [x, y, z];

function lightingOf(value: unknown): SceneLighting {
  if (!value || typeof value !== "object" || !("gain" in value) || !("glow" in value)) return neutral;
  const { gain, glow } = value;
  return Array.isArray(gain) && typeof glow === "number" ? { gain: [Number(gain[0]), Number(gain[1]), Number(gain[2])], glow } : neutral;
}

// The L1 radius around the origin that holds every vertex of an array of `stride` floats per vertex.
function reachOf(vertices: Float32Array, stride = 6): number {
  let size = 0;
  for (let i = 0; i + 2 < vertices.length; i += stride)
    size = Math.max(size, Math.abs(vertices[i]!) + Math.abs(vertices[i + 1]!) + Math.abs(vertices[i + 2]!));
  return size;
}

export function scenePainter(canvas: HTMLCanvasElement): ScenePainter {
  const renderer = sceneRenderer(canvas);
  if (!renderer) return softwarePainter(canvas);
  const order: { prepare(source: unknown, camera: SceneCamera): { slots: WeatherSlot[]; batches: Atmosphere["batches"]; sky: Atmosphere["sky"] };
    clear(): void } =
    atmosphereOrder();
  const floats = new WeakMap<SceneMesh, Float32Array>(), extents = new WeakMap<SceneMesh, number>();
  // One detail cache, for the backdrop drawn last; a new backdrop releases the old one's tiles.
  let tiles: DetailTiles | null = null, tilesDrawn = false;
  const released: Float32Array[] = [];
  const detailOf = (mesh: SceneMesh, c: SceneCamera, drawn: boolean): DetailDraw | null => {
    const source = mesh.backdrop?.detail ?? null;
    if (tiles?.source !== source) {
      if (tiles) released.push(...tiles.clear());
      tiles = source && new DetailTiles(source);
    }
    tilesDrawn = drawn;
    const draw = tiles && drawn ? tiles.frame(c) : null;
    if (!draw && !released.length) return null;
    const out: DetailDraw = { tiles: draw?.tiles ?? [], released: [...released, ...draw?.released ?? []] };
    released.length = 0;
    return out;
  };
  const vertices = (mesh: SceneMesh): Float32Array => {
    let array = floats.get(mesh);
    if (!array) floats.set(mesh, (array = new Float32Array(mesh.vertices)));
    return array;
  };
  const extent = (mesh: SceneMesh): number => {
    let size = extents.get(mesh);
    if (size === undefined) {
      size = 1;
      for (const face of mesh.faces) for (const point of face.points) size = Math.max(size, point.reduce((sum, n) => sum + Math.abs(n), 0));
      if (mesh.backdrop) size = Math.max(size, reachOf(mesh.backdrop.flats), reachOf(mesh.backdrop.facades, facadeFloats));
      extents.set(mesh, size);
    }
    return size;
  };
  const instances = (items: readonly TrafficItem[] | undefined, camera: SceneCamera): BodyInstance[] =>
    (items ?? []).filter((item) => onScreen(item, camera)).map((item) => ({
      shape: vertices(item.mesh), at: vec3(item.at), scale: item.scale, turn: [item.turn[0] ?? 1, item.turn[1] ?? 0], step: item.step,
      ink: vec3(item.ink), deformation: item.deformation ? vec3(item.deformation) : null,
    }));
  const spans = (mesh: SceneMesh, hidden: ReadonlySet<string> | null | undefined, first: number, end: number): Span[] =>
    end <= first ? [] : hidden?.size && mesh.figures?.size
      ? spansOf(mesh.figures, hidden, first, end).map(([from = 0, to = 0]): Span => [from, to]) : [[first, end]];

  return {
    paint({ camera: c, ratio, mesh, overlay, traffic, lighting, atmosphere, selected, motion, districts }) {
      // The display tier sets how much weather and how many full robot bodies draw; looks only.
      const quality = qualityProfile();
      const weather = order.prepare(quality.weather ? atmosphere : null, c);
      const bodies = bodyFrame(c, mesh, overlay, traffic, Math.min(robotDetailBudget.instanced, quality.detailedRobots), selected, motion);
      let far = extent(mesh);
      for (const layer of overlay?.layers ?? []) far = Math.max(far, extent(layer.mesh));
      for (const slot of weather.slots) far = Math.max(far, slot.extent);
      // Size the depth range from the meshes actually drawn, so a body draws the same however it was detailed.
      for (const body of bodies.traffic ?? [])
        far = Math.max(far, body.at.reduce((sum, n) => sum + Math.abs(n), 0) + 2 * (body.mesh.radius ?? 0) * body.scale);
      const count = mesh.vertices.length / 6, baseHidden = bodies.base?.hidden ?? overlay?.hidden;
      let base: LayerDraw | null = null;
      if (!overlay?.replaceAll) {
        const kept = overlay ? [...spans(mesh, baseHidden, 0, overlay.first ?? 0), ...spans(mesh, baseHidden, overlay.end ?? count, count)]
          : spans(mesh, baseHidden, 0, count);
        base = { vertices: vertices(mesh), spans: kept, alpha: 1, bodies: instances(bodies.base?.parts, c) };
      }
      const moving: BodyBatch[] = [];
      byOpacity(bodies.traffic, (items, alpha) => moving.push({ alpha, bodies: instances(items, c) }));
      const layers: LayerDraw[] = [];
      for (const part of overlay?.layers ?? []) {
        const { mesh: model, alpha, first = 0, end = model.vertices.length / 6 } = part;
        if (alpha <= 0 || end <= first) continue;
        const detail = bodies.layers.get(part);
        layers.push({ vertices: vertices(model), alpha, spans: spans(model, detail?.hidden ?? part.hidden ?? overlay?.hidden, first, end),
          bodies: instances(detail?.parts, c) });
      }
      const titled: DistrictDraw | null = districts && (districts.highlight || districts.titles.length) ? {
        highlight: districts.highlight && { wash: vertices(districts.highlight.wash), line: vertices(districts.highlight.line),
          alpha: districts.highlight.alpha },
        titles: districts.titles.map((title) => ({ letters: vertices(title.mesh), matrix: title.matrix,
          accent: title === districts.highlight?.title ? vertices(title.accent) : null })),
      } : null;
      const frame: SceneFrame = {
        view: c, reach: Math.max(far, districts?.extent ?? 0) + 2, ratio, lighting: lightingOf(lighting),
        backdrop: overlay?.replaceAll ? null : mesh.backdrop ?? null,
        backdropHole: overlay?.id && mesh.backdrop?.holeOf?.(overlay.id) || null, lowered: overlay?.lowered ?? null, detail: detailOf(mesh, c, !overlay?.replaceAll), base, districts: titled,
        traffic: moving, layers,
        atmosphere: weather.sky || weather.slots.some((slot) => slot.solid || slot.transparent) ? weather : null,
      };
      renderer.paint(frame);
      return bodies.idleVisible;
    },
    prepare: renderer.prepare,
    load: (mesh) => {
      vertices(mesh);
      extent(mesh);
    },
    // A frame that hid the backdrop leaves nothing to build.
    detail: () => tiles && (tilesDrawn ? tiles.stats() : { ...tiles.stats(), pending: 0 }),
    memory: renderer.memory,
    dispose() {
      tiles?.clear();
      tiles = null;
      order.clear();
      renderer.dispose();
    },
  };
}

// The painter in steps for a mount that yields between them: the WebGL context, its drawing buffer at the size
// `size` gives then (CSS pixels and ratio), then the vertex array of `mesh`. Abandoned steps dispose of the painter.
export function* scenePainterInSteps(canvas: HTMLCanvasElement, size: () => [width: number, height: number, ratio: number],
  mesh: SceneMesh): Generator<void, ScenePainter, void> {
  const painter = scenePainter(canvas);
  let kept = false;
  try {
    yield;
    painter.prepare(...size());
    yield;
    painter.load(mesh);
    yield;
    kept = true;
    return painter;
  } finally {
    if (!kept) painter.dispose();
  }
}

function softwarePainter(canvas: HTMLCanvasElement): ScenePainter {
  let painter: Software | undefined, mesh: SceneMesh | undefined;
  return {
    paint(input) {
      if (!painter) painter = citySoftwarePainter(canvas, input.mesh);
      else if (mesh !== input.mesh) painter.replace(input.mesh);
      mesh = input.mesh;
      const { camera, ratio, overlay, traffic, lighting, atmosphere, selected, motion, districts } = input;
      const width = Math.round(camera.w * ratio), height = Math.round(camera.h * ratio);
      if (canvas.width !== width || canvas.height !== height) Object.assign(canvas, { width, height });
      return painter.draw(camera, ratio, overlay, traffic, lighting, atmosphere, districts, selected, motion);
    },
    prepare: () => {},
    load: () => {},
    detail: () => null,
    memory: () => null,
    dispose: () => painter?.dispose(),
  };
}
