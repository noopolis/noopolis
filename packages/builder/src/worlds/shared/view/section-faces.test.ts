import { expect, test } from "vitest";
import type { MeshFace } from "../layout/index.ts";
import { sectionFaces } from "./section-faces.ts";

test("the lower wall keeps its paint and the sloped roof closes at the cut height", () => {
  const face: MeshFace = { points: [[0, 0, 0], [1, 0, 0], [1, 2, 1], [0, 2, 1]], owner: "house",
    paint: { rgb: [.3, .2, .2], css: "#543", emissive: false } };
  const [wall, cap] = sectionFaces(face, 1);
  expect(wall?.paint).toBe(face.paint);
  expect(wall?.points).toContainEqual([1, 1, .5]);
  expect(cap?.points).toContainEqual([1, 1, 1]);
  expect(cap?.points.every(p => p[1] === 1)).toBe(true);
  expect(cap?.paint.rgb[0]).toBeGreaterThan(.6);
});
