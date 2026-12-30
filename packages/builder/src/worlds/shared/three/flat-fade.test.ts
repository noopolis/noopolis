import assert from "node:assert/strict";
import { test } from "vitest";
import { Mesh, MeshStandardMaterial, PerspectiveCamera, type WebGLRenderer } from "three";
import { RoomFade } from "./flat-fade.ts";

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

test("warmStep compiles and primes at most one unique far variant per frame ahead of the first crossing", async () => {
  const fade = new RoomFade(), camera = new PerspectiveCamera();
  const m1 = new MeshStandardMaterial(), m2 = new MeshStandardMaterial();
  m1.customProgramCacheKey = () => "cloth";
  m2.customProgramCacheKey = () => "skin";
  const a = new Mesh(undefined, m1), aDup = new Mesh(undefined, m1), b = new Mesh(undefined, m2);
  const compiled: number[] = [], rendered: number[] = [];
  const renderer = {
    compileAsync: (scene: { children: unknown[] }, _cam: unknown, lights: { children: unknown[] }) => {
      compiled.push(scene.children.length);
      assert.equal(lights.children.length, 2);
      return Promise.resolve();
    },
    getScissorTest: () => false,
    setScissorTest: () => {},
    setScissor: () => {},
    render: (scene: { children: unknown[] }) => { rendered.push(scene.children.length); },
  } as unknown as WebGLRenderer;
  fade.watch(a);
  fade.watch(aDup);
  fade.watch(b);
  assert.ok(fade.warming);
  assert.equal(fade.warmStep(renderer, camera), true);
  assert.equal(compiled.length, 1);
  assert.equal(rendered.length, 0);
  await Promise.resolve();
  assert.equal(fade.warmStep(renderer, camera), true);
  assert.equal(rendered.length, 1);
  assert.equal(fade.warmStep(renderer, camera), true);
  assert.equal(compiled.length, 2);
  await Promise.resolve();
  assert.equal(fade.warmStep(renderer, camera), true);
  assert.equal(rendered.length, 2);
  assert.equal(fade.warmStep(renderer, camera), false);
  assert.ok(!fade.warming);
  fade.dispose();
  a.geometry.dispose(); aDup.geometry.dispose(); m1.dispose();
  b.geometry.dispose(); m2.dispose();
});
