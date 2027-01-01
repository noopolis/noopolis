// What the street and building painter tests share: one painter call shape for the three.js scene
// painter and the software painter, and counters over the WebGL 2 calls three.js makes.
import { citySoftwarePainter } from "./city-software-painter.ts";
import { pinLook } from "../../core/index.ts";
import type { SceneCamera } from "../layout/index.ts";
import { scenePainter, type DistrictScene, type Overlay, type TrafficItem } from "./scene-painter.ts";
import type { SceneMesh } from "../three/index.ts";

export type Backend = "webgl" | "software";

// The positional call the tests were written against: camera, pixel ratio, cutaway, traffic, lighting,
// weather, districts, the selected robot and its motion clock.
export interface TestPainter {
  draw(camera: SceneCamera, ratio: number, overlay?: Overlay | null, traffic?: readonly TrafficItem[] | null, lighting?: unknown,
    atmosphere?: unknown, districts?: DistrictScene | null, selected?: string | null, motion?: unknown): boolean;
  replace(mesh: SceneMesh): void;
  dispose(): void;
}

interface Software extends TestPainter { draw(...args: unknown[]): boolean }

export function testPainter(backend: Backend, canvas: HTMLCanvasElement, first: SceneMesh): TestPainter {
  if (backend === "software") {
    const software: Software = citySoftwarePainter(canvas, first);
    return software;
  }
  // The software painter knows only the plain look; a page without a choice would draw the detailed one.
  pinLook("current");
  const painter = scenePainter(canvas);
  let mesh = first;
  return {
    draw: (camera, ratio, overlay, traffic, lighting, atmosphere, districts, selected, motion) => painter.paint({
      camera, ratio, mesh, lighting, atmosphere, districts, selected, motion,
      ...(overlay ? { overlay } : {}), ...(traffic ? { traffic } : {}),
    }),
    replace: (next) => { mesh = next; },
    dispose: () => painter.dispose(),
  };
}

export interface GlCounters {
  // Static vertex uploads (new models), rewrites of part of a buffer, buffers created and deleted, and
  // the largest instanced draw.
  readonly uploads: number;
  readonly rewrites: number;
  readonly created: number;
  readonly deleted: number;
  readonly largestBatch: number;
  // The error flag of the last context that uploaded a buffer.
  error(): number;
  restore(): void;
}

// Counts the WebGL 2 calls of every context until restore().
export function countGl(): GlCounters {
  const proto = WebGL2RenderingContext.prototype;
  const { bufferData, bufferSubData, createBuffer, deleteBuffer, drawArraysInstanced } = proto;
  let uploads = 0, rewrites = 0, created = 0, deleted = 0, largestBatch = 0;
  const contexts: WebGL2RenderingContext[] = [];
  proto.bufferData = function (this: WebGL2RenderingContext, ...args: Parameters<WebGL2RenderingContext["bufferData"]>) {
    if (!contexts.includes(this)) contexts.push(this);
    if (args[2] === this.STATIC_DRAW) uploads++;
    return Reflect.apply(bufferData, this, args);
  } as WebGL2RenderingContext["bufferData"];
  proto.bufferSubData = function (this: WebGL2RenderingContext, ...args: Parameters<WebGL2RenderingContext["bufferSubData"]>) {
    rewrites++;
    return Reflect.apply(bufferSubData, this, args);
  } as WebGL2RenderingContext["bufferSubData"];
  proto.createBuffer = function (this: WebGL2RenderingContext) {
    created++;
    return createBuffer.call(this);
  };
  proto.deleteBuffer = function (this: WebGL2RenderingContext, buffer: WebGLBuffer | null) {
    if (buffer) deleted++;
    deleteBuffer.call(this, buffer);
  };
  proto.drawArraysInstanced = function (this: WebGL2RenderingContext, mode: GLenum, first: GLint, count: GLsizei, instances: GLsizei) {
    largestBatch = Math.max(largestBatch, instances);
    drawArraysInstanced.call(this, mode, first, count, instances);
  };
  return {
    get uploads() { return uploads; },
    get rewrites() { return rewrites; },
    get created() { return created; },
    get deleted() { return deleted; },
    get largestBatch() { return largestBatch; },
    error: () => contexts.at(-1)?.getError() ?? 0,
    restore() { Object.assign(proto, { bufferData, bufferSubData, createBuffer, deleteBuffer, drawArraysInstanced }); },
  };
}
