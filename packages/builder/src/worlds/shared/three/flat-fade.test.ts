import assert from "node:assert/strict";
import { test } from "vitest";
import { Mesh, MeshStandardMaterial, type WebGLRenderer } from "three";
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

test("only the resident in the room borrows the far material and releases it on exit", () => {
  const fade = new RoomFade(), material = new MeshStandardMaterial(), mesh = new Mesh(undefined, material);
  let released = 0;
  for (let i = 0; i < 10; i++) {
    fade.request(true, i * 500);
    fade.request(true, i * 500 + 100);
    fade.mask(mesh);
    const copy = mesh.material;
    assert.notEqual(copy, material);
    copy.addEventListener("dispose", () => released++);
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
  assert.equal(released, 10);
  mesh.geometry.dispose();
  material.dispose();
});
