import type { Object3D } from "three";
import { expect, test } from "vitest";
import { MoonDisc } from "./moon-disc.ts";
import type { SceneFrame } from "./scene-frame.ts";

test("the resort sky uses a 0.53 degree moon and leaves the other skies alone", () => {
  const moon = new MoonDisc(), canvas = { dataset: {} } as HTMLCanvasElement;
  for (const venue of [undefined, {}, undefined]) {
    const list: Object3D[] = [];
    const frame = {
      view: { w: 1280, h: 800, right: [1, 0, 0], down: [0, -1, 0], front: [0, 0, 1], perspective: { eye: [0, 0, 0], focal: 700 } },
      lighting: { moon: { visible: true, direction: [0, 0, -1], illuminated: 1 } }, backdrop: { venue },
    };
    moon.sync(frame as unknown as SceneFrame, list, canvas);
    const m = list[0]!.matrix.elements;
    const radius = Math.hypot(m[0], m[1], m[2]), range = Math.hypot(m[12], m[13], m[14]);
    if (venue) expect(360 * Math.atan(radius / range) / Math.PI).toBeCloseTo(.53, 5);
    else expect(radius).toBe(7.2);
  }
  moon.dispose();
});
