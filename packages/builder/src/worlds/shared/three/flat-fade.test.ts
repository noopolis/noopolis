import assert from "node:assert/strict";
import { expect, test, vi } from "vitest";
import { Mesh, MeshStandardMaterial, PerspectiveCamera, type Scene, type WebGLRenderer } from "three";
import { clearRetryPause } from "../../core/index.ts";
import { RoomFade } from "./flat-fade.ts";
import { onLibraryLoaded } from "./library/frame.ts";

test("the moving camera keeps a complementary mask, including late frames and a reversal", () => {
  const fade = new RoomFade();
  for (const close of [true, false]) {
    const start = close ? 0 : 500;
    assert.equal(fade.request(close, start), Number(!close));
    assert.ok(fade.active);
    let previous = fade.near.value;
    for (let i = 1; i <= 14; i++) {
      const now = start + i * 1000 / 60, amount = fade.request(close, now);
      assert.equal(fade.request(close, now), amount);
      assert.ok(Math.abs(previous - amount) < .08);
      if (fade.active) for (let cell = .5; cell < 16; cell++) {
        assert.notEqual(cell / 16 < amount, cell / 16 >= 1 + fade.far.value);
      }
      previous = amount;
    }
    assert.equal(fade.near.value, Number(close));
    assert.ok(!fade.active);
  }
  fade.request(true, 1000);
  assert.equal(fade.request(false, 1110), .5);
  assert.equal(fade.request(false, 1220), 0);
  assert.ok(!fade.active);
  fade.request(true, 1300);
  assert.equal(fade.request(true, 1550), 1);
});

test("only the resident in the room borrows the far material, reuses it across crossings, and releases it on dispose", () => {
  const fade = new RoomFade(), material = new MeshStandardMaterial(), mesh = new Mesh(undefined, material);
  let released = 0;
  let firstCopy: unknown;
  for (let i = 0; i < 10; i++) {
    fade.request(true, i * 500);
    fade.request(true, i * 500 + 100);
    fade.mask(mesh);
    const copy = mesh.material;
    assert.notEqual(copy, material);
    if (!firstCopy) {
      firstCopy = copy;
      (copy as MeshStandardMaterial).addEventListener("dispose", () => released++);
    } else assert.equal(copy, firstCopy);
    const shader = { uniforms: {}, fragmentShader: "void main() { }" } as Parameters<typeof copy.onBeforeCompile>[0];
    copy.onBeforeCompile(shader, {} as WebGLRenderer);
    assert.equal(shader.uniforms["lodFade"], fade.far);
    assert.match(shader.fragmentShader, /if\(lodHidden\(\)\) discard/);
    fade.mask(mesh);
    assert.equal(mesh.material, copy);
    fade.request(true, i * 500 + 225);
    assert.equal(mesh.material, material);
    fade.request(false, i * 500 + 230);
    fade.request(false, i * 500 + 460);
  }
  assert.equal(released, 0);
  fade.dispose();
  assert.equal(released, 1);
  mesh.geometry.dispose();
  material.dispose();
});

test("warmStep compiles and primes at most one far mesh per frame ahead of the first crossing", async () => {
  const fade = new RoomFade(), camera = new PerspectiveCamera();
  const a = new Mesh(undefined, new MeshStandardMaterial()), b = new Mesh(undefined, new MeshStandardMaterial());
  const compiled: number[] = [], rendered: number[] = [];
  const previous = { x: 7, y: 8, z: 11, w: 13 };
  const rects: unknown[][] = [];
  a.visible = false;
  const renderer = {
    compileAsync: (scene: { children: unknown[] }, _cam: unknown, lights: { children: unknown[] }) => {
      compiled.push(scene.children.length);
      assert.equal(lights.children.length, 2);
      return Promise.resolve();
    },
    getScissor: () => previous,
    getScissorTest: () => false,
    setScissorTest: () => {},
    setScissor: (...args: unknown[]) => rects.push(args),
    render: (scene: { children: unknown[] }) => { rendered.push(scene.children.length); },
  } as unknown as WebGLRenderer;
  fade.watch(a);
  fade.watch(b);
  assert.ok(fade.warming);
  assert.equal(fade.warmStep(renderer, camera), true);
  assert.equal(compiled.length, 1);
  assert.equal(rendered.length, 0);
  await Promise.resolve();
  assert.equal(fade.warmStep(renderer, camera), true);
  assert.equal(rendered.length, 1);
  assert.deepEqual(rects, [[0, 0, 1, 1], [previous]]);
  assert.ok(!a.visible && a.frustumCulled);
  assert.equal(fade.warmStep(renderer, camera), true);
  assert.equal(compiled.length, 2);
  await Promise.resolve();
  assert.equal(fade.warmStep(renderer, camera), true);
  assert.equal(rendered.length, 2);
  assert.equal(fade.warmStep(renderer, camera), false);
  assert.ok(!fade.warming);
  fade.dispose();
  a.geometry.dispose(); (a.material as MeshStandardMaterial).dispose();
  b.geometry.dispose(); (b.material as MeshStandardMaterial).dispose();
});

/** One thing to warm. `fault`: how its first try ends. */
function failing(fault: "compile throws" | "drawing throws" | "hangs") {
  vi.useFakeTimers();
  const fade = new RoomFade(), camera = new PerspectiveCamera(), material = new MeshStandardMaterial(), mesh = new Mesh(undefined, material), asked: unknown[] = [], late: (() => void)[] = [], news = vi.fn(), stop = onLibraryLoaded(news);
  let drawn = 0, spent = false;
  const fails = (kind: typeof fault): boolean => { const now = kind === fault && !spent; spent ||= now; return now; };
  const renderer = { getScissor: (v: unknown) => v, getScissorTest: () => false, setScissorTest() {}, setScissor() {},
    compileAsync: ({ children: [what] }: Scene) => {
      asked.push((what as Mesh).material);
      if (fails("compile throws")) throw new Error("no compiler");
      return fails("hangs") ? new Promise<void>((done) => { late.push(done); }) : Promise.resolve();
    },
    render: () => { if (fails("drawing throws")) throw new Error("no drawing"); drawn++; } } as unknown as WebGLRenderer;
  fade.watch(mesh);
  return { fade, mesh, material, asked, late, news, drawn: () => drawn,
    steps: async (count = 6) => { for (let i = 0; i < count; i++) { fade.warmStep(renderer, camera); expect(mesh.material, "its own look is back after each step").toBe(material); await vi.advanceTimersByTimeAsync(16); } },
    end: () => { fade.dispose(); stop(); clearRetryPause(); mesh.geometry.dispose(); material.dispose(); expect(vi.getTimerCount()).toBe(0); vi.useRealTimers(); } };
}

test.each(["compile throws", "drawing throws"] as const)("cuts no frame off, waits out a pause and goes on with the same program: %s", async (fault) => {
  const { fade, asked, drawn, steps, end } = failing(fault);
  await steps(); expect([fade.warming, fade.stuck, fade.busy, asked.length, drawn()]).toEqual([true, true, false, 1, 0]);
  await vi.advanceTimersByTimeAsync(5000); expect([fade.stuck, fade.busy]).toEqual([false, true]);
  await steps(); expect([fade.warming, fade.stuck, fade.busy, asked.length, drawn()]).toEqual([false, false, false, 2, 1]);
  expect(asked[1]).toBe(asked[0]); end();
});

test("a program that hangs is stuck after its time, is not asked for again, and is heard of when it comes", async () => {
  const { fade, asked, late, news, drawn, steps, end } = failing("hangs");
  await steps(); expect([fade.stuck, fade.busy]).toEqual([false, false]);
  await vi.advanceTimersByTimeAsync(15_000); await steps(); expect([fade.warming, fade.stuck, fade.busy, asked.length]).toEqual([true, true, false, 1]);
  late[0]!(); await vi.advanceTimersByTimeAsync(0); expect(news).toHaveBeenCalledTimes(1); expect([fade.stuck, fade.busy]).toEqual([false, true]);
  await steps(); expect([fade.warming, asked.length, drawn()]).toEqual([false, 1, 1]); end();
});

test("nothing is heard of a program that comes after the room was left, and its pause ends with the room", async () => {
  const hung = failing("hangs"); await hung.steps(); hung.fade.dispose(); hung.news.mockClear();
  hung.late[0]!(); await vi.advanceTimersByTimeAsync(20_000); expect(hung.news).not.toHaveBeenCalled(); expect([hung.fade.warming, hung.fade.stuck]).toEqual([false, false]); hung.end();
  const thrown = failing("compile throws"); await thrown.steps(); thrown.fade.dispose(); expect(thrown.fade.stuck).toBe(false); thrown.end();
});
