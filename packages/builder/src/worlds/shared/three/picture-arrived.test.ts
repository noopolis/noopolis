import { type Material, type WebGLRenderer } from "three";
import { beforeEach, afterEach, expect, it, vi } from "vitest";
import { PictureArrived } from "./picture-arrived.ts";

let frames: (() => void)[] = [];
beforeEach(() => { frames = []; vi.stubGlobal("requestAnimationFrame", (run: () => void) => frames.push(run)); vi.stubGlobal("cancelAnimationFrame", () => { frames = []; }); });
afterEach(() => vi.unstubAllGlobals());

// A card that answers each question with the next entry: did the draw paint, and how many frames the answer takes.
function card(answers: { painted: boolean; after?: number }[]) {
  let now: { painted: boolean; after?: number } | undefined, waited = 0, target: object | null = null, asked = 0;
  const gl = {
    ANY_SAMPLES_PASSED: 1, QUERY_RESULT_AVAILABLE: 2, QUERY_RESULT: 3, createQuery: () => ({}), deleteQuery: vi.fn(), isContextLost: () => false,
    beginQuery: () => { asked++; now = answers.shift() ?? now; waited = 0; }, endQuery: () => {},
    getQueryParameter: (_: unknown, what: number) => what === 2 ? waited++ >= (now?.after ?? 0) : now!.painted,
  };
  const renderer = { getContext: () => gl, getRenderTarget: () => target } as unknown as WebGLRenderer;
  const tone = {} as Material, picture = new PictureArrived();
  picture.watch([tone]);
  const paint = (again?: () => void, on: object | null = null): void => {
    target = on; picture.expect(again); tone.onBeforeRender(renderer, null!, null!, null!, null!, null!); picture.end();
  };
  const nextFrame = (): void => { for (const run of frames.splice(0)) run(); };
  return { paint, nextFrame, picture, gl, asked: () => asked };
}

it("paints once more when the last step of a picture never reached the canvas", () => {
  const { paint, nextFrame } = card([{ painted: false, after: 1 }, { painted: true }]), again = vi.fn();
  paint(again);
  nextFrame();
  expect(again).not.toHaveBeenCalled();
  nextFrame();
  expect(again).toHaveBeenCalledTimes(1);
  paint(again);
  nextFrame();
  nextFrame();
  expect(again).toHaveBeenCalledTimes(1);
  expect(frames).toHaveLength(0);
});

it("does not paint for ever on a card that always answers none, and starts afresh after a good picture", () => {
  const none = { painted: false }, { paint, nextFrame } = card([none, none, none, none, { painted: true }, none]), again = vi.fn();
  for (let i = 0; i < 4; i++) { paint(again); nextFrame(); }
  expect(again).toHaveBeenCalledTimes(2);
  paint(again); nextFrame();
  paint(again); nextFrame();
  expect(again).toHaveBeenCalledTimes(3);
});

it("asks only for the step that goes to the canvas, and only when the picture can be painted again", () => {
  const { paint, picture, gl, asked } = card([{ painted: false }]), again = vi.fn();
  paint(again, {});
  paint();
  expect(asked()).toBe(0);
  paint(again);
  expect(asked()).toBe(1);
  picture.dispose();
  expect(gl.deleteQuery).toHaveBeenCalledTimes(1);
  expect(frames).toHaveLength(0);
  expect(again).not.toHaveBeenCalled();
});
