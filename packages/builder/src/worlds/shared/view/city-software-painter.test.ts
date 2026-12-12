import { expect, test } from "vitest";
import { eyeCamera } from "../layout/index.ts";
import { cityMesh } from "../three/index.ts";
import { citySoftwarePainter } from "./city-software-painter.ts";

test("the software depth under a perspective click lies on the drawn ground", () => {
  const mesh = cityMesh();
  mesh.box(0, -.2, 0, 20, .2, 20, "#777777");
  const camera = eyeCamera([0, 5, 9], 0, .44, 52, 120, 80);
  const painter = citySoftwarePainter({ width: 240, height: 160, getContext: () => ({
    createImageData: (width, height) => ({ width, height, data: new Uint8ClampedArray(width * height * 4) }),
    putImageData() {},
  }) }, mesh);
  try {
    painter.draw(camera, 2);
    const point = painter.surfaceAt(camera, 60.25, 50.25);
    expect(point?.[1]).toBeCloseTo(0, 5);
    expect(camera.project(point!)).toMatchObject({ x: expect.closeTo(60.25), y: expect.closeTo(50.25) });
  } finally { painter.dispose(); }
});
