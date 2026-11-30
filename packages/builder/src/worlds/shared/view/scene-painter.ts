// Paints a street or building scene: chooses the detailed robots, the visible spans of each model and the weather
// order, hands them to the three.js renderer as one SceneFrame, and reports whether an idle robot
// is on screen. Without WebGL the shared software painter draws the same scene on a 2D canvas.
import type { Point, SceneCamera, Vec3 } from "../layout/scene-camera.ts";
import type { GpuMemory } from "../three/surface.ts";
import { visibleSpans } from "../canvas2d/city-mesh.js";
import { atmosphereOrder } from "../canvas2d/city-atmosphere-order.js";
import { citySoftwarePainter } from "../canvas2d/city-software-painter.js";
import { drawTrafficOpacity, robotBodyFrame, robotDetailBudget } from "../canvas2d/robot-body-render.js";
import { trafficVisible } from "../canvas2d/traffic-render.js";
import type {
  AirSlot, Atmosphere, BodyBatch, BodyInstance, DistrictDraw, LayerDraw, SceneFrame, SceneLighting, Span,
} from "../three/scene-frame.ts";
import { sceneRenderer } from "../three/scene-renderer.ts";
import type { MeshLayer, SceneMesh } from "./scene-mesh.ts";

// A body the shared robot and traffic code places: its model, place, size, heading, stride and paint.
export interface TrafficItem {
  mesh: SceneMesh;
  at: Point;
  scale: number;
  turn: readonly number[];
  step: number;
  ink: readonly number[];
  deformation?: readonly number[] | null | undefined;
  alpha?: number | undefined;
}
export interface Overlay { replaceAll?: boolean; layers: MeshLayer[]; hidden?: ReadonlySet<string> | null; first?: number; end?: number }
// Street district names and the hovered district's outline, as the street's district view prepares them.
export interface DistrictTitle { mesh: SceneMesh; accent: SceneMesh; matrix: readonly number[]; id: string }
export interface DistrictScene {
  titles: readonly DistrictTitle[];
  highlight: { wash: SceneMesh; line: SceneMesh; alpha: number; title?: DistrictTitle } | null;
  // The L1 reach every district drawing stays within, fixed so a hover never changes the depth range.
  extent: number;
}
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

export function scenePainter(canvas: HTMLCanvasElement): ScenePainter {
  const renderer = sceneRenderer(canvas);
  if (!renderer) return softwarePainter(canvas);
  const order: { prepare(source: unknown, camera: SceneCamera): { slots: WeatherSlot[]; batches: Atmosphere["batches"] }; clear(): void } =
    atmosphereOrder();
  const floats = new WeakMap<SceneMesh, Float32Array>(), extents = new WeakMap<SceneMesh, number>();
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
      const weather = order.prepare(atmosphere, c);
      const bodies = bodyFrame(c, mesh, overlay, traffic, robotDetailBudget.instanced, selected, motion);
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
        view: c, reach: Math.max(far, districts?.extent ?? 0) + 2, ratio, lighting: lightingOf(lighting), base, districts: titled,
        traffic: moving, layers,
        atmosphere: weather.slots.some((slot) => slot.solid || slot.transparent) ? weather : null,
      };
      renderer.paint(frame);
      return bodies.idleVisible;
    },
    memory: renderer.memory,
    dispose() {
      order.clear();
      renderer.dispose();
    },
  };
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
    memory: () => null,
    dispose: () => painter?.dispose(),
  };
}
