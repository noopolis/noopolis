import { expect, test } from "vitest";
import { backdropPainter } from "./backdrop-painter.ts";

test("backdropPainter forwards roofPhotos spec onto painted frames", () => {
  const painter = backdropPainter();
  const tiles = { left: 0, near: 0, width: 10, depth: 10, prepare: () => true, levels: [] };
  const view = { w: 1280, h: 720, scale: 10, ox: 640, oy: 360, right: [1, 0, 0] as const, down: [0, 0, 1] as const, front: [0, 1, 0] as const };
  const painted = painter.frame(
    { tiles, land: new Float32Array(), reach: 50, buildingsOf: () => [], roofPhotos: { city: "amsterdam" } },
    view, true, null, null, [], 0.5, 0,
  );
  expect(painted?.roofPhotos).toEqual({ city: "amsterdam" });
  painter.clear();
});
