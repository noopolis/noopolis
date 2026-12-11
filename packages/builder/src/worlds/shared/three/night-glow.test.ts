import { expect, it } from "vitest";
import { OneFactor, ZeroFactor, type WebGLRenderer } from "three";
import { GLOW_FROM, glowStrength, NightGlowPass } from "./night-glow.ts";

// A renderer that only counts what the pass asks of it.
function counting() {
  const calls = { copies: 0, draws: 0, targets: [] as (string | null)[] };
  const renderer = {
    setRenderTarget(target: { width: number; height: number } | null) { calls.targets.push(target ? target.width + "x" + target.height : null); },
    copyFramebufferToTexture() { calls.copies++; },
    render() { calls.draws++; },
  };
  return { calls, renderer: renderer as unknown as WebGLRenderer };
}

it("draws nothing by day and allocates no targets", () => {
  const { calls, renderer } = counting();
  const pass = new NightGlowPass(renderer);
  expect(glowStrength(0)).toBe(0);
  expect(glowStrength(GLOW_FROM / 2)).toBe(0);
  expect(pass.apply(1280, 800, 0)).toBe(false);
  expect(calls).toEqual({ copies: 0, draws: 0, targets: [] });
  pass.dispose();
});

it("blurs a copy of the canvas at a quarter and an eighth of its size and lays it back over the canvas at night", () => {
  const { calls, renderer } = counting();
  const pass = new NightGlowPass(renderer);
  expect(pass.apply(1280, 800, 1)).toBe(true);
  expect(calls.copies).toBe(1);
  expect(calls.draws).toBe(4);
  expect(calls.targets).toEqual([null, "320x200", "160x100", "320x200", null]);
  pass.dispose();
});

it("adds light over the canvas without covering the sky the page draws behind it", () => {
  const pass = new NightGlowPass(counting().renderer), lay = pass.materials().at(-1)!;
  expect([lay.blendSrc, lay.blendDst]).toEqual([OneFactor, OneFactor]);
  expect([lay.blendSrcAlpha, lay.blendDstAlpha]).toEqual([ZeroFactor, OneFactor]);
  pass.dispose();
});
