import { expect, it, vi } from "vitest";
import type { TreeSource } from "../../../shared/three/tree-field.ts";
import type { CityMap } from "../layout/city-map-data.ts";

const asked = vi.hoisted(() => vi.fn(() => undefined));
vi.mock("./city-survey.ts", async (load) => ({ ...await load<object>(), surveyedYardTrees: asked }));
const { withYardTrees } = await import("./city-survey-trees.ts");

it("reads the look and the survey once a frame, not once for each tree", () => {
  const own = { stride: 28, cells: [], count: 9000, model: () => new Float32Array(6), instances: () => new Float32Array(0) } as unknown as TreeSource;
  const trees = withYardTrees({ city: "berlin" } as CityMap, own)!;
  for (let frame = 0; frame < 3; frame++) {
    void trees.cells;
    for (let tree = 0; tree < 9000; tree++) trees.model(tree, 0, 170);
  }
  expect(asked).toHaveBeenCalledTimes(3);
});
