import { expect, it } from "vitest";
import { boundsOf, LANDMARK_DIAMETER, LANDMARK_STEPS, LANDMARK_TEXELS, MAX_DIAMETER, meshShare, viewMeshShare, STEPS, TEXELS } from "./impostor-view.ts";
import { FADE_STEPS } from "./map-tiles-fade.ts";

// A spherical model's maximum movement under a rotation is its radius times
// the chord between the two unit directions. Sweep the corners of every
// quantisation cell, including the pole and the diagonal folds.
function chordError(steps: number): number {
  const view = (u: number, v: number) => {
    const x = (u + v) / 2, z = (u - v) / 2, y = 1 - Math.max(Math.abs(u), Math.abs(v));
    const length = Math.hypot(x, y, z);
    return [x / length, y / length, z / length] as const;
  };
  let worst = 0;
  for (let i = 0; i <= steps; i++) for (let j = 0; j <= steps; j++) {
    const u = 2 * i / steps - 1, v = 2 * j / steps - 1, [x, y, z] = view(u, v);
    for (const du of [-1, 1]) for (const dv of [-1, 1]) {
      const [a, b, c] = view(u + du / steps, v + dv / steps);
      if (b >= 0) worst = Math.max(worst, Math.hypot(x - a, y - b, z - c));
    }
  }
  return worst;
}

it("keeps direction quantisation plus half a texel diagonal under one device pixel at DPR 2", () => {
  const dpr = 2;
  for (const [steps, texels, limit] of [[STEPS, TEXELS, MAX_DIAMETER], [LANDMARK_STEPS, LANDMARK_TEXELS, LANDMARK_DIAMETER]] as const) {
    const cssRadius = limit / (2 * dpr);
    expect((chordError(steps) + Math.SQRT2 / texels) * dpr * cssRadius).toBeLessThan(1);
  }
  expect(boundsOf(Float32Array.of(10, 1, 0, 0, 0, 0, 10, 5, 0, 0, 0, 0))).toEqual({ x: 10, y: 3, z: 0, radius: 2.002 });
});

it("zooms through every dither step in both directions with one owner per pixel", () => {
  for (const direction of [1, -1]) {
    const sequence = new Set<number>();
    for (let frame = -60; frame <= 60; frame++) {
      const share = meshShare(MAX_DIAMETER * (5 / 6 + direction * frame / 240));
      let kept = 0;
      for (let i = 0; i < FADE_STEPS; i++) {
        const d = (i + .5) / FADE_STEPS;
        const mesh = d < share, card = d >= 1 + (share - 1);
        expect(Number(mesh) + Number(card)).toBe(1);
        kept += Number(mesh);
      }
      sequence.add(kept);
    }
    const steps = Array.from({ length: 17 }, (_, i) => i);
    expect([...sequence]).toEqual(direction > 0 ? steps : steps.reverse());
  }
});

it("crosses all 16 overview fade steps on zoom and tilt", () => {
  for (const axis of ["scale", "tilt"]) {
    const steps = new Set<number>();
    for (let i = 0; i <= 160; i++) {
      const t = i / 160;
      const weight = axis === "scale" ? viewMeshShare(2 + t * 1.5, .45) : viewMeshShare(1, .42 - t * .16);
      steps.add(Math.round(FADE_STEPS * weight));
    }
    expect([...steps]).toEqual(Array.from({ length: 17 }, (_, i) => i));
  }
});
