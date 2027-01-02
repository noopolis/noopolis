import assert from "node:assert/strict";
import { afterEach, test, vi } from "vitest";
import type { Object3D } from "three";
import { restSkeleton } from "../layout/index.ts";
import { PersonLayer, type CharacterSource } from "./person-glb-layer.ts";
import type { BodyInstance } from "./scene-frame.ts";

const measures = { armZ: .118, legZ: .051, legR: .049, tune: .095 };
const body = (id: string, character?: string): BodyInstance => ({
  shape: new Float32Array(0),
  at: [0, 0, 0], scale: 1, turn: [1, 0], step: 0, ink: [1, 1, 1], deformation: null,
  ...(character && { character: { character, id, rest: restSkeleton("standing", measures), measures, legs: .385, time: 0, blink: false, talk: 0 } }),
});
const lighting = { gain: [1, 1, 1] as const, glow: 0 };
const settle = (): Promise<void> => new Promise((done) => setTimeout(done, 0));

afterEach(() => { vi.restoreAllMocks(); });

// Until a character is in, and wherever it never comes, its people stay with the instanced bodies and nothing else
// is drawn: the first frames never wait on a download.
async function stillTheLook(source: CharacterSource, logged: boolean): Promise<void> {
  const errors = vi.spyOn(console, "error").mockImplementation(() => undefined);
  const layer = new PersonLayer(source), items = [body("rosa"), body("mara", "almagro/mara"), body("julian", "almagro/julian")];
  for (let frame = 0; frame < 3; frame++) {
    layer.begin();
    assert.equal(layer.others(items), items);
    const drawn: Object3D[] = [];
    layer.emit(drawn, lighting);
    assert.deepEqual(drawn, []);
    assert.equal(layer.drawn(), 0);
    await settle();
  }
  assert.equal(errors.mock.calls.length > 0, logged);
  layer.dispose();
}

test("people keep their look while their character loads", async () => {
  const asked: string[] = [];
  await stillTheLook({ load: (id) => { asked.push(id); return new Promise(() => undefined); }, prepare: () => Promise.resolve() }, false);
  assert.deepEqual(asked, ["almagro/mara", "almagro/julian"], "each character is asked for once");
});

test("people keep their look, quietly, where the page carries no characters (the offline file)", async () => {
  await stillTheLook({ load: () => Promise.resolve(undefined), prepare: () => Promise.resolve() }, false);
});

test("people keep their look when a character fails to load or breaks the contract, and the page hears why", async () => {
  await stillTheLook({ load: () => Promise.reject(new Error("offline")), prepare: () => Promise.resolve() }, true);
  await stillTheLook({ load: () => Promise.resolve(new TextEncoder().encode("not a character")), prepare: () => Promise.resolve() }, true);
});

test("idle loaded characters release their GPU resources after 12 seconds unused", () => {
  vi.useFakeTimers();
  try {
    const layer = new PersonLayer({ load: () => Promise.resolve(undefined), prepare: () => Promise.resolve() });
    const clothesDispose = vi.fn();
    const internal = layer as unknown as { loaded: Map<string, unknown> };
    internal.loaded.set("test-char", {
      character: { scene: { traverse: () => {} }, info: {} },
      clothes: { dispose: clothesDispose, dress: () => {} },
      clone: (s: unknown) => s,
    });
    layer.begin();
    layer.emit([], lighting);
    vi.advanceTimersByTime(6_000);
    assert.equal(clothesDispose.mock.calls.length, 0);
    vi.advanceTimersByTime(7_000);
    assert.equal(clothesDispose.mock.calls.length, 1);
    assert.equal(internal.loaded.size, 0);
    layer.dispose();
  } finally {
    vi.useRealTimers();
  }
});

test("idle loaded characters release immediately when leaving to city overview", () => {
  const layer = new PersonLayer({ load: () => Promise.resolve(undefined), prepare: () => Promise.resolve() });
  const clothesDispose = vi.fn();
  const internal = layer as unknown as { loaded: Map<string, unknown> };
  internal.loaded.set("test-char", {
    character: { scene: { traverse: () => {} }, info: {} },
    clothes: { dispose: clothesDispose, dress: () => {} },
    clone: (s: unknown) => s,
  });
  layer.begin();
  layer.emit([], lighting, 1, undefined, true);
  assert.equal(clothesDispose.mock.calls.length, 1);
  assert.equal(internal.loaded.size, 0);
  layer.dispose();
});

test("the dressed bodies stay when a room overtakes a download, then the street can ask again", async () => {
  const load = vi.fn<CharacterSource["load"]>().mockResolvedValue(new Uint8Array([0]));
  const errors = vi.spyOn(console, "error").mockImplementation(() => undefined);
  const layer = new PersonLayer({ load, prepare: async () => undefined });
  const pair = [body("mara", "almagro/mara"), body("julian", "almagro/julian")];
  try {
    layer.begin(true);
    assert.equal(layer.others([pair[0]!]).length, 1);
    layer.begin(true, true);
    assert.equal(layer.others(pair), pair);
    await vi.dynamicImportSettled();
    await settle();
    assert.equal(errors.mock.calls.length, 0);
    assert.equal(load.mock.calls.length, 1);
    assert.equal(layer.others(pair), pair);
    assert.equal(layer.take(body("visitor", "almagro/lucia")), false);
    assert.equal(load.mock.calls.length, 2);
    layer.begin(true);
    assert.equal(layer.others(pair), pair);
    assert.deepEqual(load.mock.calls.flat(), ["almagro/mara", "almagro/lucia", "almagro/mara", "almagro/julian"]);
    await vi.dynamicImportSettled();
    await settle();
  } finally { layer.dispose(); }
});
