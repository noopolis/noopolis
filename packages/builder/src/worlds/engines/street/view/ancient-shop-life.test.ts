import { afterEach, expect, test } from "vitest";
import { pinLook } from "../../../core/index.ts";
import { eyeCamera, inFootprint } from "../../../shared/layout/index.ts";
import { cityMap } from "../layout/city-map-data.ts";
import { bumpGroundTrianglesVersion, groundSurfaceY } from "../layout/city-ground-level.ts";
import { shopLife } from "./ancient-shop-life.ts";

afterEach(() => pinLook(null));

test("people stand and talk at the open shops of Rome, in the Detailed look, as long as the shops are open", () => {
  const map = cityMap("rome"), camera = eyeCamera([-32.8, 7.1, 53.2], 1.659, 0, 52, 1280, 744, 4000);
  pinLook("detailed");
  const day = shopLife(map, 720, camera), late = shopLife(map, 1330, camera);
  expect(day.length).toBeGreaterThan(late.length);
  expect(late.length).toBeGreaterThan(3);
  expect(shopLife(map, 180, camera)).toEqual([]);
  expect(new Set(day.map(({ activity }) => activity))).toEqual(new Set(["browsing", "talking", "listening"]));
  expect(new Set(day.map(({ id }) => id)).size).toBe(day.length);
  for (const { at: [x, y, z] } of day) {
    expect(map.buildingsNear(x!, z!).some((b) => !b.hidden && !b.outline && inFootprint([x!, z!], b.rings))).toBe(false);
    expect(Math.abs(y! - groundSurfaceY(map, x!, z!))).toBeLessThan(0.01);
  }
  // The same figures again, not new ones each frame.
  const repeated = shopLife(map, 720, camera);
  expect(repeated[0]).toBe(day[0]);
  expect(shopLife(map, 721, camera)).toBe(repeated);
  const turned = eyeCamera([-32.8, 7.1, 53.2], 0, 0, 52, 1280, 744, 4000);
  expect(shopLife(map, 721, turned)).not.toBe(repeated);
  const back = shopLife(map, 720, camera);
  expect(back).toEqual(day);
  bumpGroundTrianglesVersion(map);
  expect(shopLife(map, 720, camera)).not.toBe(back);
  expect(shopLife(map, 1330, camera)).toEqual(late);
  pinLook("current");
  expect(shopLife(map, 720, camera)).toEqual([]);
}, 60_000);
