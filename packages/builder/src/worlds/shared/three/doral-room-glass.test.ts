import { expect, test } from "vitest";
import { SceneMaterials } from "./scene-material.ts";
import { ROOM_GLASS, VILLA_WINDOW } from "./doral-room-glass.ts";

test("villa panes reflect the sky in front of recessed curtains, only in the resort detailed look", () => {
  const materials = new SceneMaterials(), plain = materials.facade(false, true), basic = materials.facade(false, false);
  materials.villaWindow = VILLA_WINDOW;
  const villa = materials.facade(false, true);
  expect(villa).not.toBe(plain);
  expect(materials.facade(false, false)).toBe(basic);
  expect(villa.defines["VILLA_WINDOW"]).toContain("reflect(-V,N)");
  expect(villa.fragmentShader).toContain("#ifdef VILLA_WINDOW");
  expect(VILLA_WINDOW).toContain(".10 / 2.4");
  expect(VILLA_WINDOW).toContain("glassAt - slope");
  expect(ROOM_GLASS).toContain("reflect(look, out3)");
  materials.villaWindow = undefined;
  expect(materials.facade(false, true)).toBe(plain);
  expect(plain.defines).not.toHaveProperty("VILLA_WINDOW");
  materials.dispose();
});
