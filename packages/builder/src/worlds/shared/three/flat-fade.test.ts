import assert from "node:assert/strict";
import { test, vi } from "vitest";
import type { FramebufferTexture, Mesh, RawShaderMaterial, Vector2, WebGLRenderer } from "three";
import { RoomFade } from "./flat-fade.ts";

test("the two room crossings reveal less than eight percent per frame and release each image", () => {
  let now = 0, released = 0;
  const timer = vi.spyOn(performance, "now").mockImplementation(() => now);
  let frame: FrameRequestCallback | undefined;
  vi.stubGlobal("requestAnimationFrame", (fn: FrameRequestCallback) => { frame = fn; return 1; });
  vi.stubGlobal("cancelAnimationFrame", () => { frame = undefined; });
  const steps: number[] = [];
  const renderer = {
    autoClear: true,
    getDrawingBufferSize: (size: Vector2) => size.set(60, 40),
    copyFramebufferToTexture: (image: FramebufferTexture) => image.addEventListener("dispose", () => released++),
    render: (mesh: Mesh) => steps.push((mesh.material as RawShaderMaterial).uniforms["reveal"]!.value),
  } as unknown as WebGLRenderer;
  const fade = new RoomFade(false);
  try {
    for (const near of [true, false]) {
      const start = now;
      assert.equal(fade.request(near), !near);
      fade.paint(renderer);
      assert.ok(fade.needsFrame);
      fade.request(near);
      fade.paint(renderer);
      assert.ok(!fade.needsFrame);
      steps.length = 0;
      for (let i = 0; i < 40 && fade.active; i++) {
        now += i === 6 ? 65 : 1000 / 60;
        assert.equal(fade.request(near), near);
        assert.ok(frame); frame(now);
        // An extra paint at the same camera must reuse the two captures.
        if (i === 6) fade.paint(renderer);
      }
      assert.equal(fade.active, false);
      assert.ok(now - start >= 500 && now - start < 570);
      assert.equal(renderer.autoClear, true);
      assert.equal(steps.at(-1), 1);
      for (const [i, step] of steps.entries()) assert.ok(step - (steps[i - 1] ?? 0) < .08);
    }
    assert.equal(released, 4);
  } finally { timer.mockRestore(); fade.dispose(); vi.unstubAllGlobals(); }
});
